import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

let initialized = false;

function resolveFirebaseProjectId(): string | undefined {
  const raw = process.env.FIREBASE_PROJECT_ID;
  if (raw && !/^[a-f0-9]{40}$/i.test(raw)) return raw;
  return process.env.VITE_FIREBASE_PROJECT_ID || raw;
}

export function isFirebaseAdminConfigured(): boolean {
  return Boolean(resolveFirebaseProjectId());
}

function ensureFirebaseAdmin(): boolean {
  if (initialized) return true;
  const projectId = resolveFirebaseProjectId();
  if (!projectId) return false;

  if (getApps().length > 0) {
    initialized = true;
    return true;
  }

  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');

  if (clientEmail && privateKey) {
    initializeApp({
      credential: cert({ projectId, clientEmail, privateKey }),
      projectId,
    });
  } else {
    initializeApp({ projectId });
  }
  initialized = true;
  return true;
}

export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  name?: string;
}

export async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseUser | null> {
  if (!ensureFirebaseAdmin()) return null;
  try {
    const decoded = await getAuth().verifyIdToken(idToken);
    if (!decoded.email) return null;
    return {
      uid: decoded.uid,
      email: decoded.email.toLowerCase(),
      name: typeof decoded.name === 'string' ? decoded.name : undefined,
    };
  } catch {
    return null;
  }
}
