import { getDb, isTestSqliteMode } from './database.js';
import { getSupabaseClient, isSupabaseConfigured } from './supabase.js';
import type {
  CartItemDetailed,
  DietType,
  Dish,
  OrderRecord,
  OrderStatus,
  OrderStatusEvent,
  Restaurant,
  ToolTraceItem,
  UserProfile,
} from '../backend/types.js';
import { normalizeAllergens, normalizeDiet } from '../backend/utils/guardrails.js';

export function usingSupabase(): boolean {
  return isSupabaseConfigured() && !isTestSqliteMode();
}

export interface StoredUserRow {
  id: string;
  firebase_uid?: string | null;
  email: string;
  password_hash: string;
  name: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  diet: string;
  allergens: string[] | string;
  budget: number;
  is_eval: boolean | number;
  created_at: string;
}

export function mapUserRow(row: StoredUserRow): UserProfile {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    city: row.city,
    address: row.address,
    lat: row.lat,
    lng: row.lng,
    diet: normalizeDiet(row.diet),
    allergens: Array.isArray(row.allergens)
      ? normalizeAllergens(row.allergens)
      : normalizeAllergens(JSON.parse(row.allergens || '[]')),
    budget: row.budget,
    is_eval: row.is_eval === true || row.is_eval === 1,
    created_at: row.created_at,
  };
}

function mapRestRow(row: Record<string, unknown>): Restaurant {
  return {
    id: String(row.id),
    name: String(row.name),
    city: String(row.city),
    cuisine: String(row.cuisine),
    description: String(row.description),
    lat: Number(row.lat),
    lng: Number(row.lng),
    rating: Number(row.rating),
    open_hours: String(row.open_hours),
    is_open: row.is_open === true || row.is_open === 1,
    price_band: Number(row.price_band),
  };
}

function mapDishRow(row: Record<string, unknown>): Dish {
  return {
    id: String(row.id),
    restaurant_id: String(row.restaurant_id),
    name: String(row.name),
    veg_type: row.veg_type as 'veg' | 'egg' | 'nonveg',
    jain_friendly: row.jain_friendly === true || row.jain_friendly === 1,
    spice_level: Number(row.spice_level),
    allergens: Array.isArray(row.allergens)
      ? (row.allergens as string[])
      : (JSON.parse(String(row.allergens || '[]')) as string[]),
    price: Number(row.price),
    prep_minutes: Number(row.prep_minutes),
    rating: Number(row.rating),
  };
}

function mapOrderRow(row: Record<string, unknown>): OrderRecord {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    restaurant_id: String(row.restaurant_id),
    restaurant_name: String(row.restaurant_name),
    items: (typeof row.items_json === 'string'
      ? JSON.parse(row.items_json)
      : row.items_json) as CartItemDetailed[],
    subtotal: Number(row.subtotal),
    delivery_fee: Number(row.delivery_fee),
    total: Number(row.total),
    delivery_address: String(row.delivery_address),
    eta_minutes: Number(row.eta_minutes),
    status: row.status as OrderStatus,
    status_history: (typeof row.status_history_json === 'string'
      ? JSON.parse(row.status_history_json)
      : row.status_history_json) as OrderStatusEvent[],
    confirmation_id: String(row.confirmation_id),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

// ============================================================================
// USERS & TOKENS
// ============================================================================

export async function storeInsertToken(token: string, userId: string, createdAt: string, expiresAt: string): Promise<void> {
  if (usingSupabase()) {
    const sb = getSupabaseClient()!;
    const { error } = await sb.from('tokens').insert({ token, user_id: userId, created_at: createdAt, expires_at: expiresAt });
    if (error) throw new Error(error.message);
    return;
  }
  getDb()
    .prepare('INSERT INTO tokens (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .run(token, userId, createdAt, expiresAt);
}

export async function storeGetUserByToken(token: string): Promise<UserProfile | null> {
  if (!token) return null;
  const nowIso = new Date().toISOString();
  if (usingSupabase()) {
    const sb = getSupabaseClient()!;
    const { data: tokRow } = await sb
      .from('tokens')
      .select('user_id, expires_at')
      .eq('token', token)
      .gt('expires_at', nowIso)
      .maybeSingle();
    if (!tokRow) return null;
    return storeGetUserById(tokRow.user_id);
  }
  const row = getDb()
    .prepare(
      `SELECT u.* FROM tokens t JOIN users u ON u.id = t.user_id WHERE t.token = ? AND t.expires_at > ?`
    )
    .get(token, nowIso) as StoredUserRow | undefined;
  return row ? mapUserRow(row) : null;
}

export async function storeGetUserById(userId: string): Promise<UserProfile | null> {
  if (usingSupabase()) {
    const sb = getSupabaseClient()!;
    const { data } = await sb.from('users').select('*').eq('id', userId).maybeSingle();
    return data ? mapUserRow(data as StoredUserRow) : null;
  }
  const row = getDb().prepare('SELECT * FROM users WHERE id = ?').get(userId) as StoredUserRow | undefined;
  return row ? mapUserRow(row) : null;
}

export async function storeGetUserRowByEmail(email: string): Promise<StoredUserRow | null> {
  const clean = email.trim().toLowerCase();
  if (usingSupabase()) {
    const sb = getSupabaseClient()!;
    const { data } = await sb.from('users').select('*').ilike('email', clean).maybeSingle();
    return (data as StoredUserRow) || null;
  }
  const row = getDb().prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)').get(clean) as
    | StoredUserRow
    | undefined;
  return row || null;
}

export async function storeInsertUser(u: {
  id: string;
  firebase_uid?: string | null;
  email: string;
  password_hash: string;
  name: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  diet: DietType;
  allergens: string[];
  budget: number;
  is_eval: boolean;
  created_at: string;
}): Promise<void> {
  if (usingSupabase()) {
    const sb = getSupabaseClient()!;
    const { error } = await sb.from('users').insert({
      id: u.id,
      firebase_uid: u.firebase_uid ?? null,
      email: u.email,
      password_hash: u.password_hash,
      name: u.name,
      city: u.city,
      address: u.address,
      lat: u.lat,
      lng: u.lng,
      diet: u.diet,
      allergens: u.allergens,
      budget: u.budget,
      is_eval: u.is_eval,
      created_at: u.created_at,
    });
    if (error) throw new Error(error.message);
    return;
  }
  getDb()
    .prepare(
      `INSERT INTO users (id, email, password_hash, name, city, address, lat, lng, diet, allergens, budget, is_eval, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      u.id,
      u.email,
      u.password_hash,
      u.name,
      u.city,
      u.address,
      u.lat,
      u.lng,
      u.diet,
      JSON.stringify(u.allergens),
      u.budget,
      u.is_eval ? 1 : 0,
      u.created_at
    );
}

export async function storeUpdateUserProfile(
  userId: string,
  updates: {
    name: string;
    city: string;
    address: string;
    lat: number;
    lng: number;
    diet: DietType;
    allergens: string[];
    budget: number;
  }
): Promise<UserProfile> {
  if (usingSupabase()) {
    const sb = getSupabaseClient()!;
    const { error } = await sb
      .from('users')
      .update({
        name: updates.name,
        city: updates.city,
        address: updates.address,
        lat: updates.lat,
        lng: updates.lng,
        diet: updates.diet,
        allergens: updates.allergens,
        budget: updates.budget,
      })
      .eq('id', userId);
    if (error) throw new Error(error.message);
    return (await storeGetUserById(userId))!;
  }
  getDb()
    .prepare(
      `UPDATE users SET name = ?, city = ?, address = ?, lat = ?, lng = ?, diet = ?, allergens = ?, budget = ? WHERE id = ?`
    )
    .run(
      updates.name,
      updates.city,
      updates.address,
      updates.lat,
      updates.lng,
      updates.diet,
      JSON.stringify(updates.allergens),
      updates.budget,
      userId
    );
  return (await storeGetUserById(userId))!;
}

// ============================================================================
// RESTAURANTS & DISHES
// ============================================================================

export async function storeListRestaurantsByCity(city: string): Promise<Restaurant[]> {
  if (usingSupabase()) {
    const sb = getSupabaseClient()!;
    const { data, error } = await sb.from('restaurants').select('*').ilike('city', city);
    if (error) throw new Error(error.message);
    return (data || []).map((r) => mapRestRow(r as Record<string, unknown>));
  }
  const rows = getDb()
    .prepare('SELECT * FROM restaurants WHERE LOWER(city) = LOWER(?)')
    .all(city) as Record<string, unknown>[];
  return rows.map(mapRestRow);
}

export async function storeListDishesByCity(city: string): Promise<Dish[]> {
  if (usingSupabase()) {
    const sb = getSupabaseClient()!;
    const rests = await storeListRestaurantsByCity(city);
    if (rests.length === 0) return [];
    const ids = rests.map((r) => r.id);
    const { data, error } = await sb.from('dishes').select('*').in('restaurant_id', ids);
    if (error) throw new Error(error.message);
    return (data || []).map((d) => mapDishRow(d as Record<string, unknown>));
  }
  const rows = getDb()
    .prepare(
      `SELECT d.* FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id WHERE LOWER(r.city) = LOWER(?)`
    )
    .all(city) as Record<string, unknown>[];
  return rows.map(mapDishRow);
}

export async function storeFindRestaurant(idOrName: string, userCity: string): Promise<Restaurant | null> {
  const clean = idOrName.trim();
  if (usingSupabase()) {
    const sb = getSupabaseClient()!;
    const { data: exact } = await sb.from('restaurants').select('*').ilike('id', clean).maybeSingle();
    if (exact) return mapRestRow(exact as Record<string, unknown>);
    const { data: inCity } = await sb
      .from('restaurants')
      .select('*')
      .ilike('city', userCity)
      .ilike('name', `%${clean}%`)
      .limit(1);
    if (inCity && inCity.length > 0) return mapRestRow(inCity[0] as Record<string, unknown>);
    const { data: global } = await sb
      .from('restaurants')
      .select('*')
      .ilike('name', `%${clean}%`)
      .limit(1);
    return global && global.length > 0 ? mapRestRow(global[0] as Record<string, unknown>) : null;
  }
  const db = getDb();
  let rRow = db.prepare('SELECT * FROM restaurants WHERE UPPER(id) = UPPER(?)').get(clean) as
    | Record<string, unknown>
    | undefined;
  if (!rRow) {
    rRow = db
      .prepare('SELECT * FROM restaurants WHERE LOWER(city) = LOWER(?) AND LOWER(name) LIKE ? LIMIT 1')
      .get(userCity, `%${clean.toLowerCase()}%`) as Record<string, unknown> | undefined;
  }
  if (!rRow) {
    rRow = db
      .prepare('SELECT * FROM restaurants WHERE LOWER(name) LIKE ? LIMIT 1')
      .get(`%${clean.toLowerCase()}%`) as Record<string, unknown> | undefined;
  }
  return rRow ? mapRestRow(rRow) : null;
}

export async function storeGetRestaurantById(restId: string): Promise<Restaurant | null> {
  if (usingSupabase()) {
    const sb = getSupabaseClient()!;
    const { data } = await sb.from('restaurants').select('*').eq('id', restId).maybeSingle();
    return data ? mapRestRow(data as Record<string, unknown>) : null;
  }
  const row = getDb().prepare('SELECT * FROM restaurants WHERE id = ?').get(restId) as
    | Record<string, unknown>
    | undefined;
  return row ? mapRestRow(row) : null;
}

export async function storeListDishesByRestaurant(restId: string): Promise<Dish[]> {
  if (usingSupabase()) {
    const sb = getSupabaseClient()!;
    const { data, error } = await sb
      .from('dishes')
      .select('*')
      .eq('restaurant_id', restId)
      .order('rating', { ascending: false })
      .order('price', { ascending: true });
    if (error) throw new Error(error.message);
    return (data || []).map((d) => mapDishRow(d as Record<string, unknown>));
  }
  const rows = getDb()
    .prepare('SELECT * FROM dishes WHERE restaurant_id = ? ORDER BY rating DESC, price ASC')
    .all(restId) as Record<string, unknown>[];
  return rows.map(mapDishRow);
}

export async function storeGetDishById(dishId: string): Promise<Dish | null> {
  const clean = dishId.trim();
  if (usingSupabase()) {
    const sb = getSupabaseClient()!;
    const { data } = await sb.from('dishes').select('*').ilike('id', clean).maybeSingle();
    return data ? mapDishRow(data as Record<string, unknown>) : null;
  }
  const row = getDb().prepare('SELECT * FROM dishes WHERE UPPER(id) = UPPER(?)').get(clean) as
    | Record<string, unknown>
    | undefined;
  return row ? mapDishRow(row) : null;
}

// ============================================================================
// CARTS
// ============================================================================

export async function storeGetCartRows(userId: string): Promise<{
  restaurant: Restaurant | null;
  items: Array<{
    id: number;
    dish: Dish;
    restaurant_name: string;
    quantity: number;
    notes?: string;
    added_by?: string;
  }>;
}> {
  if (usingSupabase()) {
    const sb = getSupabaseClient()!;
    const { data: itemRows, error } = await sb
      .from('cart_items')
      .select('id, dish_id, quantity, notes, added_by, dishes(*)')
      .eq('user_id', userId)
      .order('id', { ascending: true });
    if (error) throw new Error(error.message);
    if (!itemRows || itemRows.length === 0) return { restaurant: null, items: [] };
    const extractDish = (raw: unknown): Record<string, unknown> =>
      (Array.isArray(raw) ? raw[0] : raw) as Record<string, unknown>;
    const firstDish = mapDishRow(extractDish((itemRows[0] as unknown as { dishes: unknown }).dishes));
    const rest = await storeGetRestaurantById(firstDish.restaurant_id);
    if (!rest) return { restaurant: null, items: [] };
    return {
      restaurant: rest,
      items: itemRows.map((r) => {
        const rec = r as unknown as {
          id: number;
          quantity: number;
          notes: string | null;
          added_by: string | null;
          dishes: unknown;
        };
        return {
          id: Number(rec.id),
          dish: mapDishRow(extractDish(rec.dishes)),
          restaurant_name: rest.name,
          quantity: Number(rec.quantity),
          notes: rec.notes ?? undefined,
          added_by: rec.added_by ?? undefined,
        };
      }),
    };
  }

  const db = getDb();
  const itemRows = db
    .prepare(
      `SELECT ci.id, ci.dish_id, ci.quantity, ci.notes, ci.added_by,
              d.restaurant_id, d.name, d.veg_type, d.jain_friendly, d.spice_level,
              d.allergens, d.price, d.prep_minutes, d.rating,
              r.name as restaurant_name
       FROM cart_items ci
       JOIN dishes d ON d.id = ci.dish_id
       JOIN restaurants r ON r.id = d.restaurant_id
       WHERE ci.user_id = ?
       ORDER BY ci.id ASC`
    )
    .all(userId) as Record<string, unknown>[];

  if (itemRows.length === 0) return { restaurant: null, items: [] };
  const restId = String(itemRows[0].restaurant_id);
  const rest = await storeGetRestaurantById(restId);
  return {
    restaurant: rest,
    items: itemRows.map((r) => ({
      id: Number(r.id),
      dish: {
        id: String(r.dish_id),
        restaurant_id: String(r.restaurant_id),
        name: String(r.name),
        veg_type: r.veg_type as 'veg' | 'egg' | 'nonveg',
        jain_friendly: r.jain_friendly === 1,
        spice_level: Number(r.spice_level),
        allergens: JSON.parse(String(r.allergens || '[]')) as string[],
        price: Number(r.price),
        prep_minutes: Number(r.prep_minutes),
        rating: Number(r.rating),
      },
      restaurant_name: String(r.restaurant_name),
      quantity: Number(r.quantity),
      notes: (r.notes as string | null) ?? undefined,
      added_by: (r.added_by as string | null) ?? undefined,
    })),
  };
}

export async function storeUpsertCartItem(params: {
  userId: string;
  restaurantId: string;
  dishId: string;
  quantity: number;
  notes: string | null;
  addedBy?: string;
  replaceCart: boolean;
  onExceedMax?: () => never;
}): Promise<void> {
  const now = new Date().toISOString();
  if (usingSupabase()) {
    const sb = getSupabaseClient()!;
    if (params.replaceCart) {
      await sb.from('cart_items').delete().eq('user_id', params.userId);
      await sb.from('carts').delete().eq('user_id', params.userId);
    }
    const { error: cartErr } = await sb
      .from('carts')
      .upsert({ user_id: params.userId, restaurant_id: params.restaurantId, updated_at: now }, { onConflict: 'user_id' });
    if (cartErr) throw new Error(cartErr.message);

    const { data: existing } = await sb
      .from('cart_items')
      .select('id, quantity, notes')
      .eq('user_id', params.userId)
      .eq('dish_id', params.dishId)
      .maybeSingle();

    if (existing) {
      const newQty = Number(existing.quantity) + params.quantity;
      if (newQty > 50 && params.onExceedMax) params.onExceedMax();
      const { error } = await sb
        .from('cart_items')
        .update({ quantity: newQty, notes: params.notes ?? existing.notes })
        .eq('id', existing.id);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await sb.from('cart_items').insert({
        user_id: params.userId,
        dish_id: params.dishId,
        quantity: params.quantity,
        notes: params.notes,
        added_by: params.addedBy ?? null,
      });
      if (error) throw new Error(error.message);
    }
    return;
  }

  const db = getDb();
  db.exec('BEGIN');
  try {
    if (params.replaceCart) {
      db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(params.userId);
      db.prepare('DELETE FROM carts WHERE user_id = ?').run(params.userId);
    }
    db.prepare(`
      INSERT INTO carts (user_id, restaurant_id, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET restaurant_id = excluded.restaurant_id, updated_at = excluded.updated_at
    `).run(params.userId, params.restaurantId, now);

    const existingItem = db
      .prepare('SELECT id, quantity FROM cart_items WHERE user_id = ? AND dish_id = ?')
      .get(params.userId, params.dishId) as { id: number; quantity: number } | undefined;

    if (existingItem) {
      const newQty = existingItem.quantity + params.quantity;
      if (newQty > 50 && params.onExceedMax) params.onExceedMax();
      db.prepare('UPDATE cart_items SET quantity = ?, notes = COALESCE(?, notes) WHERE id = ?').run(
        newQty,
        params.notes,
        existingItem.id
      );
    } else {
      db.prepare(`
        INSERT INTO cart_items (user_id, dish_id, quantity, notes, added_by)
        VALUES (?, ?, ?, ?, ?)
      `).run(params.userId, params.dishId, params.quantity, params.notes, params.addedBy ?? null);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export async function storeSetCartItemQuantity(
  userId: string,
  dishId: string,
  quantity: number
): Promise<boolean> {
  if (usingSupabase()) {
    const sb = getSupabaseClient()!;
    const { data: existing } = await sb
      .from('cart_items')
      .select('id')
      .eq('user_id', userId)
      .ilike('dish_id', dishId.trim())
      .maybeSingle();
    if (!existing) return false;
    if (quantity === 0) {
      await sb.from('cart_items').delete().eq('id', existing.id);
      const { count } = await sb
        .from('cart_items')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId);
      if ((count ?? 0) === 0) {
        await sb.from('carts').delete().eq('user_id', userId);
      }
    } else {
      await sb.from('cart_items').update({ quantity }).eq('id', existing.id);
    }
    return true;
  }

  const db = getDb();
  const existing = db
    .prepare('SELECT id FROM cart_items WHERE user_id = ? AND UPPER(dish_id) = UPPER(?)')
    .get(userId, dishId.trim()) as { id: number } | undefined;
  if (!existing) return false;
  if (quantity === 0) {
    db.prepare('DELETE FROM cart_items WHERE id = ?').run(existing.id);
    const remaining = db.prepare('SELECT COUNT(*) as c FROM cart_items WHERE user_id = ?').get(userId) as {
      c: number;
    };
    if (remaining.c === 0) {
      db.prepare('DELETE FROM carts WHERE user_id = ?').run(userId);
    }
  } else {
    db.prepare('UPDATE cart_items SET quantity = ? WHERE id = ?').run(quantity, existing.id);
  }
  return true;
}

export async function storeClearCart(userId: string): Promise<void> {
  if (usingSupabase()) {
    const sb = getSupabaseClient()!;
    await sb.from('cart_items').delete().eq('user_id', userId);
    await sb.from('carts').delete().eq('user_id', userId);
    return;
  }
  const db = getDb();
  db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(userId);
  db.prepare('DELETE FROM carts WHERE user_id = ?').run(userId);
}

// ============================================================================
// CONFIRMATIONS & ORDERS
// ============================================================================

export async function storeInsertConfirmation(c: {
  confirmation_id: string;
  user_id: string;
  restaurant_id: string;
  cart_hash: string;
  subtotal: number;
  delivery_fee: number;
  total: number;
  delivery_address: string;
  requires_high_value_confirm: boolean;
  expires_at: string;
  created_at: string;
}): Promise<void> {
  if (usingSupabase()) {
    const sb = getSupabaseClient()!;
    const { error } = await sb.from('order_confirmations').insert({ ...c, used: false });
    if (error) throw new Error(error.message);
    return;
  }
  getDb()
    .prepare(
      `INSERT INTO order_confirmations (
        confirmation_id, user_id, restaurant_id, cart_hash,
        subtotal, delivery_fee, total, delivery_address,
        requires_high_value_confirm, expires_at, used, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
    )
    .run(
      c.confirmation_id,
      c.user_id,
      c.restaurant_id,
      c.cart_hash,
      c.subtotal,
      c.delivery_fee,
      c.total,
      c.delivery_address,
      c.requires_high_value_confirm ? 1 : 0,
      c.expires_at,
      c.created_at
    );
}

export async function storeGetConfirmation(confirmationId: string): Promise<{
  confirmation_id: string;
  user_id: string;
  restaurant_id: string;
  cart_hash: string;
  subtotal: number;
  delivery_fee: number;
  total: number;
  delivery_address: string;
  requires_high_value_confirm: boolean;
  expires_at: string;
  used: boolean;
} | null> {
  if (usingSupabase()) {
    const sb = getSupabaseClient()!;
    const { data } = await sb
      .from('order_confirmations')
      .select('*')
      .eq('confirmation_id', confirmationId)
      .maybeSingle();
    if (!data) return null;
    return {
      confirmation_id: data.confirmation_id,
      user_id: data.user_id,
      restaurant_id: data.restaurant_id,
      cart_hash: data.cart_hash,
      subtotal: Number(data.subtotal),
      delivery_fee: Number(data.delivery_fee),
      total: Number(data.total),
      delivery_address: data.delivery_address,
      requires_high_value_confirm: Boolean(data.requires_high_value_confirm),
      expires_at: data.expires_at,
      used: Boolean(data.used),
    };
  }
  const row = getDb()
    .prepare('SELECT * FROM order_confirmations WHERE confirmation_id = ?')
    .get(confirmationId) as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    confirmation_id: String(row.confirmation_id),
    user_id: String(row.user_id),
    restaurant_id: String(row.restaurant_id),
    cart_hash: String(row.cart_hash),
    subtotal: Number(row.subtotal),
    delivery_fee: Number(row.delivery_fee),
    total: Number(row.total),
    delivery_address: String(row.delivery_address),
    requires_high_value_confirm: row.requires_high_value_confirm === 1,
    expires_at: String(row.expires_at),
    used: row.used === 1,
  };
}

export async function storePlaceOrderAtomic(params: {
  confirmationId: string;
  order: OrderRecord;
}): Promise<void> {
  if (usingSupabase()) {
    const sb = getSupabaseClient()!;
    const { error: uErr } = await sb
      .from('order_confirmations')
      .update({ used: true })
      .eq('confirmation_id', params.confirmationId);
    if (uErr) throw new Error(uErr.message);

    const o = params.order;
    const { error: oErr } = await sb.from('orders').insert({
      id: o.id,
      user_id: o.user_id,
      restaurant_id: o.restaurant_id,
      restaurant_name: o.restaurant_name,
      items_json: o.items,
      subtotal: o.subtotal,
      delivery_fee: o.delivery_fee,
      total: o.total,
      delivery_address: o.delivery_address,
      eta_minutes: o.eta_minutes,
      status: o.status,
      status_history_json: o.status_history,
      confirmation_id: o.confirmation_id,
      created_at: o.created_at,
      updated_at: o.updated_at,
    });
    if (oErr) throw new Error(oErr.message);
    await storeClearCart(o.user_id);
    return;
  }

  const db = getDb();
  const o = params.order;
  db.exec('BEGIN');
  try {
    db.prepare('UPDATE order_confirmations SET used = 1 WHERE confirmation_id = ?').run(params.confirmationId);
    db.prepare(`
      INSERT INTO orders (
        id, user_id, restaurant_id, restaurant_name, items_json,
        subtotal, delivery_fee, total, delivery_address, eta_minutes,
        status, status_history_json, confirmation_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      o.id,
      o.user_id,
      o.restaurant_id,
      o.restaurant_name,
      JSON.stringify(o.items),
      o.subtotal,
      o.delivery_fee,
      o.total,
      o.delivery_address,
      o.eta_minutes,
      o.status,
      JSON.stringify(o.status_history),
      o.confirmation_id,
      o.created_at,
      o.updated_at
    );
    db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(o.user_id);
    db.prepare('DELETE FROM carts WHERE user_id = ?').run(o.user_id);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export async function storeGetOrderById(orderId: string, userId?: string): Promise<OrderRecord | null> {
  if (usingSupabase()) {
    const sb = getSupabaseClient()!;
    let q = sb.from('orders').select('*').ilike('id', orderId.trim());
    if (userId) q = q.eq('user_id', userId);
    const { data } = await q.maybeSingle();
    return data ? mapOrderRow(data as Record<string, unknown>) : null;
  }
  const db = getDb();
  const row = userId
    ? (db
        .prepare('SELECT * FROM orders WHERE UPPER(id) = UPPER(?) AND user_id = ?')
        .get(orderId.trim(), userId) as Record<string, unknown> | undefined)
    : (db.prepare('SELECT * FROM orders WHERE UPPER(id) = UPPER(?)').get(orderId.trim()) as
        | Record<string, unknown>
        | undefined);
  return row ? mapOrderRow(row) : null;
}

export async function storeListOrders(userId: string, limit = 10): Promise<OrderRecord[]> {
  if (usingSupabase()) {
    const sb = getSupabaseClient()!;
    const { data, error } = await sb
      .from('orders')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw new Error(error.message);
    return (data || []).map((r) => mapOrderRow(r as Record<string, unknown>));
  }
  const rows = getDb()
    .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT ?')
    .all(userId, limit) as Record<string, unknown>[];
  return rows.map(mapOrderRow);
}

export async function storeListPendingOrderIds(): Promise<string[]> {
  if (usingSupabase()) {
    const sb = getSupabaseClient()!;
    const { data } = await sb.from('orders').select('id').not('status', 'in', '("DELIVERED","CANCELLED")');
    return (data || []).map((r) => String(r.id));
  }
  const rows = getDb()
    .prepare("SELECT id FROM orders WHERE status NOT IN ('DELIVERED', 'CANCELLED')")
    .all() as { id: string }[];
  return rows.map((r) => r.id);
}

export async function storeUpdateOrderStatus(
  orderId: string,
  status: OrderStatus,
  history: OrderStatusEvent[],
  updatedAt: string,
  userId?: string
): Promise<void> {
  if (usingSupabase()) {
    const sb = getSupabaseClient()!;
    let q = sb
      .from('orders')
      .update({ status, status_history_json: history, updated_at: updatedAt })
      .eq('id', orderId);
    if (userId) q = q.eq('user_id', userId);
    const { error } = await q;
    if (error) throw new Error(error.message);
    return;
  }
  const db = getDb();
  if (userId) {
    db.prepare('UPDATE orders SET status = ?, status_history_json = ?, updated_at = ? WHERE id = ? AND user_id = ?').run(
      status,
      JSON.stringify(history),
      updatedAt,
      orderId,
      userId
    );
  } else {
    db.prepare('UPDATE orders SET status = ?, status_history_json = ?, updated_at = ? WHERE id = ?').run(
      status,
      JSON.stringify(history),
      updatedAt,
      orderId
    );
  }
}

// ============================================================================
// GROUP ORDERS & CHAT MESSAGES
// ============================================================================

export async function storeInsertGroupOrder(g: {
  id: string;
  host_user_id: string;
  host_name: string;
  city: string;
  restaurant_id: string | null;
  title: string;
  created_at: string;
}): Promise<void> {
  if (usingSupabase()) {
    const sb = getSupabaseClient()!;
    const { error } = await sb.from('group_orders').insert({ ...g, status: 'OPEN', items_json: [] });
    if (error) throw new Error(error.message);
    return;
  }
  getDb()
    .prepare(
      `INSERT INTO group_orders (id, host_user_id, host_name, city, restaurant_id, title, status, items_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'OPEN', '[]', ?)`
    )
    .run(g.id, g.host_user_id, g.host_name, g.city, g.restaurant_id, g.title, g.created_at);
}

export async function storeGetGroupOrder(groupId: string): Promise<{
  id: string;
  host_user_id: string;
  host_name: string;
  city: string;
  restaurant_id: string | null;
  title: string;
  status: 'OPEN' | 'ORDERED';
  items: Array<{ member_name: string; dish_id: string; dish_name: string; price: number; quantity: number }>;
  created_at: string;
} | null> {
  if (usingSupabase()) {
    const sb = getSupabaseClient()!;
    const { data } = await sb.from('group_orders').select('*').eq('id', groupId).maybeSingle();
    if (!data) return null;
    return {
      id: data.id,
      host_user_id: data.host_user_id,
      host_name: data.host_name,
      city: data.city,
      restaurant_id: data.restaurant_id,
      title: data.title,
      status: data.status,
      items: Array.isArray(data.items_json) ? data.items_json : JSON.parse(data.items_json || '[]'),
      created_at: data.created_at,
    };
  }
  const row = getDb().prepare('SELECT * FROM group_orders WHERE id = ?').get(groupId) as
    | Record<string, unknown>
    | undefined;
  if (!row) return null;
  return {
    id: String(row.id),
    host_user_id: String(row.host_user_id),
    host_name: String(row.host_name),
    city: String(row.city),
    restaurant_id: (row.restaurant_id as string | null) ?? null,
    title: String(row.title),
    status: row.status as 'OPEN' | 'ORDERED',
    items: JSON.parse(String(row.items_json || '[]')),
    created_at: String(row.created_at),
  };
}

export async function storeUpdateGroupOrderItems(
  groupId: string,
  restaurantId: string,
  items: unknown[]
): Promise<void> {
  if (usingSupabase()) {
    const sb = getSupabaseClient()!;
    const { error } = await sb
      .from('group_orders')
      .update({ restaurant_id: restaurantId, items_json: items })
      .eq('id', groupId);
    if (error) throw new Error(error.message);
    return;
  }
  getDb()
    .prepare('UPDATE group_orders SET restaurant_id = ?, items_json = ? WHERE id = ?')
    .run(restaurantId, JSON.stringify(items), groupId);
}

export async function storeMarkGroupOrdered(groupId: string): Promise<void> {
  if (usingSupabase()) {
    const sb = getSupabaseClient()!;
    await sb.from('group_orders').update({ status: 'ORDERED' }).eq('id', groupId);
    return;
  }
  getDb().prepare("UPDATE group_orders SET status = 'ORDERED' WHERE id = ?").run(groupId);
}

export async function storeSaveChatTurn(
  userId: string,
  sessionId: string,
  userMessage: string,
  assistantReply: string,
  traces: ToolTraceItem[],
  metadata: Record<string, unknown>
): Promise<void> {
  const now = new Date().toISOString();
  if (usingSupabase()) {
    const sb = getSupabaseClient()!;
    await sb.from('chat_messages').insert([
      { user_id: userId, session_id: sessionId, role: 'user', content: userMessage, created_at: now },
      {
        user_id: userId,
        session_id: sessionId,
        role: 'assistant',
        content: assistantReply,
        tool_calls_json: traces,
        metadata_json: metadata,
        created_at: now,
      },
    ]);
    return;
  }
  const db = getDb();
  db.prepare(`
    INSERT INTO chat_messages (user_id, session_id, role, content, tool_calls_json, metadata_json, created_at)
    VALUES (?, ?, 'user', ?, NULL, NULL, ?)
  `).run(userId, sessionId, userMessage, now);
  db.prepare(`
    INSERT INTO chat_messages (user_id, session_id, role, content, tool_calls_json, metadata_json, created_at)
    VALUES (?, ?, 'assistant', ?, ?, ?, ?)
  `).run(userId, sessionId, assistantReply, JSON.stringify(traces), JSON.stringify(metadata), now);
}

export async function storeGetChatHistory(userId: string, sessionId = 'default', limit = 40) {
  if (usingSupabase()) {
    const sb = getSupabaseClient()!;
    const { data } = await sb
      .from('chat_messages')
      .select('id, role, content, tool_calls_json, metadata_json, created_at')
      .eq('user_id', userId)
      .eq('session_id', sessionId)
      .order('id', { ascending: false })
      .limit(limit);
    return (data || []).reverse().map((r) => ({
      id: r.id,
      role: r.role,
      content: r.content,
      tool_calls: r.tool_calls_json ?? [],
      metadata: r.metadata_json ?? null,
      created_at: r.created_at,
    }));
  }
  return getDb()
    .prepare(
      `SELECT id, role, content, tool_calls_json, metadata_json, created_at
       FROM chat_messages WHERE user_id = ? AND session_id = ? ORDER BY id DESC LIMIT ?`
    )
    .all(userId, sessionId, limit)
    .reverse()
    .map((r: Record<string, unknown>) => ({
      id: r.id,
      role: r.role,
      content: r.content,
      tool_calls: r.tool_calls_json ? JSON.parse(String(r.tool_calls_json)) : [],
      metadata: r.metadata_json ? JSON.parse(String(r.metadata_json)) : null,
      created_at: r.created_at,
    }));
}
