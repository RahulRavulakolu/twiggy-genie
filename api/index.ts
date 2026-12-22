import 'dotenv/config';
import { createApp } from '../server/app.js';
import { getDb } from '../server/db/database.js';
import { seedDatabase } from '../server/db/seed.js';
import { usingSupabase } from '../server/db/store.js';

// Serverless entrypoint for Vercel
let appPromise: Promise<ReturnType<typeof createApp>> | null = null;

async function getApp() {
  if (!appPromise) {
    appPromise = Promise.resolve().then(() => {
      if (!usingSupabase()) {
        if (!process.env.DB_PATH && process.env.VERCEL) {
          process.env.DB_PATH = '/tmp/twiggy.db';
        }
        const db = getDb();
        seedDatabase(db);
      }
      return createApp({ includeStatic: false });
    });
  }
  return appPromise;
}

export default async function handler(req: unknown, res: unknown) {
  const app = await getApp();
  (app as (req: unknown, res: unknown) => void)(req, res);
}
