import { createRemoteJWKSet, jwtVerify } from 'jose';

const FIREBASE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')
);

function resolveFirebaseProjectId(): string | undefined {
  const raw = process.env.FIREBASE_PROJECT_ID;
  if (raw && !/^[a-f0-9]{40}$/i.test(raw)) return raw;
  return process.env.VITE_FIREBASE_PROJECT_ID || raw;
}

export function isFirebaseAdminConfigured(): boolean {
  return Boolean(resolveFirebaseProjectId());
}

export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  name?: string;
}

export async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseUser | null> {
  const projectId = resolveFirebaseProjectId();
  if (!projectId || !idToken) return null;

  try {
    const { payload } = await jwtVerify(idToken, FIREBASE_JWKS, {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
    });
    const uid = typeof payload.sub === 'string' ? payload.sub : '';
    const email = typeof payload.email === 'string' ? payload.email.toLowerCase() : '';
    if (!uid || !email) return null;
    return {
      uid,
      email,
      name: typeof payload.name === 'string' ? payload.name : undefined,
    };
  } catch {
    return null;
  }
}
