import 'dotenv/config';
import { createApp } from './app.js';
import { getDb } from '../database/database.js';
import { seedDatabase } from '../database/seed.js';
import { usingSupabase } from '../database/store.js';
import { resumePendingSimulations } from './services/orderSimulator.js';

const PORT = Number(process.env.PORT || 3000);

if (usingSupabase()) {
  console.log('[Twiggy] Connected to Supabase Postgres backend');
} else {
  const db = getDb();
  const seeded = seedDatabase(db);
  console.log(`[Twiggy] SQLite ready (${seeded.restaurantsCount} restaurants, ${seeded.dishesCount} dishes)`);
}

void resumePendingSimulations();

const app = createApp({ includeStatic: true });
app.listen(PORT, () => {
  console.log(`[Twiggy] Server running on http://localhost:${PORT}`);
  console.log(`[Twiggy] MCP Streamable HTTP endpoint: http://localhost:${PORT}/mcp`);
});
