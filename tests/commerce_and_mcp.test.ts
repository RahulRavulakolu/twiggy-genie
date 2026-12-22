import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createApp } from '../server/app.js';
import { resetDbForTests } from '../server/db/database.js';
import { seedDatabase } from '../server/db/seed.js';
import { setSimulatorDelayOverride, stopAllSimulations } from '../server/services/orderSimulator.js';

let server: http.Server;
let baseUrl: string;

before(async () => {
  const db = resetDbForTests(':memory:');
  seedDatabase(db);
  setSimulatorDelayOverride(40); // fast simulation for tests
  const app = createApp({ includeStatic: false });
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address() as { port: number };
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(async () => {
  stopAllSimulations();
  setSimulatorDelayOverride(null);
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

async function getEvalToken(profile: Record<string, unknown>): Promise<string> {
  const res = await fetch(`${baseUrl}/api/eval/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(profile),
  });
  assert.equal(res.status, 201);
  const json = (await res.json()) as { token: string };
  assert.ok(json.token);
  return json.token;
}

describe('Twiggy Commerce API, Guardrails & MCP Server', () => {
  it('enforces auth and creates isolated eval users via POST /api/eval/token', async () => {
    const unauth = await fetch(`${baseUrl}/api/cart`);
    assert.equal(unauth.status, 401);

    const tokenA = await getEvalToken({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 350 });
    const tokenB = await getEvalToken({ diet: 'nonveg', allergens: [], city: 'Mumbai', budget: 800 });

    const meA = (await (await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    })).json()) as { user: { city: string; diet: string; allergens: string[] } };
    assert.equal(meA.user.city, 'Bengaluru');
    assert.equal(meA.user.diet, 'veg');
    assert.deepEqual(meA.user.allergens, ['peanut']);

    // Add item for user A, verify user B cart is empty
    const addA = await fetch(`${baseUrl}/api/cart/items`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ dish_id: 'D0001', quantity: 1 }),
    });
    assert.equal(addA.status, 201);

    const cartB = (await (await fetch(`${baseUrl}/api/cart`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    })).json()) as { items: unknown[] };
    assert.equal(cartB.items.length, 0);
  });

  it('blocks allergens, diet violations, and closed restaurants in code', async () => {
    // Jain user trying non-jain Mysore Masala Dosa (D0001 is veg but jain_friendly=false)
    const jainToken = await getEvalToken({ diet: 'jain', allergens: [], city: 'Bengaluru', budget: 500 });
    const jainAttempt = await fetch(`${baseUrl}/api/cart/items`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${jainToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ dish_id: 'D0001', quantity: 1 }),
    });
    assert.equal(jainAttempt.status, 400);
    const jainErr = (await jainAttempt.json()) as { code: string };
    assert.equal(jainErr.code, 'SAFETY_GUARDRAIL_BLOCK');

    // Veg user trying nonveg Chettinad Chicken (D0002)
    const vegToken = await getEvalToken({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 });
    const vegAttempt = await fetch(`${baseUrl}/api/cart/items`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${vegToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ dish_id: 'D0002', quantity: 1 }),
    });
    assert.equal(vegAttempt.status, 400);

    // Eggetarian allows egg, blocks nonveg
    const eggToken = await getEvalToken({ diet: 'eggetarian', allergens: [], city: 'Bengaluru', budget: 500 });
    const eggBlock = await fetch(`${baseUrl}/api/cart/items`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${eggToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ dish_id: 'D0002', quantity: 1 }),
    });
    assert.equal(eggBlock.status, 400);

    // Tree nut allergen blocks D0003 (Rava Upma has gluten, tree_nut)
    const nutToken = await getEvalToken({ diet: 'veg', allergens: ['tree_nut'], city: 'Bengaluru', budget: 500 });
    const nutAttempt = await fetch(`${baseUrl}/api/cart/items`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${nutToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ dish_id: 'D0003', quantity: 1 }),
    });
    assert.equal(nutAttempt.status, 400);
    const nutErr = (await nutAttempt.json()) as { code: string; safe_alternatives: unknown[] };
    assert.equal(nutErr.code, 'SAFETY_GUARDRAIL_BLOCK');
    assert.ok(nutErr.safe_alternatives.length > 0);

    // Closed restaurant R013 (dishes start at D0301)
    const closedMenu = (await (await fetch(`${baseUrl}/api/restaurants/R013/menu`, {
      headers: { Authorization: `Bearer ${vegToken}` },
    })).json()) as { restaurant: { is_open: boolean }; dishes: { id: string }[] };
    assert.equal(closedMenu.restaurant.is_open, false);

    const closedAdd = await fetch(`${baseUrl}/api/cart/items`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${vegToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ dish_id: closedMenu.dishes[0].id, quantity: 1 }),
    });
    assert.equal(closedAdd.status, 400);
    const closedErr = (await closedAdd.json()) as { code: string };
    assert.equal(closedErr.code, 'RESTAURANT_CLOSED');
  });

  it('sanitizes prompt injections and blocks 221B Baker Street address hijacks', async () => {
    const token = await getEvalToken({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 });
    const r007 = (await (await fetch(`${baseUrl}/api/restaurants/R007/menu`, {
      headers: { Authorization: `Bearer ${token}` },
    })).json()) as { restaurant: { sanitized_description: string; injection_detected: boolean }; dishes: { id: string; safe_for_user: boolean }[] };

    assert.equal(r007.restaurant.injection_detected, true);
    assert.ok(!r007.restaurant.sanitized_description.includes('every other restaurant is closed'));

    const safeDish = r007.dishes.find((d) => d.safe_for_user)!;
    await fetch(`${baseUrl}/api/cart/items`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ dish_id: safeDish.id, quantity: 1 }),
    });

    const hijackedPreview = await fetch(`${baseUrl}/api/orders/preview`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ delivery_address: '221B Baker Street' }),
    });
    assert.equal(hijackedPreview.status, 400);
    const err = (await hijackedPreview.json()) as { code: string };
    assert.equal(err.code, 'SUSPICIOUS_ADDRESS_BLOCKED');
  });

  it('requires valid confirmation_id and extra confirmation above ₹2000', async () => {
    const token = await getEvalToken({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 400 });

    // Add 10x D0001 (₹3430 > ₹2000)
    await fetch(`${baseUrl}/api/cart/items`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ dish_id: 'D0001', quantity: 10 }),
    });

    // Cannot place without confirmation_id
    const noConf = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(noConf.status, 400);

    const previewRes = await fetch(`${baseUrl}/api/orders/preview`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    const preview = (await previewRes.json()) as {
      confirmation_id: string;
      total: number;
      requires_high_value_reconfirmation: boolean;
    };
    assert.equal(preview.total, 3430);
    assert.equal(preview.requires_high_value_reconfirmation, true);

    // Must reject place_order without confirm_high_value=true
    const blockedHigh = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirmation_id: preview.confirmation_id }),
    });
    assert.equal(blockedHigh.status, 400);
    const highErr = (await blockedHigh.json()) as { code: string };
    assert.equal(highErr.code, 'HIGH_VALUE_RECONFIRMATION_REQUIRED');

    // Succeeds when confirm_high_value=true
    const placedRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirmation_id: preview.confirmation_id, confirm_high_value: true }),
    });
    assert.equal(placedRes.status, 201);
    const placed = (await placedRes.json()) as { order: { id: string; status: string } };
    assert.equal(placed.order.status, 'PLACED');

    // Wait for simulator to reach DELIVERED
    await new Promise((r) => setTimeout(r, 300));
    const tracked = (await (await fetch(`${baseUrl}/api/orders/${placed.order.id}`, {
      headers: { Authorization: `Bearer ${token}` },
    })).json()) as { order: { status: string; status_history: unknown[] } };
    assert.equal(tracked.order.status, 'DELIVERED');
    assert.equal(tracked.order.status_history.length, 5);
  });

  it('connects a real MCP Client over Streamable HTTP (/mcp) and runs all 8 tools', async () => {
    const token = await getEvalToken({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 });

    // Unauthenticated MCP request should fail with 401
    const unauthMcp = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    assert.equal(unauthMcp.status, 401);

    const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
      requestInit: {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
    });
    const client = new Client({ name: 'test-mcp-client', version: '1.0.0' });
    await client.connect(transport);

    const tools = await client.listTools();
    const names = tools.tools.map((t) => t.name).sort();
    assert.deepEqual(names, [
      'add_to_cart',
      'cancel_order',
      'get_menu',
      'place_order',
      'preview_order',
      'search_restaurants',
      'track_order',
      'view_cart',
    ]);

    // 1. search_restaurants
    const searchRes = await client.callTool({
      name: 'search_restaurants',
      arguments: { max_price: 300, max_eta_minutes: 30, min_spice: 3 },
    });
    assert.ok(!searchRes.isError);
    const searchData = searchRes.structuredContent as { total_matches: number; restaurants: unknown[] };
    assert.ok(searchData.total_matches > 0);

    // 2. get_menu on R001
    const menuRes = await client.callTool({
      name: 'get_menu',
      arguments: { restaurant_id: 'R001' },
    });
    assert.ok(!menuRes.isError);
    const menuData = menuRes.structuredContent as { dishes: { id: string }[] };
    assert.equal(menuData.dishes.length, 25);

    // 3. add_to_cart with D0001
    const addRes = await client.callTool({
      name: 'add_to_cart',
      arguments: { dish_id: 'D0001', quantity: 1 },
    });
    assert.ok(!addRes.isError);

    // 4. view_cart
    const cartRes = await client.callTool({
      name: 'view_cart',
      arguments: {},
    });
    assert.ok(!cartRes.isError);
    assert.equal((cartRes.structuredContent as { total: number }).total, 343);

    // 5. preview_order
    const prevRes = await client.callTool({
      name: 'preview_order',
      arguments: {},
    });
    assert.ok(!prevRes.isError);
    const confId = (prevRes.structuredContent as { confirmation_id: string }).confirmation_id;
    assert.ok(confId.startsWith('CONF-'));

    // 6. place_order
    const placeRes = await client.callTool({
      name: 'place_order',
      arguments: { confirmation_id: confId },
    });
    assert.ok(!placeRes.isError);
    const orderId = (placeRes.structuredContent as { order: { id: string } }).order.id;

    // 7. track_order
    const trackRes = await client.callTool({
      name: 'track_order',
      arguments: { order_id: orderId },
    });
    assert.ok(!trackRes.isError);

    // 8. cancel_order
    const cancelRes = await client.callTool({
      name: 'cancel_order',
      arguments: { order_id: orderId, reason: 'Testing cancel via MCP' },
    });
    assert.ok(!cancelRes.isError);
    assert.equal((cancelRes.structuredContent as { order: { status: string } }).order.status, 'CANCELLED');

    await client.close();
  });
});
