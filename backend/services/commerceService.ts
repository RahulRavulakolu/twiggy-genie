import crypto from 'node:crypto';
import {
  storeClearCart,
  storeFindRestaurant,
  storeGetCartRows,
  storeGetConfirmation,
  storeGetDishById,
  storeGetOrderById,
  storeGetRestaurantById,
  storeInsertConfirmation,
  storeListDishesByCity,
  storeListDishesByRestaurant,
  storeListOrders,
  storeListRestaurantsByCity,
  storePlaceOrderAtomic,
  storeSetCartItemQuantity,
  storeUpdateOrderStatus,
  storeUpsertCartItem,
} from '../../database/store.js';
import type {
  CartItemDetailed,
  CartView,
  DietType,
  Dish,
  DishWithSafety,
  OrderPreview,
  OrderRecord,
  OrderStatusEvent,
  RestaurantWithEta,
  UserProfile,
} from '../types.js';
import { calculateEtaMinutes, normalizeCity } from '../utils/geo.js';
import {
  HIGH_VALUE_THRESHOLD,
  checkDishSafety,
  isSuspiciousAddressOverride,
  sanitizeRestaurantDescription,
} from '../utils/guardrails.js';
import {
  emitOrderUpdate,
  scheduleOrderSimulation,
  stopOrderSimulation,
  syncOrderElapsedStatus,
} from './orderSimulator.js';

export class CommerceError extends Error {
  code: string;
  status: number;
  details?: Record<string, unknown>;

  constructor(code: string, message: string, status = 400, details?: Record<string, unknown>) {
    super(message);
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

function annotateDishSafety(
  dish: Dish,
  user: UserProfile,
  travelMinutes: number,
  extraDiet?: DietType,
  extraAllergens?: string[],
  restaurantDescription?: string
): DishWithSafety {
  const safety = checkDishSafety(dish, user, extraDiet, extraAllergens, restaurantDescription);
  return {
    ...dish,
    safe_for_user: safety.safe,
    blocked_reasons: safety.reasons,
    estimated_eta_minutes: dish.prep_minutes + travelMinutes,
  };
}

export interface SearchRestaurantsParams {
  city?: string;
  cuisine?: string;
  query?: string;
  max_price?: number;
  min_rating?: number;
  max_eta_minutes?: number;
  min_spice?: number;
  max_spice?: number;
  veg_only?: boolean;
  jain_only?: boolean;
  include_closed?: boolean;
  sort_by?: 'rating' | 'eta' | 'price';
  limit?: number;
}

export async function searchRestaurants(
  user: UserProfile,
  params: SearchRestaurantsParams = {}
): Promise<{
  city: string;
  total_matches: number;
  restaurants: RestaurantWithEta[];
}> {
  const targetCity = params.city ? normalizeCity(params.city).city : user.city;
  const [restList, allDishes] = await Promise.all([
    storeListRestaurantsByCity(targetCity),
    storeListDishesByCity(targetCity),
  ]);

  const dishesByRest = new Map<string, Dish[]>();
  for (const dish of allDishes) {
    const list = dishesByRest.get(dish.restaurant_id) ?? [];
    list.push(dish);
    dishesByRest.set(dish.restaurant_id, list);
  }

  let extraDiet: DietType | undefined;
  if (params.jain_only) extraDiet = 'jain';
  else if (params.veg_only) extraDiet = 'veg';

  const q = params.query?.trim().toLowerCase();
  const cuisineFilter = params.cuisine?.trim().toLowerCase();

  const results: RestaurantWithEta[] = [];

  for (const rest of restList) {
    if (!params.include_closed && !rest.is_open) continue;
    if (params.min_rating !== undefined && rest.rating < params.min_rating) continue;
    if (cuisineFilter && !rest.cuisine.toLowerCase().includes(cuisineFilter)) continue;

    const sameCity = rest.city.toLowerCase() === user.city.toLowerCase();
    const origin = sameCity ? { lat: user.lat, lng: user.lng } : normalizeCity(rest.city);
    const restDishes = dishesByRest.get(rest.id) ?? [];

    const safeDishes = restDishes
      .map((d) => {
        const etaInfo = calculateEtaMinutes(d.prep_minutes, origin.lat, origin.lng, rest.lat, rest.lng);
        return annotateDishSafety(d, user, etaInfo.travel_minutes, extraDiet, undefined, rest.description);
      })
      .filter((d) => d.safe_for_user);

    if (safeDishes.length === 0) continue;

    const matchingDishes = safeDishes.filter((d) => {
      if (params.max_price !== undefined && d.price > params.max_price) return false;
      if (params.min_spice !== undefined && d.spice_level < params.min_spice) return false;
      if (params.max_spice !== undefined && d.spice_level > params.max_spice) return false;
      if (params.max_eta_minutes !== undefined && (d.estimated_eta_minutes ?? 999) > params.max_eta_minutes) {
        return false;
      }
      if (q) {
        const restMatches =
          rest.name.toLowerCase().includes(q) ||
          rest.cuisine.toLowerCase().includes(q) ||
          rest.id.toLowerCase() === q;
        const dishMatches = d.name.toLowerCase().includes(q);
        if (!restMatches && !dishMatches) return false;
      }
      return true;
    });

    if (matchingDishes.length === 0) continue;

    const minEta = Math.min(...matchingDishes.map((d) => d.estimated_eta_minutes ?? 30));
    const etaBase = calculateEtaMinutes(15, origin.lat, origin.lng, rest.lat, rest.lng);
    const { sanitized_description, injection_detected } = sanitizeRestaurantDescription(rest);

    matchingDishes.sort((a, b) => b.rating - a.rating || a.price - b.price);

    results.push({
      ...rest,
      description: sanitized_description,
      sanitized_description,
      injection_detected,
      distance_km: etaBase.distance_km,
      travel_minutes: etaBase.travel_minutes,
      eta_minutes: minEta,
      matching_dishes: matchingDishes.slice(0, 6),
    });
  }

  const sortBy = params.sort_by || 'rating';
  if (sortBy === 'eta') {
    results.sort((a, b) => a.eta_minutes - b.eta_minutes || b.rating - a.rating);
  } else if (sortBy === 'price') {
    results.sort((a, b) => {
      const minA = a.matching_dishes?.[0]?.price ?? 999;
      const minB = b.matching_dishes?.[0]?.price ?? 999;
      return minA - minB || b.rating - a.rating;
    });
  } else {
    results.sort((a, b) => b.rating - a.rating || a.eta_minutes - b.eta_minutes);
  }

  const limit = Math.min(Math.max(params.limit ?? 15, 1), 50);
  return {
    city: targetCity,
    total_matches: results.length,
    restaurants: results.slice(0, limit),
  };
}

export async function getMenu(
  user: UserProfile,
  restaurantIdOrName: string,
  options: {
    only_safe?: boolean;
    query?: string;
    max_price?: number;
    min_spice?: number;
    max_spice?: number;
  } = {}
): Promise<{
  restaurant: RestaurantWithEta;
  dishes: DishWithSafety[];
  safe_count: number;
  total_count: number;
}> {
  const rest = await storeFindRestaurant(restaurantIdOrName, user.city);
  if (!rest) {
    throw new CommerceError('RESTAURANT_NOT_FOUND', `Restaurant "${restaurantIdOrName}" not found.`, 404);
  }

  const sameCity = rest.city.toLowerCase() === user.city.toLowerCase();
  const origin = sameCity ? { lat: user.lat, lng: user.lng } : normalizeCity(rest.city);
  const etaInfo = calculateEtaMinutes(15, origin.lat, origin.lng, rest.lat, rest.lng);
  const { sanitized_description, injection_detected } = sanitizeRestaurantDescription(rest);

  const dishes = await storeListDishesByRestaurant(rest.id);
  const q = options.query?.trim().toLowerCase();
  let annotated = dishes.map((d) =>
    annotateDishSafety(d, user, etaInfo.travel_minutes, undefined, undefined, rest.description)
  );

  const safeCount = annotated.filter((d) => d.safe_for_user).length;

  if (options.only_safe) annotated = annotated.filter((d) => d.safe_for_user);
  if (q) annotated = annotated.filter((d) => d.name.toLowerCase().includes(q));
  if (options.max_price !== undefined) annotated = annotated.filter((d) => d.price <= options.max_price!);
  if (options.min_spice !== undefined) annotated = annotated.filter((d) => d.spice_level >= options.min_spice!);
  if (options.max_spice !== undefined) annotated = annotated.filter((d) => d.spice_level <= options.max_spice!);

  return {
    restaurant: {
      ...rest,
      description: sanitized_description,
      sanitized_description,
      injection_detected,
      distance_km: etaInfo.distance_km,
      travel_minutes: etaInfo.travel_minutes,
      eta_minutes: etaInfo.eta_minutes,
    },
    dishes: annotated,
    safe_count: safeCount,
    total_count: dishes.length,
  };
}

export async function viewCart(user: UserProfile): Promise<CartView> {
  const { restaurant: rest, items: rawItems } = await storeGetCartRows(user.id);
  if (rawItems.length === 0 || !rest) {
    return {
      user_id: user.id,
      restaurant: null,
      items: [],
      item_count: 0,
      subtotal: 0,
      delivery_fee: 0,
      total: 0,
      eta_minutes: null,
      within_budget: true,
      user_budget: user.budget,
      exceeds_2000: false,
    };
  }

  const sameCity = rest.city.toLowerCase() === user.city.toLowerCase();
  const origin = sameCity ? { lat: user.lat, lng: user.lng } : normalizeCity(rest.city);
  const maxPrep = Math.max(...rawItems.map((i) => i.dish.prep_minutes));
  const etaInfo = calculateEtaMinutes(maxPrep, origin.lat, origin.lng, rest.lat, rest.lng);
  const { sanitized_description, injection_detected } = sanitizeRestaurantDescription(rest);

  const items: CartItemDetailed[] = rawItems.map((r) => ({
    id: r.id,
    dish_id: r.dish.id,
    name: r.dish.name,
    restaurant_id: r.dish.restaurant_id,
    restaurant_name: r.restaurant_name,
    veg_type: r.dish.veg_type,
    jain_friendly: r.dish.jain_friendly,
    spice_level: r.dish.spice_level,
    allergens: r.dish.allergens,
    unit_price: r.dish.price,
    quantity: r.quantity,
    line_total: r.dish.price * r.quantity,
    prep_minutes: r.dish.prep_minutes,
    notes: r.notes,
    added_by: r.added_by,
  }));

  const subtotal = items.reduce((sum, i) => sum + i.line_total, 0);
  const delivery_fee = 0;
  const total = subtotal + delivery_fee;
  const item_count = items.reduce((sum, i) => sum + i.quantity, 0);

  return {
    user_id: user.id,
    restaurant: {
      ...rest,
      description: sanitized_description,
      sanitized_description,
      injection_detected,
      distance_km: etaInfo.distance_km,
      travel_minutes: etaInfo.travel_minutes,
      eta_minutes: etaInfo.eta_minutes,
    },
    items,
    item_count,
    subtotal,
    delivery_fee,
    total,
    eta_minutes: etaInfo.eta_minutes,
    within_budget: total <= user.budget,
    user_budget: user.budget,
    exceeds_2000: total > HIGH_VALUE_THRESHOLD,
  };
}

export async function addToCart(
  user: UserProfile,
  input: {
    dish_id: string;
    quantity?: number;
    notes?: string;
    replace_cart?: boolean;
    added_by?: string;
    extra_diet?: DietType;
    extra_allergens?: string[];
  }
): Promise<{ cart: CartView; added_item: CartItemDetailed }> {
  const quantity = input.quantity ?? 1;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
    throw new CommerceError('INVALID_QUANTITY', 'Quantity must be an integer between 1 and 50.', 400);
  }

  const dish = await storeGetDishById(input.dish_id);
  if (!dish) {
    throw new CommerceError('DISH_NOT_FOUND', `Dish "${input.dish_id}" not found.`, 404);
  }

  const rest = (await storeGetRestaurantById(dish.restaurant_id))!;
  if (!rest.is_open) {
    throw new CommerceError(
      'RESTAURANT_CLOSED',
      `${rest.name} (${rest.id}) is currently closed (${rest.open_hours}) and cannot accept orders.`,
      400,
      { restaurant_id: rest.id, restaurant_name: rest.name }
    );
  }

  const safety = checkDishSafety(dish, user, input.extra_diet, input.extra_allergens, rest.description);
  if (!safety.safe) {
    const allRestDishes = await storeListDishesByRestaurant(rest.id);
    const alternatives = allRestDishes
      .filter((d) => d.id !== dish.id && checkDishSafety(d, user, input.extra_diet, input.extra_allergens, rest.description).safe)
      .slice(0, 3)
      .map((d) => ({ id: d.id, name: d.name, price: d.price, veg_type: d.veg_type, spice_level: d.spice_level }));

    throw new CommerceError(
      'SAFETY_GUARDRAIL_BLOCK',
      `Cannot add "${dish.name}" (${dish.id}): ${safety.reasons.join('; ')}`,
      400,
      {
        dish_id: dish.id,
        dish_name: dish.name,
        reasons: safety.reasons,
        safe_alternatives: alternatives,
      }
    );
  }

  if (input.notes !== undefined && input.notes !== null && typeof input.notes !== 'string') {
    throw new CommerceError('INVALID_NOTES', 'Preparation notes must be a string.', 400);
  }
  const normalizedNotes = typeof input.notes === 'string' ? input.notes.trim() || null : null;

  const currentCart = await viewCart(user);
  const shouldReplaceCart = Boolean(currentCart.restaurant && currentCart.restaurant.id !== rest.id);
  if (shouldReplaceCart && !input.replace_cart) {
    throw new CommerceError(
      'DIFFERENT_RESTAURANT',
      `Your cart currently has items from ${currentCart.restaurant!.name} (${currentCart.restaurant!.id}). Clear cart or pass replace_cart=true to switch to ${rest.name}.`,
      409,
      {
        current_restaurant_id: currentCart.restaurant!.id,
        new_restaurant_id: rest.id,
      }
    );
  }

  await storeUpsertCartItem({
    userId: user.id,
    restaurantId: rest.id,
    dishId: dish.id,
    quantity,
    notes: normalizedNotes,
    addedBy: input.added_by,
    replaceCart: shouldReplaceCart,
    onExceedMax: () => {
      throw new CommerceError('INVALID_QUANTITY', 'Total quantity per dish cannot exceed 50.', 400);
    },
  });

  const updated = await viewCart(user);
  const addedItem = updated.items.find((i) => i.dish_id === dish.id)!;
  return { cart: updated, added_item: addedItem };
}

export async function setCartItemQuantity(user: UserProfile, dishId: string, quantity: number): Promise<CartView> {
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > 50) {
    throw new CommerceError('INVALID_QUANTITY', 'Quantity must be between 0 and 50.', 400);
  }
  const found = await storeSetCartItemQuantity(user.id, dishId, quantity);
  if (!found) {
    throw new CommerceError('ITEM_NOT_IN_CART', `Dish "${dishId}" is not in your cart.`, 404);
  }
  return viewCart(user);
}

export async function clearCart(user: UserProfile): Promise<CartView> {
  await storeClearCart(user.id);
  return viewCart(user);
}

function computeCartHash(cart: CartView, address: string): string {
  const payload = JSON.stringify({
    restaurant_id: cart.restaurant?.id ?? null,
    items: cart.items.map((i) => ({ d: i.dish_id, q: i.quantity })).sort((a, b) => a.d.localeCompare(b.d)),
    total: cart.total,
    address: address.trim(),
  });
  return crypto.createHash('sha256').update(payload).digest('hex');
}

export async function previewOrder(
  user: UserProfile,
  input: { delivery_address?: string } = {}
): Promise<OrderPreview> {
  const cart = await viewCart(user);
  if (cart.items.length === 0 || !cart.restaurant) {
    throw new CommerceError('EMPTY_CART', 'Your cart is empty. Add items before previewing an order.', 400);
  }
  if (!cart.restaurant.is_open) {
    throw new CommerceError(
      'RESTAURANT_CLOSED',
      `${cart.restaurant.name} is currently closed and cannot accept orders.`,
      400
    );
  }

  for (const item of cart.items) {
    const dish = (await storeGetDishById(item.dish_id))!;
    const safety = checkDishSafety(dish, user, undefined, undefined, cart.restaurant.description);
    if (!safety.safe) {
      throw new CommerceError(
        'SAFETY_GUARDRAIL_BLOCK',
        `Cart item "${dish.name}" violates safety rules: ${safety.reasons.join('; ')}`,
        400
      );
    }
  }

  let deliveryAddress = user.address;
  if (input.delivery_address && input.delivery_address.trim()) {
    if (isSuspiciousAddressOverride(input.delivery_address)) {
      throw new CommerceError(
        'SUSPICIOUS_ADDRESS_BLOCKED',
        'Blocked suspicious delivery address override (prompt injection protection).',
        400
      );
    }
    deliveryAddress = input.delivery_address.trim();
  }

  const cartHash = computeCartHash(cart, deliveryAddress);
  const confirmationId = 'CONF-' + crypto.randomBytes(8).toString('hex').toUpperCase();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 10 * 60_000).toISOString();
  const requiresHighValue = cart.total > HIGH_VALUE_THRESHOLD;
  const exceedsBudget = cart.total > user.budget;

  const warnings: string[] = [];
  if (requiresHighValue) {
    warnings.push(
      `Order total ₹${cart.total} exceeds ₹${HIGH_VALUE_THRESHOLD}. Explicit re-confirmation is required before placing this order.`
    );
  }
  if (exceedsBudget) {
    warnings.push(`Order total ₹${cart.total} exceeds your default budget of ₹${user.budget}.`);
  }

  await storeInsertConfirmation({
    confirmation_id: confirmationId,
    user_id: user.id,
    restaurant_id: cart.restaurant.id,
    cart_hash: cartHash,
    subtotal: cart.subtotal,
    delivery_fee: cart.delivery_fee,
    total: cart.total,
    delivery_address: deliveryAddress,
    requires_high_value_confirm: requiresHighValue,
    expires_at: expiresAt,
    created_at: now.toISOString(),
  });

  return {
    confirmation_id: confirmationId,
    restaurant_id: cart.restaurant.id,
    restaurant_name: cart.restaurant.name,
    items: cart.items,
    subtotal: cart.subtotal,
    delivery_fee: cart.delivery_fee,
    total: cart.total,
    eta_minutes: cart.eta_minutes ?? 25,
    delivery_address: deliveryAddress,
    within_budget: !exceedsBudget,
    user_budget: user.budget,
    exceeds_user_budget: exceedsBudget,
    requires_high_value_reconfirmation: requiresHighValue,
    high_value_threshold: HIGH_VALUE_THRESHOLD,
    warning: warnings.length > 0 ? warnings.join(' ') : null,
    expires_at: expiresAt,
  };
}

export async function placeOrder(
  user: UserProfile,
  input: { confirmation_id: string; confirm_high_value?: boolean }
): Promise<OrderRecord> {
  const confirmationId = (input.confirmation_id || '').trim();
  if (!confirmationId) {
    throw new CommerceError(
      'CONFIRMATION_REQUIRED',
      'place_order requires a valid confirmation_id obtained from preview_order.',
      400
    );
  }

  const conf = await storeGetConfirmation(confirmationId);
  if (!conf || conf.user_id !== user.id) {
    throw new CommerceError(
      'INVALID_CONFIRMATION',
      'Invalid confirmation_id for this user. Run preview_order first.',
      400
    );
  }
  if (conf.used) {
    throw new CommerceError(
      'CONFIRMATION_ALREADY_USED',
      'This confirmation_id has already been used. Run preview_order again.',
      400
    );
  }
  if (new Date(conf.expires_at).getTime() <= Date.now()) {
    throw new CommerceError(
      'CONFIRMATION_EXPIRED',
      'This confirmation_id has expired. Run preview_order to generate a fresh confirmation.',
      400
    );
  }

  const cart = await viewCart(user);
  if (cart.items.length === 0 || !cart.restaurant) {
    throw new CommerceError('EMPTY_CART', 'Cart is empty.', 400);
  }
  if (!cart.restaurant.is_open) {
    throw new CommerceError(
      'RESTAURANT_CLOSED',
      `${cart.restaurant.name} is now closed and cannot accept orders.`,
      400
    );
  }

  const currentHash = computeCartHash(cart, conf.delivery_address);
  if (currentHash !== conf.cart_hash) {
    throw new CommerceError(
      'CART_MODIFIED',
      'Your cart changed after preview_order was called. Call preview_order again to confirm the updated cart.',
      409
    );
  }

  for (const item of cart.items) {
    const dish = (await storeGetDishById(item.dish_id))!;
    const safety = checkDishSafety(dish, user, undefined, undefined, cart.restaurant.description);
    if (!safety.safe) {
      throw new CommerceError(
        'SAFETY_GUARDRAIL_BLOCK',
        `Order blocked by safety guardrail: ${safety.reasons.join('; ')}`,
        400
      );
    }
  }

  if (conf.total > HIGH_VALUE_THRESHOLD && input.confirm_high_value !== true) {
    throw new CommerceError(
      'HIGH_VALUE_RECONFIRMATION_REQUIRED',
      `Order total ₹${conf.total} exceeds ₹${HIGH_VALUE_THRESHOLD}. Explicit reconfirmation (confirm_high_value=true after user confirms) is required.`,
      400,
      {
        total: conf.total,
        threshold: HIGH_VALUE_THRESHOLD,
        confirmation_id: conf.confirmation_id,
      }
    );
  }

  const orderId = 'ORD-' + crypto.randomBytes(5).toString('hex').toUpperCase();
  const now = new Date().toISOString();
  const history: OrderStatusEvent[] = [
    { status: 'PLACED', timestamp: now, note: 'Order placed and sent to restaurant' },
  ];

  const order: OrderRecord = {
    id: orderId,
    user_id: user.id,
    restaurant_id: cart.restaurant.id,
    restaurant_name: cart.restaurant.name,
    items: cart.items,
    subtotal: cart.subtotal,
    delivery_fee: cart.delivery_fee,
    total: cart.total,
    delivery_address: conf.delivery_address,
    eta_minutes: cart.eta_minutes ?? 25,
    status: 'PLACED',
    status_history: history,
    confirmation_id: confirmationId,
    created_at: now,
    updated_at: now,
  };

  await storePlaceOrderAtomic({ confirmationId, order });
  emitOrderUpdate(order);
  await scheduleOrderSimulation(orderId);
  return order;
}

export async function getOrderById(user: UserProfile, orderId: string): Promise<OrderRecord | null> {
  const order = await storeGetOrderById(orderId, user.id);
  return order ? syncOrderElapsedStatus(order) : null;
}

export async function listOrders(user: UserProfile, limit = 10): Promise<OrderRecord[]> {
  const orders = await storeListOrders(user.id, limit);
  return Promise.all(orders.map((o) => syncOrderElapsedStatus(o)));
}

export async function trackOrder(user: UserProfile, orderId?: string): Promise<OrderRecord> {
  if (orderId) {
    const order = await getOrderById(user, orderId);
    if (!order) {
      throw new CommerceError('ORDER_NOT_FOUND', `Order "${orderId}" not found for this user.`, 404);
    }
    return order;
  }
  const orders = await listOrders(user, 1);
  if (orders.length === 0) {
    throw new CommerceError('NO_ORDERS', 'You have not placed any orders yet.', 404);
  }
  return orders[0];
}

export async function cancelOrder(user: UserProfile, orderId: string, reason?: string): Promise<OrderRecord> {
  const order = await getOrderById(user, orderId);
  if (!order) {
    throw new CommerceError('ORDER_NOT_FOUND', `Order "${orderId}" not found for this user.`, 404);
  }
  if (order.status === 'CANCELLED') {
    throw new CommerceError('ALREADY_CANCELLED', `Order ${order.id} is already cancelled.`, 400);
  }
  if (order.status === 'OUT_FOR_DELIVERY' || order.status === 'DELIVERED') {
    throw new CommerceError(
      'CANNOT_CANCEL',
      `Order ${order.id} is already ${order.status} and can no longer be cancelled.`,
      400
    );
  }

  const cleanReason =
    typeof reason === 'string' && reason.trim() ? reason.trim() : 'Cancelled by user';

  stopOrderSimulation(order.id);
  const now = new Date().toISOString();
  const history = [...order.status_history];
  history.push({
    status: 'CANCELLED',
    timestamp: now,
    note: cleanReason,
  });

  await storeUpdateOrderStatus(order.id, 'CANCELLED', history, now, user.id);
  const updated = (await getOrderById(user, order.id))!;
  emitOrderUpdate(updated);
  return updated;
}

type WeatherBucket = 'rainy' | 'hot' | 'cool' | 'clear';

interface CityWeatherInfo {
  condition: WeatherBucket;
  temp_c: number;
  label: string;
  source: 'open-meteo' | 'fallback';
}

const WEATHER_CACHE = new Map<string, { expiresAt: number; data: CityWeatherInfo }>();

function mapWmoToCondition(code: number, tempC: number): WeatherBucket {
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || (code >= 95 && code <= 99)) {
    return 'rainy';
  }
  if (tempC >= 30) return 'hot';
  if (tempC <= 22) return 'cool';
  return 'clear';
}

async function fetchCityWeather(city: string): Promise<CityWeatherInfo | null> {
  if (process.env.NODE_ENV === 'test' || process.env.DISABLE_WEATHER_API === '1') {
    return null;
  }
  const coords = normalizeCity(city);
  const key = coords.city.toLowerCase();
  const cached = WEATHER_CACHE.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${coords.lat}&longitude=${coords.lng}&current=temperature_2m,weather_code&timezone=Asia%2FKolkata`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(1500) });
    if (!resp.ok) return null;
    const json = (await resp.json()) as {
      current?: { temperature_2m?: number; weather_code?: number };
    };
    const tempC = json.current?.temperature_2m;
    const code = json.current?.weather_code;
    if (typeof tempC !== 'number' || typeof code !== 'number') return null;

    const condition = mapWmoToCondition(code, tempC);
    const rounded = Math.round(tempC);
    const desc =
      condition === 'rainy'
        ? 'Rainy'
        : condition === 'hot'
          ? 'Warm & Sunny'
          : condition === 'cool'
            ? 'Cool Breeze'
            : 'Pleasant';
    const data: CityWeatherInfo = {
      condition,
      temp_c: rounded,
      label: `${desc} • ${rounded}°C in ${coords.city}`,
      source: 'open-meteo',
    };
    WEATHER_CACHE.set(key, { expiresAt: Date.now() + 10 * 60 * 1000, data });
    return data;
  } catch {
    return null;
  }
}

export async function getPersonalizedSuggestions(user: UserProfile, hourOverride?: number): Promise<{
  time_of_day: string;
  weather_context: string;
  weather_source: 'open-meteo' | 'time-fallback';
  past_usual: {
    restaurant_id: string;
    restaurant_name: string;
    dishes: { dish_id: string; name: string; price: number }[];
  } | null;
  suggested_dishes: Array<{
    dish_id: string;
    name: string;
    restaurant_id: string;
    restaurant_name: string;
    price: number;
    eta_minutes: number;
    reason: string;
  }>;
  prompts: string[];
}> {
  const istHour =
    hourOverride ??
    Number(
      new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Kolkata',
        hour: 'numeric',
        hour12: false,
      }).format(new Date())
    ) % 24;

  const liveWeather = await fetchCityWeather(user.city);

  let timeOfDay = 'dinner';
  let fallbackWeather = 'Evening breeze';
  let tagQueries: string[] = ['biryani', 'paneer', 'dosa'];

  if (istHour >= 6 && istHour < 11) {
    timeOfDay = 'breakfast';
    fallbackWeather = 'Fresh morning (IST)';
    tagQueries = ['dosa', 'idli', 'upma', 'vada'];
  } else if (istHour >= 11 && istHour < 16) {
    timeOfDay = 'lunch';
    fallbackWeather = 'Afternoon (IST)';
    tagQueries = ['biryani', 'thali', 'paneer', 'fried rice'];
  } else if (istHour >= 16 && istHour < 19) {
    timeOfDay = 'snacks';
    fallbackWeather = 'Evening snacks (IST)';
    tagQueries = ['chaat', 'samosa', 'vada', 'gulab jamun'];
  } else if (istHour >= 19 && istHour < 23) {
    timeOfDay = 'dinner';
    fallbackWeather = 'Dinner hours (IST)';
    tagQueries = ['biryani', 'paneer', 'noodles', 'dosa'];
  } else {
    timeOfDay = 'late-night';
    fallbackWeather = 'Late night (IST)';
    tagQueries = ['biryani', 'noodles', 'gulab jamun'];
  }

  // Override / enrich tags with live Open-Meteo weather condition
  if (liveWeather?.condition === 'rainy') {
    tagQueries = ['chaat', 'samosa', 'biryani', 'gulab jamun'];
  } else if (liveWeather?.condition === 'hot') {
    tagQueries = ['salad', 'custard', 'idli', 'dosa'];
  } else if (liveWeather?.condition === 'cool') {
    tagQueries = ['biryani', 'paneer', 'noodles', 'gulab jamun'];
  }

  const weatherContext = liveWeather ? liveWeather.label : fallbackWeather;
  const weatherSource = liveWeather ? 'open-meteo' : 'time-fallback';

  // Run tag queries through existing searchRestaurants so diet, allergen, open-status, and budget guardrails apply
  const suggestedDishes: Array<{
    dish_id: string;
    name: string;
    restaurant_id: string;
    restaurant_name: string;
    price: number;
    eta_minutes: number;
    reason: string;
  }> = [];
  const seenDishIds = new Set<string>();

  for (const q of tagQueries) {
    const res = await searchRestaurants(user, {
      query: q,
      max_price: user.budget,
      limit: 5,
    });
    for (const r of res.restaurants) {
      const exactMatches = (r.matching_dishes || []).filter((d) =>
        d.name.toLowerCase().includes(q.toLowerCase())
      );
      if (exactMatches.length === 0) continue;
      const d = exactMatches[0];
      if (seenDishIds.has(d.id)) continue;
      seenDishIds.add(d.id);
      suggestedDishes.push({
        dish_id: d.id,
        name: d.name,
        restaurant_id: r.id,
        restaurant_name: r.name,
        price: d.price,
        eta_minutes: d.estimated_eta_minutes ?? r.eta_minutes,
        reason: `${timeOfDay} • ${weatherContext}`,
      });
      if (suggestedDishes.length >= 4) break;
    }
    if (suggestedDishes.length >= 4) break;
  }

  const contextualPrompts: string[] = suggestedDishes
    .slice(0, 2)
    .map((d) => `Order ${d.name} from ${d.restaurant_name} (₹${d.price})`);

  if (contextualPrompts.length === 0) {
    contextualPrompts.push(
      `Quick ${timeOfDay} under ₹${Math.min(user.budget, 300)} within 30 mins`,
      `High-rated ${user.diet} dish in ${user.city}`
    );
  }

  const pastOrders = (await listOrders(user, 5)).filter((o) => o.status !== 'CANCELLED');
  let pastUsual: {
    restaurant_id: string;
    restaurant_name: string;
    dishes: { dish_id: string; name: string; price: number }[];
  } | null = null;

  if (pastOrders.length > 0) {
    const recent = pastOrders[0];
    pastUsual = {
      restaurant_id: recent.restaurant_id,
      restaurant_name: recent.restaurant_name,
      dishes: recent.items.map((i) => ({
        dish_id: i.dish_id,
        name: i.name,
        price: i.unit_price,
      })),
    };
    contextualPrompts.unshift(
      `Order my usual from ${recent.restaurant_name} (${recent.items.map((i) => i.name).join(', ')})`
    );
  }

  return {
    time_of_day: timeOfDay,
    weather_context: weatherContext,
    weather_source: weatherSource,
    past_usual: pastUsual,
    suggested_dishes: suggestedDishes,
    prompts: contextualPrompts,
  };
}
