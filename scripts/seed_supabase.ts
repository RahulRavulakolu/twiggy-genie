import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { createClient } from '@supabase/supabase-js';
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

async function seedSupabase() {
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env before running seed:supabase');
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const datasetDir = path.resolve(process.cwd(), 'twiggy_genie_v1');
  const restaurants: RawRestaurant[] = JSON.parse(
    fs.readFileSync(path.join(datasetDir, 'restaurants.json'), 'utf-8')
  );
  const dishes: RawDish[] = JSON.parse(
    fs.readFileSync(path.join(datasetDir, 'dishes.json'), 'utf-8')
  );

  // Upsert 120 restaurants
  const { error: restErr } = await supabase.from('restaurants').upsert(restaurants, { onConflict: 'id' });
  if (restErr) throw restErr;
  console.log(`[seed:supabase] Upserted ${restaurants.length} restaurants`);

  // Upsert 3,000 dishes in chunks of 500
  for (let i = 0; i < dishes.length; i += 500) {
    const chunk = dishes.slice(i, i + 500).map((d) => ({
      id: d.id,
      restaurant_id: d.restaurant_id,
      name: d.name,
      veg_type: d.veg_type,
      jain_friendly: Boolean(d.jain_friendly),
      spice_level: d.spice_level,
      allergens: d.allergens ?? [],
      price: d.price,
      prep_minutes: d.prep_minutes,
      rating: d.rating,
    }));
    const { error: dishErr } = await supabase.from('dishes').upsert(chunk, { onConflict: 'id' });
    if (dishErr) throw dishErr;
  }
  console.log(`[seed:supabase] Upserted ${dishes.length} dishes`);

  // Ensure demo user exists
  const cityInfo = normalizeCity('Bengaluru');
  const demoUser = {
    id: 'user-demo-aarav',
    email: 'demo@twiggy.in',
    password_hash: bcrypt.hashSync('twiggy123', 10),
    name: 'Aarav Sharma',
    city: cityInfo.city,
    address: cityInfo.defaultAddress,
    lat: cityInfo.lat,
    lng: cityInfo.lng,
    diet: 'veg',
    allergens: ['peanut'],
    budget: 500,
    is_eval: false,
  };
  const { error: userErr } = await supabase.from('users').upsert(demoUser, { onConflict: 'id' });
  if (userErr) throw userErr;
  console.log('[seed:supabase] Demo user ready (demo@twiggy.in / twiggy123)');
}

void seedSupabase().catch((err) => {
  console.error('[seed:supabase] Failed:', err);
  process.exit(1);
});
