import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  getAuth,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type Auth,
} from 'firebase/auth';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
};

export function isFirebaseConfigured(): boolean {
  return Boolean(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId);
}

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;

function getFirebaseAuth(): Auth {
  if (!appInstance) {
    appInstance = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
  }
  if (!authInstance) {
    authInstance = getAuth(appInstance);
  }
  return authInstance;
}

export async function firebaseSignIn(email: string, password: string): Promise<string> {
  const cred = await signInWithEmailAndPassword(getFirebaseAuth(), email, password);
  return cred.user.getIdToken();
}

export async function firebaseSignUp(email: string, password: string): Promise<string> {
  const cred = await createUserWithEmailAndPassword(getFirebaseAuth(), email, password);
  return cred.user.getIdToken();
}

export async function firebaseSignInWithGoogle(): Promise<{ idToken: string; name?: string; email?: string }> {
  const cred = await signInWithPopup(getFirebaseAuth(), new GoogleAuthProvider());
  const idToken = await cred.user.getIdToken();
  return {
    idToken,
    name: cred.user.displayName ?? undefined,
    email: cred.user.email ?? undefined,
  };
}

export async function firebaseLogout(): Promise<void> {
  if (authInstance) {
    await signOut(authInstance);
  }
}
