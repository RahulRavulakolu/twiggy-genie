import 'dotenv/config';
import { createApp } from './app.js';
import { getDb } from './db/database.js';
import { seedDatabase } from './db/seed.js';
import { resumePendingSimulations } from './services/orderSimulator.js';

const PORT = Number(process.env.PORT || 3000);

const db = getDb();
const seeded = seedDatabase(db);
console.log(`[Twiggy] Database ready (${seeded.restaurantsCount} restaurants, ${seeded.dishesCount} dishes)`);

resumePendingSimulations();

const app = createApp({ includeStatic: true });
app.listen(PORT, () => {
  console.log(`[Twiggy] Server running on http://localhost:${PORT}`);
  console.log(`[Twiggy] MCP Streamable HTTP endpoint: http://localhost:${PORT}/mcp`);
});
