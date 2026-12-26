import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { NextFunction, Request, Response } from 'express';
import { verifyFirebaseIdToken } from '../auth/firebase.js';
import {
  mapUserRow,
  storeGetUserById,
  storeGetUserByToken,
  storeGetUserRowByEmail,
  storeInsertToken,
  storeInsertUser,
  storeUpdateUserProfile,
} from '../../database/store.js';
import type { DietType, UserProfile } from '../types.js';
import { normalizeCity } from '../utils/geo.js';
import { normalizeAllergens, normalizeDiet } from '../utils/guardrails.js';

export async function issueToken(userId: string, ttlDays = 30): Promise<string> {
  const token = 'twg_' + crypto.randomBytes(24).toString('hex');
  const now = new Date();
  const expires = new Date(now.getTime() + ttlDays * 86400_000);
  await storeInsertToken(token, userId, now.toISOString(), expires.toISOString());
  return token;
}

export async function getUserByToken(token: string): Promise<UserProfile | null> {
  return storeGetUserByToken(token);
}

export async function getUserById(userId: string): Promise<UserProfile | null> {
  return storeGetUserById(userId);
}

export async function signupUser(input: {
  email: string;
  password: string;
  name?: string;
  city?: string;
  address?: string;
  diet?: string;
  allergens?: string[];
  budget?: number;
}): Promise<{ user: UserProfile; token: string }> {
  const email = (input.email || '').trim().toLowerCase();
  if (!email || !input.password || input.password.length < 4) {
    throw new AuthError('Valid email and password (min 4 chars) are required.', 400);
  }

  const existing = await storeGetUserRowByEmail(email);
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

  await storeInsertUser({
    id,
    email,
    password_hash: passwordHash,
    name,
    city: cityInfo.city,
    address,
    lat: cityInfo.lat,
    lng: cityInfo.lng,
    diet,
    allergens,
    budget,
    is_eval: false,
    created_at: now,
  });

  const user = (await getUserById(id))!;
  const token = await issueToken(id);
  return { user, token };
}

export async function loginUser(input: { email: string; password: string }): Promise<{ user: UserProfile; token: string }> {
  const email = (input.email || '').trim().toLowerCase();
  const row = await storeGetUserRowByEmail(email);
  if (!row || !row.password_hash || !bcrypt.compareSync(input.password || '', row.password_hash)) {
    throw new AuthError('Invalid email or password.', 401);
  }
  const token = await issueToken(row.id);
  return { user: mapUserRow(row), token };
}

export async function createEvalUserAndToken(input: {
  diet?: string;
  allergens?: string[];
  city?: string;
  budget?: number;
  name?: string;
  address?: string;
}): Promise<{ token: string; user: UserProfile }> {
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

  await storeInsertUser({
    id,
    email,
    password_hash: passwordHash,
    name,
    city: cityInfo.city,
    address,
    lat: cityInfo.lat,
    lng: cityInfo.lng,
    diet,
    allergens,
    budget,
    is_eval: true,
    created_at: now,
  });

  const user = (await getUserById(id))!;
  const token = await issueToken(id, 7);
  return { token, user };
}

export async function updateUserProfile(
  userId: string,
  updates: {
    name?: string;
    city?: string;
    address?: string;
    diet?: string;
    allergens?: string[];
    budget?: number;
  }
): Promise<UserProfile> {
  const current = await getUserById(userId);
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

  return storeUpdateUserProfile(userId, { name, city, address, lat, lng, diet, allergens, budget });
}

export async function getOrCreateFirebaseUser(input: {
  uid: string;
  email: string;
  name?: string;
  city?: string;
  address?: string;
  diet?: string;
  allergens?: string[];
  budget?: number;
}): Promise<{ user: UserProfile; token: string }> {
  const email = input.email.trim().toLowerCase();
  const existing = await storeGetUserRowByEmail(email);
  if (existing) {
    return { user: mapUserRow(existing), token: await issueToken(existing.id) };
  }
  const cityInfo = normalizeCity(input.city);
  const id = 'fb-' + input.uid;
  const now = new Date().toISOString();
  await storeInsertUser({
    id,
    firebase_uid: input.uid,
    email,
    password_hash: '',
    name: input.name?.trim() || email.split('@')[0],
    city: cityInfo.city,
    address: input.address?.trim() || cityInfo.defaultAddress,
    lat: cityInfo.lat,
    lng: cityInfo.lng,
    diet: normalizeDiet(input.diet),
    allergens: normalizeAllergens(input.allergens),
    budget: typeof input.budget === 'number' && input.budget > 0 ? Math.round(input.budget) : 500,
    is_eval: false,
    created_at: now,
  });
  const user = (await getUserById(id))!;
  return { user, token: await issueToken(id) };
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

export async function resolveUserFromBearerToken(token: string): Promise<UserProfile | null> {
  if (!token) return null;
  if (token.startsWith('twg_')) {
    return getUserByToken(token);
  }
  const fb = await verifyFirebaseIdToken(token);
  if (!fb) return getUserByToken(token);
  const { user } = await getOrCreateFirebaseUser({ uid: fb.uid, email: fb.email, name: fb.name });
  return user;
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Missing Authorization: Bearer <token>' });
    return;
  }
  void resolveUserFromBearerToken(token)
    .then((user) => {
      if (!user) {
        res.status(401).json({ error: 'Invalid or expired bearer token' });
        return;
      }
      req.user = user;
      req.token = token;
      next();
    })
    .catch(() => {
      res.status(401).json({ error: 'Authentication verification failed' });
    });
}
