import crypto from 'node:crypto';
import { getDb } from '../db/database.js';
import type { UserProfile } from '../types.js';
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

export function createGroupOrder(
  user: UserProfile,
  input: { title?: string; restaurant_id?: string }
): GroupOrder {
  const db = getDb();
  const id = 'grp-' + crypto.randomBytes(4).toString('hex');
  const now = new Date().toISOString();
  const title = input.title?.trim() || `${user.name}'s Group Lunch`;
  let restId: string | null = null;
  if (input.restaurant_id) {
    const menu = getMenu(user, input.restaurant_id);
    if (!menu.restaurant.is_open) {
      throw new CommerceError('RESTAURANT_CLOSED', `${menu.restaurant.name} is currently closed.`, 400);
    }
    restId = menu.restaurant.id;
  }

  db.prepare(`
    INSERT INTO group_orders (id, host_user_id, host_name, city, restaurant_id, title, status, items_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 'OPEN', '[]', ?)
  `).run(id, user.id, user.name, user.city, restId, title, now);

  return getGroupOrder(id)!;
}

export function getGroupOrder(groupId: string): GroupOrder | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM group_orders WHERE id = ?').get(groupId) as
    | {
        id: string;
        host_user_id: string;
        host_name: string;
        city: string;
        restaurant_id: string | null;
        title: string;
        status: 'OPEN' | 'ORDERED';
        items_json: string;
        created_at: string;
      }
    | undefined;
  if (!row) return null;

  let restaurantName: string | undefined;
  if (row.restaurant_id) {
    const r = db.prepare('SELECT name FROM restaurants WHERE id = ?').get(row.restaurant_id) as
      | { name: string }
      | undefined;
    restaurantName = r?.name;
  }

  const items: GroupOrderItem[] = JSON.parse(row.items_json || '[]');
  const total = items.reduce((s, i) => s + i.price * i.quantity, 0);

  return {
    id: row.id,
    host_user_id: row.host_user_id,
    host_name: row.host_name,
    city: row.city,
    restaurant_id: row.restaurant_id,
    restaurant_name: restaurantName,
    title: row.title,
    status: row.status,
    items,
    total,
    created_at: row.created_at,
  };
}

export function addGroupOrderItem(
  groupId: string,
  input: { member_name: string; dish_id: string; quantity?: number }
): GroupOrder {
  const db = getDb();
  const grp = getGroupOrder(groupId);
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

  const dRow = db
    .prepare(
      `
      SELECT d.id, d.name, d.price, d.restaurant_id, r.is_open, r.city
      FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
      WHERE UPPER(d.id) = UPPER(?)
    `
    )
    .get(input.dish_id.trim()) as
    | { id: string; name: string; price: number; restaurant_id: string; is_open: number; city: string }
    | undefined;

  if (!dRow) {
    throw new CommerceError('DISH_NOT_FOUND', `Dish "${input.dish_id}" not found.`, 404);
  }
  if (dRow.city.toLowerCase() !== grp.city.toLowerCase()) {
    throw new CommerceError(
      'CITY_MISMATCH',
      `Dish "${dRow.name}" is in ${dRow.city}, which does not match this group order city (${grp.city}).`,
      400
    );
  }
  if (dRow.is_open !== 1) {
    throw new CommerceError('RESTAURANT_CLOSED', 'That restaurant is currently closed.', 400);
  }
  if (grp.restaurant_id && grp.restaurant_id !== dRow.restaurant_id) {
    throw new CommerceError(
      'DIFFERENT_RESTAURANT',
      `This group order is locked to ${grp.restaurant_name || grp.restaurant_id}.`,
      409
    );
  }

  const items = [...grp.items];
  items.push({
    member_name: input.member_name.trim() || 'Friend',
    dish_id: dRow.id,
    dish_name: dRow.name,
    price: dRow.price,
    quantity,
  });

  db.prepare('UPDATE group_orders SET restaurant_id = ?, items_json = ? WHERE id = ?').run(
    dRow.restaurant_id,
    JSON.stringify(items),
    groupId
  );

  return getGroupOrder(groupId)!;
}

export function importGroupToHostCart(user: UserProfile, groupId: string): {
  imported: number;
  skipped: { dish_id: string; reason: string }[];
} {
  const grp = getGroupOrder(groupId);
  if (!grp) throw new CommerceError('GROUP_NOT_FOUND', 'Group order not found.', 404);
  if (grp.host_user_id !== user.id) {
    throw new CommerceError('FORBIDDEN', 'Only the group host can import items to checkout cart.', 403);
  }

  let imported = 0;
  const skipped: { dish_id: string; reason: string }[] = [];

  for (const item of grp.items) {
    try {
      addToCart(user, {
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

  return { imported, skipped };
}
