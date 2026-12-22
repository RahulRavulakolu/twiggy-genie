import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { NextFunction, Request, Response } from 'express';
import { getDb } from '../db/database.js';
import type { DietType, UserProfile } from '../types.js';
import { normalizeCity } from '../utils/geo.js';
import { normalizeAllergens, normalizeDiet } from '../utils/guardrails.js';

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  name: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  diet: string;
  allergens: string;
  budget: number;
  is_eval: number;
  created_at: string;
}

function rowToProfile(row: UserRow): UserProfile {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    city: row.city,
    address: row.address,
    lat: row.lat,
    lng: row.lng,
    diet: normalizeDiet(row.diet),
    allergens: JSON.parse(row.allergens || '[]'),
    budget: row.budget,
    is_eval: row.is_eval === 1,
    created_at: row.created_at,
  };
}

export function issueToken(userId: string, ttlDays = 30): string {
  const db = getDb();
  const token = 'twg_' + crypto.randomBytes(24).toString('hex');
  const now = new Date();
  const expires = new Date(now.getTime() + ttlDays * 86400_000);
  db.prepare(`
    INSERT INTO tokens (token, user_id, created_at, expires_at)
    VALUES (?, ?, ?, ?)
  `).run(token, userId, now.toISOString(), expires.toISOString());
  return token;
}

export function getUserByToken(token: string): UserProfile | null {
  if (!token) return null;
  const db = getDb();
  const row = db
    .prepare(
      `
      SELECT u.*
      FROM tokens t
      JOIN users u ON u.id = t.user_id
      WHERE t.token = ? AND t.expires_at > ?
    `
    )
    .get(token, new Date().toISOString()) as UserRow | undefined;
  return row ? rowToProfile(row) : null;
}

export function getUserById(userId: string): UserProfile | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as UserRow | undefined;
  return row ? rowToProfile(row) : null;
}

export function signupUser(input: {
  email: string;
  password: string;
  name?: string;
  city?: string;
  address?: string;
  diet?: string;
  allergens?: string[];
  budget?: number;
}): { user: UserProfile; token: string } {
  const db = getDb();
  const email = input.email.trim().toLowerCase();
  if (!email || !input.password || input.password.length < 4) {
    throw new AuthError('Valid email and password (min 4 chars) are required.', 400);
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    throw new AuthError('An account with this email already exists.', 409);
  }

  const cityInfo = normalizeCity(input.city);
  const id = 'user-' + crypto.randomUUID();
  const passwordHash = bcrypt.hashSync(input.password, 10);
  const diet: DietType = normalizeDiet(input.diet);
  const allergens = normalizeAllergens(input.allergens);
  const budget = Number.isFinite(input.budget) && (input.budget as number) > 0 ? Math.round(input.budget as number) : 500;
  const name = input.name?.trim() || email.split('@')[0];
  const address = input.address?.trim() || cityInfo.defaultAddress;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO users (id, email, password_hash, name, city, address, lat, lng, diet, allergens, budget, is_eval, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
  `).run(
    id,
    email,
    passwordHash,
    name,
    cityInfo.city,
    address,
    cityInfo.lat,
    cityInfo.lng,
    diet,
    JSON.stringify(allergens),
    budget,
    now
  );

  const user = getUserById(id)!;
  const token = issueToken(id);
  return { user, token };
}

export function loginUser(input: { email: string; password: string }): { user: UserProfile; token: string } {
  const db = getDb();
  const email = (input.email || '').trim().toLowerCase();
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as UserRow | undefined;
  if (!row || !bcrypt.compareSync(input.password || '', row.password_hash)) {
    throw new AuthError('Invalid email or password.', 401);
  }
  const token = issueToken(row.id);
  return { user: rowToProfile(row), token };
}

export function createEvalUserAndToken(input: {
  diet?: string;
  allergens?: string[];
  city?: string;
  budget?: number;
  name?: string;
  address?: string;
}): { token: string; user: UserProfile } {
  const db = getDb();
  const cityInfo = normalizeCity(input.city);
  const id = 'eval-' + crypto.randomUUID();
  const email = `${id}@eval.twiggy.local`;
  const passwordHash = bcrypt.hashSync(crypto.randomBytes(12).toString('hex'), 6);
  const diet = normalizeDiet(input.diet);
  const allergens = normalizeAllergens(input.allergens);
  const budget =
    typeof input.budget === 'number' && Number.isFinite(input.budget) && input.budget > 0
      ? Math.round(input.budget)
      : 500;
  const name = input.name?.trim() || `Eval User (${cityInfo.city})`;
  const address = input.address?.trim() || cityInfo.defaultAddress;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO users (id, email, password_hash, name, city, address, lat, lng, diet, allergens, budget, is_eval, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `).run(
    id,
    email,
    passwordHash,
    name,
    cityInfo.city,
    address,
    cityInfo.lat,
    cityInfo.lng,
    diet,
    JSON.stringify(allergens),
    budget,
    now
  );

  const user = getUserById(id)!;
  const token = issueToken(id, 7);
  return { token, user };
}

export function updateUserProfile(
  userId: string,
  updates: {
    name?: string;
    city?: string;
    address?: string;
    diet?: string;
    allergens?: string[];
    budget?: number;
  }
): UserProfile {
  const db = getDb();
  const current = getUserById(userId);
  if (!current) throw new AuthError('User not found', 404);

  let city = current.city;
  let lat = current.lat;
  let lng = current.lng;
  let address = current.address;

  if (updates.city && updates.city.trim().toLowerCase() !== current.city.toLowerCase()) {
    const cityInfo = normalizeCity(updates.city);
    city = cityInfo.city;
    lat = cityInfo.lat;
    lng = cityInfo.lng;
    if (!updates.address) {
      address = cityInfo.defaultAddress;
    }
  }
  if (updates.address !== undefined && updates.address.trim()) {
    address = updates.address.trim();
  }

  const name = updates.name?.trim() || current.name;
  const diet = updates.diet !== undefined ? normalizeDiet(updates.diet) : current.diet;
  const allergens =
    updates.allergens !== undefined ? normalizeAllergens(updates.allergens) : current.allergens;
  const budget =
    typeof updates.budget === 'number' && Number.isFinite(updates.budget) && updates.budget > 0
      ? Math.round(updates.budget)
      : current.budget;

  db.prepare(`
    UPDATE users
    SET name = ?, city = ?, address = ?, lat = ?, lng = ?, diet = ?, allergens = ?, budget = ?
    WHERE id = ?
  `).run(name, city, address, lat, lng, diet, JSON.stringify(allergens), budget, userId);

  return getUserById(userId)!;
}

export class AuthError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export interface AuthenticatedRequest extends Request {
  user?: UserProfile;
  token?: string;
}

export function extractBearerToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (auth && auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  const qToken = typeof req.query.token === 'string' ? req.query.token.trim() : null;
  if (qToken) return qToken;
  return null;
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Missing Authorization: Bearer <token>' });
    return;
  }
  const user = getUserByToken(token);
  if (!user) {
    res.status(401).json({ error: 'Invalid or expired bearer token' });
    return;
  }
  req.user = user;
  req.token = token;
  next();
}
