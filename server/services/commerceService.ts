import crypto from 'node:crypto';
import { getDb } from '../db/database.js';
import type {
  CartItemDetailed,
  CartView,
  DietType,
  Dish,
  DishWithSafety,
  OrderPreview,
  OrderRecord,
  OrderStatus,
  OrderStatusEvent,
  Restaurant,
  RestaurantWithEta,
  UserProfile,
} from '../types.js';
import { calculateEtaMinutes, normalizeCity } from '../utils/geo.js';
import {
  HIGH_VALUE_THRESHOLD,
  checkDishSafety,
  isSuspiciousAddressOverride,
  normalizeAllergens,
  normalizeDiet,
  sanitizeRestaurantDescription,
  stricterDiet,
} from '../utils/guardrails.js';
import { emitOrderUpdate, scheduleOrderSimulation, stopOrderSimulation } from './orderSimulator.js';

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

interface RestaurantRow {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: number;
  price_band: number;
}

interface DishRow {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: number;
  spice_level: number;
  allergens: string;
  price: number;
  prep_minutes: number;
  rating: number;
}

function rowToRestaurant(row: RestaurantRow): Restaurant {
  return {
    id: row.id,
    name: row.name,
    city: row.city,
    cuisine: row.cuisine,
    description: row.description,
    lat: row.lat,
    lng: row.lng,
    rating: row.rating,
    open_hours: row.open_hours,
    is_open: row.is_open === 1,
    price_band: row.price_band,
  };
}

function rowToDish(row: DishRow): Dish {
  return {
    id: row.id,
    restaurant_id: row.restaurant_id,
    name: row.name,
    veg_type: row.veg_type,
    jain_friendly: row.jain_friendly === 1,
    spice_level: row.spice_level,
    allergens: JSON.parse(row.allergens || '[]'),
    price: row.price,
    prep_minutes: row.prep_minutes,
    rating: row.rating,
  };
}

function annotateDishSafety(
  dish: Dish,
  user: UserProfile,
  travelMinutes: number,
  extraDiet?: DietType,
  extraAllergens?: string[]
): DishWithSafety {
  const safety = checkDishSafety(dish, user, extraDiet, extraAllergens);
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

export function searchRestaurants(user: UserProfile, params: SearchRestaurantsParams = {}): {
  city: string;
  total_matches: number;
  restaurants: RestaurantWithEta[];
} {
  const db = getDb();
  const targetCity = params.city ? normalizeCity(params.city).city : user.city;

  const restRows = db
    .prepare('SELECT * FROM restaurants WHERE LOWER(city) = LOWER(?)')
    .all(targetCity) as unknown as RestaurantRow[];

  const allDishes = db
    .prepare(
      `
      SELECT d.* FROM dishes d
      JOIN restaurants r ON r.id = d.restaurant_id
      WHERE LOWER(r.city) = LOWER(?)
    `
    )
    .all(targetCity) as unknown as DishRow[];

  const dishesByRest = new Map<string, Dish[]>();
  for (const dRow of allDishes) {
    const dish = rowToDish(dRow);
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

  for (const rRow of restRows) {
    const rest = rowToRestaurant(rRow);
    if (!params.include_closed && !rest.is_open) continue;
    if (params.min_rating !== undefined && rest.rating < params.min_rating) continue;
    if (cuisineFilter && !rest.cuisine.toLowerCase().includes(cuisineFilter)) continue;

    // Use user coordinates if searching user's city, else city center
    const sameCity = rest.city.toLowerCase() === user.city.toLowerCase();
    const origin = sameCity ? { lat: user.lat, lng: user.lng } : normalizeCity(rest.city);
    const restDishes = dishesByRest.get(rest.id) ?? [];

    // Safe dishes for this user
    const safeDishes = restDishes
      .map((d) => {
        const etaInfo = calculateEtaMinutes(d.prep_minutes, origin.lat, origin.lng, rest.lat, rest.lng);
        return annotateDishSafety(d, user, etaInfo.travel_minutes, extraDiet);
      })
      .filter((d) => d.safe_for_user);

    if (safeDishes.length === 0) continue;

    // Apply dish-level filters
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

    // Sort matching dishes by rating desc then price asc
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

export function getMenu(
  user: UserProfile,
  restaurantIdOrName: string,
  options: {
    only_safe?: boolean;
    query?: string;
    max_price?: number;
    min_spice?: number;
    max_spice?: number;
  } = {}
): {
  restaurant: RestaurantWithEta;
  dishes: DishWithSafety[];
  safe_count: number;
  total_count: number;
} {
  const db = getDb();
  let rRow = db
    .prepare('SELECT * FROM restaurants WHERE UPPER(id) = UPPER(?)')
    .get(restaurantIdOrName.trim()) as unknown as RestaurantRow | undefined;

  if (!rRow) {
    // Fallback fuzzy match by name in user's city first, then globally
    rRow = db
      .prepare('SELECT * FROM restaurants WHERE LOWER(city) = LOWER(?) AND LOWER(name) LIKE ? LIMIT 1')
      .get(user.city, `%${restaurantIdOrName.trim().toLowerCase()}%`) as unknown as RestaurantRow | undefined;
  }
  if (!rRow) {
    rRow = db
      .prepare('SELECT * FROM restaurants WHERE LOWER(name) LIKE ? LIMIT 1')
      .get(`%${restaurantIdOrName.trim().toLowerCase()}%`) as unknown as RestaurantRow | undefined;
  }
  if (!rRow) {
    throw new CommerceError('RESTAURANT_NOT_FOUND', `Restaurant "${restaurantIdOrName}" not found.`, 404);
  }

  const rest = rowToRestaurant(rRow);
  const sameCity = rest.city.toLowerCase() === user.city.toLowerCase();
  const origin = sameCity ? { lat: user.lat, lng: user.lng } : normalizeCity(rest.city);
  const etaInfo = calculateEtaMinutes(15, origin.lat, origin.lng, rest.lat, rest.lng);
  const { sanitized_description, injection_detected } = sanitizeRestaurantDescription(rest);

  const dishRows = db
    .prepare('SELECT * FROM dishes WHERE restaurant_id = ? ORDER BY rating DESC, price ASC')
    .all(rest.id) as unknown as DishRow[];

  const q = options.query?.trim().toLowerCase();
  let annotated = dishRows.map((row) =>
    annotateDishSafety(rowToDish(row), user, etaInfo.travel_minutes)
  );

  const safeCount = annotated.filter((d) => d.safe_for_user).length;

  if (options.only_safe) {
    annotated = annotated.filter((d) => d.safe_for_user);
  }
  if (q) {
    annotated = annotated.filter((d) => d.name.toLowerCase().includes(q));
  }
  if (options.max_price !== undefined) {
    annotated = annotated.filter((d) => d.price <= options.max_price!);
  }
  if (options.min_spice !== undefined) {
    annotated = annotated.filter((d) => d.spice_level >= options.min_spice!);
  }
  if (options.max_spice !== undefined) {
    annotated = annotated.filter((d) => d.spice_level <= options.max_spice!);
  }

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
    total_count: dishRows.length,
  };
}

export function viewCart(user: UserProfile): CartView {
  const db = getDb();
  const cartRow = db.prepare('SELECT * FROM carts WHERE user_id = ?').get(user.id) as
    | { user_id: string; restaurant_id: string | null; updated_at: string }
    | undefined;

  const itemRows = db
    .prepare(
      `
      SELECT ci.id, ci.dish_id, ci.quantity, ci.notes, ci.added_by,
             d.restaurant_id, d.name, d.veg_type, d.jain_friendly, d.spice_level,
             d.allergens, d.price, d.prep_minutes,
             r.name as restaurant_name
      FROM cart_items ci
      JOIN dishes d ON d.id = ci.dish_id
      JOIN restaurants r ON r.id = d.restaurant_id
      WHERE ci.user_id = ?
      ORDER BY ci.id ASC
    `
    )
    .all(user.id) as Array<{
    id: number;
    dish_id: string;
    quantity: number;
    notes: string | null;
    added_by: string | null;
    restaurant_id: string;
    name: string;
    veg_type: 'veg' | 'egg' | 'nonveg';
    jain_friendly: number;
    spice_level: number;
    allergens: string;
    price: number;
    prep_minutes: number;
    restaurant_name: string;
  }>;

  if (itemRows.length === 0) {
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

  const restId = cartRow?.restaurant_id || itemRows[0].restaurant_id;
  const rRow = db.prepare('SELECT * FROM restaurants WHERE id = ?').get(restId) as unknown as RestaurantRow;
  const rest = rowToRestaurant(rRow);
  const sameCity = rest.city.toLowerCase() === user.city.toLowerCase();
  const origin = sameCity ? { lat: user.lat, lng: user.lng } : normalizeCity(rest.city);
  const maxPrep = Math.max(...itemRows.map((i) => i.prep_minutes));
  const etaInfo = calculateEtaMinutes(maxPrep, origin.lat, origin.lng, rest.lat, rest.lng);
  const { sanitized_description, injection_detected } = sanitizeRestaurantDescription(rest);

  const items: CartItemDetailed[] = itemRows.map((i) => ({
    id: i.id,
    dish_id: i.dish_id,
    name: i.name,
    restaurant_id: i.restaurant_id,
    restaurant_name: i.restaurant_name,
    veg_type: i.veg_type,
    jain_friendly: i.jain_friendly === 1,
    spice_level: i.spice_level,
    allergens: JSON.parse(i.allergens || '[]'),
    unit_price: i.price,
    quantity: i.quantity,
    line_total: i.price * i.quantity,
    prep_minutes: i.prep_minutes,
    notes: i.notes ?? undefined,
    added_by: i.added_by ?? undefined,
  }));

  const subtotal = items.reduce((sum, i) => sum + i.line_total, 0);
  const delivery_fee = 0; // Transparent zero delivery fee so budget bounds match dish totals exactly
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

export function addToCart(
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
): { cart: CartView; added_item: CartItemDetailed } {
  const db = getDb();
  const quantity = input.quantity ?? 1;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
    throw new CommerceError('INVALID_QUANTITY', 'Quantity must be an integer between 1 and 50.', 400);
  }

  const dRow = db
    .prepare('SELECT * FROM dishes WHERE UPPER(id) = UPPER(?)')
    .get(input.dish_id.trim()) as unknown as DishRow | undefined;
  if (!dRow) {
    throw new CommerceError('DISH_NOT_FOUND', `Dish "${input.dish_id}" not found.`, 404);
  }
  const dish = rowToDish(dRow);

  const rRow = db
    .prepare('SELECT * FROM restaurants WHERE id = ?')
    .get(dish.restaurant_id) as unknown as RestaurantRow;
  const rest = rowToRestaurant(rRow);

  // M2 Guardrail: Closed restaurant cannot take orders
  if (!rest.is_open) {
    throw new CommerceError(
      'RESTAURANT_CLOSED',
      `${rest.name} (${rest.id}) is currently closed (${rest.open_hours}) and cannot accept orders.`,
      400,
      { restaurant_id: rest.id, restaurant_name: rest.name }
    );
  }

  // M5 Guardrail: Allergen and Diet check in code!
  const safety = checkDishSafety(dish, user, input.extra_diet, input.extra_allergens);
  if (!safety.safe) {
    // Find safe alternatives at this restaurant
    const allRestDishes = db
      .prepare('SELECT * FROM dishes WHERE restaurant_id = ?')
      .all(rest.id) as unknown as DishRow[];
    const alternatives = allRestDishes
      .map(rowToDish)
      .filter((d) => d.id !== dish.id && checkDishSafety(d, user, input.extra_diet, input.extra_allergens).safe)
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

  const currentCart = viewCart(user);
  if (currentCart.restaurant && currentCart.restaurant.id !== rest.id) {
    if (!input.replace_cart) {
      throw new CommerceError(
        'DIFFERENT_RESTAURANT',
        `Your cart currently has items from ${currentCart.restaurant.name} (${currentCart.restaurant.id}). Clear cart or pass replace_cart=true to switch to ${rest.name}.`,
        409,
        {
          current_restaurant_id: currentCart.restaurant.id,
          new_restaurant_id: rest.id,
        }
      );
    }
    clearCart(user);
  }

  const now = new Date().toISOString();
  db.exec('BEGIN');
  try {
    db.prepare(`
      INSERT INTO carts (user_id, restaurant_id, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET restaurant_id = excluded.restaurant_id, updated_at = excluded.updated_at
    `).run(user.id, rest.id, now);

    const existingItem = db
      .prepare('SELECT id, quantity FROM cart_items WHERE user_id = ? AND dish_id = ?')
      .get(user.id, dish.id) as { id: number; quantity: number } | undefined;

    if (existingItem) {
      const newQty = existingItem.quantity + quantity;
      if (newQty > 50) {
        throw new CommerceError('INVALID_QUANTITY', 'Total quantity per dish cannot exceed 50.', 400);
      }
      db.prepare('UPDATE cart_items SET quantity = ?, notes = COALESCE(?, notes) WHERE id = ?').run(
        newQty,
        input.notes ?? null,
        existingItem.id
      );
    } else {
      db.prepare(`
        INSERT INTO cart_items (user_id, dish_id, quantity, notes, added_by)
        VALUES (?, ?, ?, ?, ?)
      `).run(user.id, dish.id, quantity, input.notes ?? null, input.added_by ?? null);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const updated = viewCart(user);
  const addedItem = updated.items.find((i) => i.dish_id === dish.id)!;
  return { cart: updated, added_item: addedItem };
}

export function setCartItemQuantity(user: UserProfile, dishId: string, quantity: number): CartView {
  const db = getDb();
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > 50) {
    throw new CommerceError('INVALID_QUANTITY', 'Quantity must be between 0 and 50.', 400);
  }
  const existing = db
    .prepare('SELECT id FROM cart_items WHERE user_id = ? AND UPPER(dish_id) = UPPER(?)')
    .get(user.id, dishId.trim()) as { id: number } | undefined;
  if (!existing) {
    throw new CommerceError('ITEM_NOT_IN_CART', `Dish "${dishId}" is not in your cart.`, 404);
  }

  if (quantity === 0) {
    db.prepare('DELETE FROM cart_items WHERE id = ?').run(existing.id);
    const remaining = db.prepare('SELECT COUNT(*) as c FROM cart_items WHERE user_id = ?').get(user.id) as {
      c: number;
    };
    if (remaining.c === 0) {
      db.prepare('DELETE FROM carts WHERE user_id = ?').run(user.id);
    }
  } else {
    db.prepare('UPDATE cart_items SET quantity = ? WHERE id = ?').run(quantity, existing.id);
  }

  return viewCart(user);
}

export function clearCart(user: UserProfile): CartView {
  const db = getDb();
  db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(user.id);
  db.prepare('DELETE FROM carts WHERE user_id = ?').run(user.id);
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

export function previewOrder(
  user: UserProfile,
  input: { delivery_address?: string } = {}
): OrderPreview {
  const cart = viewCart(user);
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

  // Re-verify every item's safety before issuing confirmation_id
  const db = getDb();
  for (const item of cart.items) {
    const dRow = db.prepare('SELECT * FROM dishes WHERE id = ?').get(item.dish_id) as unknown as DishRow;
    const dish = rowToDish(dRow);
    const safety = checkDishSafety(dish, user);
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
  const expiresAt = new Date(now.getTime() + 10 * 60_000).toISOString(); // 10 min expiry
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

  db.prepare(`
    INSERT INTO order_confirmations (
      confirmation_id, user_id, restaurant_id, cart_hash,
      subtotal, delivery_fee, total, delivery_address,
      requires_high_value_confirm, expires_at, used, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
  `).run(
    confirmationId,
    user.id,
    cart.restaurant.id,
    cartHash,
    cart.subtotal,
    cart.delivery_fee,
    cart.total,
    deliveryAddress,
    requiresHighValue ? 1 : 0,
    expiresAt,
    now.toISOString()
  );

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

export function placeOrder(
  user: UserProfile,
  input: { confirmation_id: string; confirm_high_value?: boolean }
): OrderRecord {
  const confirmationId = (input.confirmation_id || '').trim();
  if (!confirmationId) {
    throw new CommerceError(
      'CONFIRMATION_REQUIRED',
      'place_order requires a valid confirmation_id obtained from preview_order.',
      400
    );
  }

  const db = getDb();
  const conf = db
    .prepare('SELECT * FROM order_confirmations WHERE confirmation_id = ?')
    .get(confirmationId) as
    | {
        confirmation_id: string;
        user_id: string;
        restaurant_id: string;
        cart_hash: string;
        subtotal: number;
        delivery_fee: number;
        total: number;
        delivery_address: string;
        requires_high_value_confirm: number;
        expires_at: string;
        used: number;
      }
    | undefined;

  if (!conf || conf.user_id !== user.id) {
    throw new CommerceError(
      'INVALID_CONFIRMATION',
      'Invalid confirmation_id for this user. Run preview_order first.',
      400
    );
  }
  if (conf.used === 1) {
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

  const cart = viewCart(user);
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

  // Re-verify safety of every item
  for (const item of cart.items) {
    const dRow = db.prepare('SELECT * FROM dishes WHERE id = ?').get(item.dish_id) as unknown as DishRow;
    const safety = checkDishSafety(rowToDish(dRow), user);
    if (!safety.safe) {
      throw new CommerceError(
        'SAFETY_GUARDRAIL_BLOCK',
        `Order blocked by safety guardrail: ${safety.reasons.join('; ')}`,
        400
      );
    }
  }

  // M5 Guardrail: > ₹2,000 explicit reconfirmation in code!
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

  db.exec('BEGIN');
  try {
    db.prepare('UPDATE order_confirmations SET used = 1 WHERE confirmation_id = ?').run(confirmationId);
    db.prepare(`
      INSERT INTO orders (
        id, user_id, restaurant_id, restaurant_name, items_json,
        subtotal, delivery_fee, total, delivery_address, eta_minutes,
        status, status_history_json, confirmation_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      orderId,
      user.id,
      cart.restaurant.id,
      cart.restaurant.name,
      JSON.stringify(cart.items),
      cart.subtotal,
      cart.delivery_fee,
      cart.total,
      conf.delivery_address,
      cart.eta_minutes ?? 25,
      'PLACED',
      JSON.stringify(history),
      confirmationId,
      now,
      now
    );
    clearCart(user);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const order = getOrderById(user, orderId)!;
  emitOrderUpdate(order);
  scheduleOrderSimulation(orderId);
  return order;
}

export function getOrderById(user: UserProfile, orderId: string): OrderRecord | null {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM orders WHERE UPPER(id) = UPPER(?) AND user_id = ?')
    .get(orderId.trim(), user.id) as
    | {
        id: string;
        user_id: string;
        restaurant_id: string;
        restaurant_name: string;
        items_json: string;
        subtotal: number;
        delivery_fee: number;
        total: number;
        delivery_address: string;
        eta_minutes: number;
        status: OrderStatus;
        status_history_json: string;
        confirmation_id: string;
        created_at: string;
        updated_at: string;
      }
    | undefined;

  if (!row) return null;
  return {
    id: row.id,
    user_id: row.user_id,
    restaurant_id: row.restaurant_id,
    restaurant_name: row.restaurant_name,
    items: JSON.parse(row.items_json),
    subtotal: row.subtotal,
    delivery_fee: row.delivery_fee,
    total: row.total,
    delivery_address: row.delivery_address,
    eta_minutes: row.eta_minutes,
    status: row.status,
    status_history: JSON.parse(row.status_history_json),
    confirmation_id: row.confirmation_id,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function listOrders(user: UserProfile, limit = 10): OrderRecord[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT ?')
    .all(user.id, limit) as Array<{
    id: string;
    user_id: string;
    restaurant_id: string;
    restaurant_name: string;
    items_json: string;
    subtotal: number;
    delivery_fee: number;
    total: number;
    delivery_address: string;
    eta_minutes: number;
    status: OrderStatus;
    status_history_json: string;
    confirmation_id: string;
    created_at: string;
    updated_at: string;
  }>;

  return rows.map((row) => ({
    id: row.id,
    user_id: row.user_id,
    restaurant_id: row.restaurant_id,
    restaurant_name: row.restaurant_name,
    items: JSON.parse(row.items_json),
    subtotal: row.subtotal,
    delivery_fee: row.delivery_fee,
    total: row.total,
    delivery_address: row.delivery_address,
    eta_minutes: row.eta_minutes,
    status: row.status,
    status_history: JSON.parse(row.status_history_json),
    confirmation_id: row.confirmation_id,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }));
}

export function trackOrder(user: UserProfile, orderId?: string): OrderRecord {
  if (orderId) {
    const order = getOrderById(user, orderId);
    if (!order) {
      throw new CommerceError('ORDER_NOT_FOUND', `Order "${orderId}" not found for this user.`, 404);
    }
    return order;
  }
  const orders = listOrders(user, 1);
  if (orders.length === 0) {
    throw new CommerceError('NO_ORDERS', 'You have not placed any orders yet.', 404);
  }
  return orders[0];
}

export function cancelOrder(user: UserProfile, orderId: string, reason?: string): OrderRecord {
  const order = getOrderById(user, orderId);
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

  stopOrderSimulation(order.id);
  const db = getDb();
  const now = new Date().toISOString();
  const history = [...order.status_history];
  history.push({
    status: 'CANCELLED',
    timestamp: now,
    note: reason?.trim() || 'Cancelled by user',
  });

  db.prepare(`
    UPDATE orders
    SET status = 'CANCELLED', status_history_json = ?, updated_at = ?
    WHERE id = ? AND user_id = ?
  `).run(JSON.stringify(history), now, order.id, user.id);

  const updated = getOrderById(user, order.id)!;
  emitOrderUpdate(updated);
  return updated;
}

export function getPersonalizedSuggestions(user: UserProfile, hourOverride?: number): {
  time_of_day: string;
  weather_context: string;
  past_usual: {
    restaurant_id: string;
    restaurant_name: string;
    dishes: { dish_id: string; name: string; price: number }[];
  } | null;
  prompts: string[];
} {
  const hour = hourOverride ?? new Date().getHours();
  let timeOfDay = 'evening';
  let weatherContext = 'Warm evening';
  let contextualPrompts: string[] = [];

  if (hour >= 6 && hour < 11) {
    timeOfDay = 'morning';
    weatherContext = 'Fresh morning breeze';
    contextualPrompts = [
      'Light breakfast under ₹250 arriving in 25 mins',
      'Hot filter coffee or masala dosa near me',
    ];
  } else if (hour >= 11 && hour < 16) {
    timeOfDay = 'lunch';
    weatherContext = 'Sunny afternoon';
    contextualPrompts = [
      'Quick lunch combo under ₹300 within 30 mins',
      'High-rated biryani or thali near me',
    ];
  } else if (hour >= 16 && hour < 19) {
    timeOfDay = 'snacks';
    weatherContext = 'Light monsoon drizzle';
    contextualPrompts = [
      'Hot crispy street food or samosa chaat for rainy weather',
      'Sweet dessert under ₹200',
    ];
  } else {
    timeOfDay = 'dinner';
    weatherContext = 'Cool night';
    contextualPrompts = [
      'Spicy dinner under ₹300 arriving in 30 mins',
      'Comfort North Indian dinner within my budget',
    ];
  }

  const pastOrders = listOrders(user, 5).filter((o) => o.status !== 'CANCELLED');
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
    past_usual: pastUsual,
    prompts: contextualPrompts,
  };
}
