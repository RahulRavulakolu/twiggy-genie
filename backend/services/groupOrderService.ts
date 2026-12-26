import crypto from 'node:crypto';
import {
  storeGetDishById,
  storeGetGroupOrder,
  storeGetRestaurantById,
  storeInsertGroupOrder,
  storeListDishesByRestaurant,
  storeListRestaurantsByCity,
  storeMarkGroupOrdered,
  storeUpdateGroupOrderItems,
} from '../../database/store.js';
import type { UserProfile } from '../types.js';
import { sanitizeUntrustedText } from '../utils/guardrails.js';
import { addToCart, CommerceError, getMenu } from './commerceService.js';

export interface GroupOrderItem {
  member_name: string;
  dish_id: string;
  dish_name: string;
  price: number;
  quantity: number;
}

export interface GroupOrder {
  id: string;
  host_user_id: string;
  host_name: string;
  city: string;
  restaurant_id: string | null;
  restaurant_name?: string;
  title: string;
  status: 'OPEN' | 'ORDERED';
  items: GroupOrderItem[];
  total: number;
  created_at: string;
}

export async function createGroupOrder(
  user: UserProfile,
  input: { title?: string; restaurant_id?: string }
): Promise<GroupOrder> {
  const id = 'grp-' + crypto.randomBytes(4).toString('hex');
  const now = new Date().toISOString();
  const title = input.title?.trim() || `${user.name}'s Group Lunch`;
  let restId: string | null = null;
  if (input.restaurant_id) {
    const menu = await getMenu(user, input.restaurant_id);
    if (!menu.restaurant.is_open) {
      throw new CommerceError('RESTAURANT_CLOSED', `${menu.restaurant.name} is currently closed.`, 400);
    }
    restId = menu.restaurant.id;
  }

  await storeInsertGroupOrder({
    id,
    host_user_id: user.id,
    host_name: user.name,
    city: user.city,
    restaurant_id: restId,
    title,
    created_at: now,
  });

  return (await getGroupOrder(id))!;
}

export async function getGroupOrder(groupId: string): Promise<GroupOrder | null> {
  const row = await storeGetGroupOrder(groupId);
  if (!row) return null;

  let restaurantName: string | undefined;
  if (row.restaurant_id) {
    const r = await storeGetRestaurantById(row.restaurant_id);
    restaurantName = r?.name;
  }

  const total = row.items.reduce((s, i) => s + i.price * i.quantity, 0);

  return {
    id: row.id,
    host_user_id: row.host_user_id,
    host_name: row.host_name,
    city: row.city,
    restaurant_id: row.restaurant_id,
    restaurant_name: restaurantName,
    title: row.title,
    status: row.status,
    items: row.items,
    total,
    created_at: row.created_at,
  };
}

export async function addGroupOrderItem(
  groupId: string,
  input: { member_name: string; dish_id: string; quantity?: number }
): Promise<GroupOrder> {
  const grp = await getGroupOrder(groupId);
  if (!grp) {
    throw new CommerceError('GROUP_NOT_FOUND', 'Group order not found.', 404);
  }
  if (grp.status !== 'OPEN') {
    throw new CommerceError('GROUP_CLOSED', 'This group order is already finalized.', 400);
  }

  const quantity = input.quantity ?? 1;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
    throw new CommerceError('INVALID_QUANTITY', 'Quantity must be between 1 and 20.', 400);
  }

  const dish = await storeGetDishById(input.dish_id);
  if (!dish) {
    throw new CommerceError('DISH_NOT_FOUND', `Dish "${input.dish_id}" not found.`, 404);
  }
  const rest = (await storeGetRestaurantById(dish.restaurant_id))!;
  if (rest.city.toLowerCase() !== grp.city.toLowerCase()) {
    throw new CommerceError(
      'CITY_MISMATCH',
      `Dish "${dish.name}" is in ${rest.city}, which does not match this group order city (${grp.city}).`,
      400
    );
  }
  if (!rest.is_open) {
    throw new CommerceError('RESTAURANT_CLOSED', 'That restaurant is currently closed.', 400);
  }
  if (grp.restaurant_id && grp.restaurant_id !== rest.id) {
    throw new CommerceError(
      'DIFFERENT_RESTAURANT',
      `This group order is locked to ${grp.restaurant_name || grp.restaurant_id}.`,
      409
    );
  }

  const items = [...grp.items];
  items.push({
    member_name: input.member_name.trim() || 'Friend',
    dish_id: dish.id,
    dish_name: dish.name,
    price: dish.price,
    quantity,
  });

  await storeUpdateGroupOrderItems(groupId, rest.id, items);
  return (await getGroupOrder(groupId))!;
}

export async function getGroupMenuOptions(groupId: string, restaurantId?: string) {
  const grp = await getGroupOrder(groupId);
  if (!grp) {
    throw new CommerceError('GROUP_NOT_FOUND', 'Group order not found.', 404);
  }

  const restaurants = grp.restaurant_id
    ? ((await storeGetRestaurantById(grp.restaurant_id)) ? [(await storeGetRestaurantById(grp.restaurant_id))!] : [])
    : (await storeListRestaurantsByCity(grp.city))
        .filter((r) => r.is_open)
        .sort((a, b) => b.rating - a.rating);

  const sanitizedRestaurants = restaurants.map((r) => ({
    id: r.id,
    name: r.name,
    cuisine: r.cuisine,
    description: sanitizeUntrustedText(r.description).sanitized,
    rating: r.rating,
    open_hours: r.open_hours,
  }));

  const targetRestId = grp.restaurant_id || restaurantId || sanitizedRestaurants[0]?.id || null;
  const dishes = targetRestId ? await storeListDishesByRestaurant(targetRestId) : [];

  return {
    group: grp,
    restaurants: sanitizedRestaurants,
    selected_restaurant_id: targetRestId,
    dishes,
  };
}

export async function importGroupToHostCart(
  user: UserProfile,
  groupId: string
): Promise<{
  imported: number;
  skipped: { dish_id: string; reason: string }[];
}> {
  const grp = await getGroupOrder(groupId);
  if (!grp) throw new CommerceError('GROUP_NOT_FOUND', 'Group order not found.', 404);
  if (grp.host_user_id !== user.id) {
    throw new CommerceError('FORBIDDEN', 'Only the group host can import items to checkout cart.', 403);
  }
  if (grp.status === 'ORDERED') {
    throw new CommerceError('GROUP_ALREADY_IMPORTED', 'This group order has already been imported.', 409);
  }

  let imported = 0;
  const skipped: { dish_id: string; reason: string }[] = [];

  for (const item of grp.items) {
    try {
      await addToCart(user, {
        dish_id: item.dish_id,
        quantity: item.quantity,
        replace_cart: imported === 0,
        added_by: item.member_name,
      });
      imported++;
    } catch (err) {
      skipped.push({
        dish_id: item.dish_id,
        reason: err instanceof Error ? err.message : 'Blocked by safety guardrail',
      });
    }
  }

  if (imported > 0) {
    await storeMarkGroupOrdered(groupId);
  }

  return { imported, skipped };
}
