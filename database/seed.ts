import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { getDb } from './database.js';
import { normalizeCity } from '../backend/utils/geo.js';

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export function seedDatabase(db: DatabaseSync = getDb(), force = false): {
  restaurantsCount: number;
  dishesCount: number;
} {
  const existingR = (db.prepare('SELECT COUNT(*) as c FROM restaurants').get() as { c: number }).c;
  const existingD = (db.prepare('SELECT COUNT(*) as c FROM dishes').get() as { c: number }).c;

  if (existingR > 0 && existingD > 0 && !force) {
    ensureDemoUser(db);
    return { restaurantsCount: existingR, dishesCount: existingD };
  }

  const datasetDir = path.resolve(process.cwd(), 'twiggy_genie_v1');
  const restaurantsPath = path.join(datasetDir, 'restaurants.json');
  const dishesPath = path.join(datasetDir, 'dishes.json');

  const restaurants: RawRestaurant[] = JSON.parse(fs.readFileSync(restaurantsPath, 'utf-8'));
  const dishes: RawDish[] = JSON.parse(fs.readFileSync(dishesPath, 'utf-8'));

  db.exec('BEGIN');
  try {
    // Upsert in place on reseed so existing orders referencing restaurants/dishes remain valid
    const insertRest = db.prepare(`
      INSERT INTO restaurants
      (id, name, city, cuisine, description, lat, lng, rating, open_hours, is_open, price_band)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        city = excluded.city,
        cuisine = excluded.cuisine,
        description = excluded.description,
        lat = excluded.lat,
        lng = excluded.lng,
        rating = excluded.rating,
        open_hours = excluded.open_hours,
        is_open = excluded.is_open,
        price_band = excluded.price_band
    `);

    for (const r of restaurants) {
      insertRest.run(
        r.id,
        r.name,
        r.city,
        r.cuisine,
        r.description,
        r.lat,
        r.lng,
        r.rating,
        r.open_hours,
        r.is_open ? 1 : 0,
        r.price_band
      );
    }

    const insertDish = db.prepare(`
      INSERT INTO dishes
      (id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens, price, prep_minutes, rating)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        restaurant_id = excluded.restaurant_id,
        name = excluded.name,
        veg_type = excluded.veg_type,
        jain_friendly = excluded.jain_friendly,
        spice_level = excluded.spice_level,
        allergens = excluded.allergens,
        price = excluded.price,
        prep_minutes = excluded.prep_minutes,
        rating = excluded.rating
    `);

    for (const d of dishes) {
      insertDish.run(
        d.id,
        d.restaurant_id,
        d.name,
        d.veg_type,
        d.jain_friendly ? 1 : 0,
        d.spice_level,
        JSON.stringify(d.allergens ?? []),
        d.price,
        d.prep_minutes,
        d.rating
      );
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  ensureDemoUser(db);

  return {
    restaurantsCount: restaurants.length,
    dishesCount: dishes.length,
  };
}

export function ensureDemoUser(db: DatabaseSync): void {
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get('demo@twiggy.in') as
    | { id: string }
    | undefined;
  if (existing) return;

  const cityInfo = normalizeCity('Bengaluru');
  const userId = 'user-demo-aarav';
  const hash = bcrypt.hashSync('twiggy123', 10);
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO users (id, email, password_hash, name, city, address, lat, lng, diet, allergens, budget, is_eval, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
  `).run(
    userId,
    'demo@twiggy.in',
    hash,
    'Aarav Sharma',
    cityInfo.city,
    cityInfo.defaultAddress,
    cityInfo.lat,
    cityInfo.lng,
    'veg',
    JSON.stringify(['peanut']),
    500,
    now
  );

  // Seed a past order for G2 preference memory ("your usual?")
  const sampleItems = [
    {
      id: 1,
      dish_id: 'D0001',
      name: 'Mysore Masala Dosa',
      restaurant_id: 'R001',
      restaurant_name: 'Chaat Hub 1',
      veg_type: 'veg',
      jain_friendly: false,
      spice_level: 4,
      allergens: [],
      unit_price: 343,
      quantity: 1,
      line_total: 343,
      prep_minutes: 10,
    },
  ];
  const pastTime = new Date(Date.now() - 86400_000 * 2).toISOString();
  db.prepare(`
    INSERT INTO orders (
      id, user_id, restaurant_id, restaurant_name, items_json,
      subtotal, delivery_fee, total, delivery_address, eta_minutes,
      status, status_history_json, confirmation_id, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'ORD-DEMO-001',
    userId,
    'R001',
    'Chaat Hub 1',
    JSON.stringify(sampleItems),
    343,
    0,
    343,
    cityInfo.defaultAddress,
    27,
    'DELIVERED',
    JSON.stringify([
      { status: 'PLACED', timestamp: pastTime, note: 'Order placed' },
      { status: 'DELIVERED', timestamp: pastTime, note: 'Delivered safely' },
    ]),
    'CONF-DEMO-' + crypto.randomBytes(4).toString('hex'),
    pastTime,
    pastTime
  );
}

// Run if invoked directly
if (
  process.argv[1] &&
  (import.meta.url === `file://${process.argv[1].replace(/\\/g, '/')}` || process.argv[1].endsWith('seed.ts'))
) {
  const result = seedDatabase(getDb(), true);
  console.log(`Seeded ${result.restaurantsCount} restaurants and ${result.dishesCount} dishes.`);
}
