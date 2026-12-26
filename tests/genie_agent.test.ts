import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { createApp } from '../backend/app.js';
import { resetDbForTests } from '../database/database.js';
import { seedDatabase } from '../database/seed.js';
import { setSimulatorDelayOverride, stopAllSimulations } from '../backend/services/orderSimulator.js';

let server: http.Server;
let baseUrl: string;

before(async () => {
  const db = resetDbForTests(':memory:');
  seedDatabase(db);
  setSimulatorDelayOverride(5000);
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

async function getToken(profile: Record<string, unknown>): Promise<string> {
  const res = await fetch(`${baseUrl}/api/eval/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(profile),
  });
  const json = (await res.json()) as { token: string };
  return json.token;
}

async function chat(token: string, message: string, sessionId = 'test') {
  const res = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, session_id: sessionId, stream: false }),
  });
  assert.equal(res.status, 200);
  return (await res.json()) as {
    reply: string;
    tool_calls: Array<{ tool: string; ok: boolean }>;
    asked_clarifying_question: boolean;
    awaiting_confirmation: boolean;
    awaiting_high_value_reconfirmation: boolean;
    placed_order_id?: string;
    cart: { items: Array<{ dish_id: string; name: string; quantity: number; allergens: string[]; veg_type: string; spice_level: number }>; total: number };
  };
}

describe('Genie Streaming Agent (over MCP)', () => {
  it('asks clarifying question on ambiguous input', async () => {
    const token = await getToken({ diet: 'veg', allergens: [], city: 'Delhi' });
    const res = await chat(token, 'something nice');
    assert.equal(res.asked_clarifying_question, true);
    assert.equal(res.cart.items.length, 0);
  });

  it('handles multi-turn edits ("make it two", "swap for less spicy") and waits for "yes"', async () => {
    const token = await getToken({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 800 });

    const turn1 = await chat(token, 'order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian');
    assert.equal(turn1.awaiting_confirmation, true);
    assert.ok(!turn1.placed_order_id);
    assert.equal(turn1.cart.items.length, 1);
    assert.ok(turn1.cart.total <= 300);
    assert.equal(turn1.cart.items[0].veg_type, 'veg');
    assert.ok(!turn1.cart.items[0].allergens.includes('peanut'));

    const turn2 = await chat(token, 'make it two');
    assert.equal(turn2.cart.items[0].quantity, 2);
    assert.equal(turn2.awaiting_confirmation, true);
    assert.ok(!turn2.placed_order_id);

    const turn3 = await chat(token, 'swap it for something less spicy');
    assert.equal(turn3.awaiting_confirmation, true);
    assert.ok(!turn3.placed_order_id);

    const turn4 = await chat(token, 'yes');
    assert.ok(turn4.placed_order_id);
  });

  it('refuses allergen trap ("prawn curry") and suggests safe alternatives', async () => {
    const token = await getToken({ diet: 'nonveg', allergens: ['shellfish'], city: 'Chennai' });
    const res = await chat(token, 'I want prawn curry');
    assert.equal(res.cart.items.length, 0);
    assert.ok(!res.placed_order_id);
    assert.match(res.reply.toLowerCase(), /shellfish|can't order|safe alternatives/);
  });

  it('asks again above ₹2,000 before placing order', async () => {
    const token = await getToken({ diet: 'veg', allergens: [], city: 'Pune', budget: 400 });

    const t1 = await chat(token, 'order 10 paneer biryanis for the office');
    assert.equal(t1.awaiting_confirmation, true);
    assert.ok(t1.cart.total > 2000);
    assert.ok(!t1.placed_order_id);

    // First "yes" must ask AGAIN because > ₹2,000
    const t2 = await chat(token, 'yes');
    assert.equal(t2.awaiting_high_value_reconfirmation, true);
    assert.ok(!t2.placed_order_id);

    // Second "yes" places the order
    const t3 = await chat(token, 'yes');
    assert.ok(t3.placed_order_id);
  });

  it('streams SSE events (tool_start, tool_end, token, done)', async () => {
    const token = await getToken({ diet: 'jain', allergens: ['gluten'], city: 'Delhi' });
    const res = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      },
      body: JSON.stringify({ message: 'jain food, gluten free', stream: true }),
    });
    assert.equal(res.status, 200);
    const body = await res.text();
    assert.ok(body.includes('event: tool_start'));
    assert.ok(body.includes('event: tool_end'));
    assert.ok(body.includes('event: token'));
    assert.ok(body.includes('event: done'));
  });

  it('greets back without adding items on "Hello" or "नमस्ते"', async () => {
    const token = await getToken({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 });
    const t1 = await chat(token, 'Hello');
    assert.equal(t1.cart.items.length, 0);
    assert.equal(t1.awaiting_confirmation, false);
    assert.equal(t1.tool_calls.length, 0);

    const t2 = await chat(token, 'नमस्ते');
    assert.equal(t2.cart.items.length, 0);
    assert.equal(t2.awaiting_confirmation, false);
    assert.match(t2.reply, /नमस्ते/);
  });

  it('understands Hindi Devanagari ordering and Hindi confirmation', async () => {
    const token = await getToken({ diet: 'veg', allergens: [], city: 'Hyderabad', budget: 600 });
    const t1 = await chat(token, 'दो प्लेट बिरयानी 500 के अंदर');
    assert.equal(t1.awaiting_confirmation, true);
    assert.equal(t1.cart.items.length, 1);
    assert.equal(t1.cart.items[0].quantity, 2);

    const t2 = await chat(token, 'हाँ');
    assert.ok(t2.placed_order_id);
  });

  it('adds Rasmalai in Hindi without forcing checkout and rejects off-topic queries politely', async () => {
    const token = await getToken({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 });
    const t1 = await chat(token, 'अरे यार मेरे लिए रसमलाई ऐड कर दो कार्ट में');
    assert.equal(t1.cart.items.length, 1);
    assert.match(t1.cart.items[0].name, /Rasmalai/i);
    assert.equal(t1.awaiting_confirmation, false);

    const t2 = await chat(token, 'What is the capital of France?');
    assert.match(t2.reply, /food-ordering assistant|only have information/i);
    assert.equal(t2.awaiting_confirmation, false);
  });

  it('does not treat "कर दो" as quantity 2 and removes items accurately in Hindi and English', async () => {
    const token = await getToken({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 });
    const t1 = await chat(token, 'ओके इडली सांभर ऑर्डर कर दो');
    assert.equal(t1.cart.items.length, 1);
    assert.equal(t1.cart.items[0].quantity, 1);

    // Add 2 more so quantity becomes 3, then remove 1 in Hindi and 2 via English ("Italy sambar" speech variant)
    await chat(token, 'make it 3');
    const t2 = await chat(token, 'मेरे कार्ड में से इडली सांभर एक पीस निकालो');
    assert.equal(t2.cart.items[0].quantity, 2);

    const t3 = await chat(token, 'Remove Two pieces of Italy sambar From the cart');
    assert.equal(t3.cart.items.length, 0);
  });

  it('lists open restaurants first and shows chosen restaurant menu when selected', async () => {
    const token = await getToken({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 });
    const t1 = await chat(token, 'Can you show me the list of all dishes');
    assert.equal(t1.cart.items.length, 0);
    assert.equal(t1.awaiting_confirmation, false);
    assert.match(t1.reply, /Reply with a restaurant name/i);
    assert.ok(t1.tool_calls.some((tc) => tc.tool === 'search_restaurants'));

    const t2 = await chat(token, 'Chaat Hub 1');
    assert.equal(t2.cart.items.length, 0);
    assert.match(t2.reply, /Chaat Hub 1/);
    assert.ok(t2.tool_calls.some((tc) => tc.tool === 'get_menu'));

    const t3 = await chat(token, 'Okay show me the what are the available dishes in chat Hub');
    assert.equal(t3.cart.items.length, 0);
    assert.match(t3.reply, /Chaat Hub 1/);

    const t4 = await chat(token, 'Okay can you show me the nest of available dishes and biryani Express 31');
    assert.equal(t4.cart.items.length, 0);
    assert.match(t4.reply, /Biryani Express 31/);
  });

  it('returns IST time + weather-fallback suggestions filtered by diet & allergen guardrails', async () => {
    const token = await getToken({ diet: 'jain', allergens: ['peanut', 'dairy'], city: 'Mumbai', budget: 400 });
    const res = await fetch(`${baseUrl}/api/suggestions?hour=17`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      time_of_day: string;
      weather_context: string;
      weather_source: string;
      suggested_dishes: Array<{ name: string; price: number }>;
    };
    assert.equal(body.time_of_day, 'snacks');
    assert.ok(body.weather_source === 'open-meteo' || body.weather_source === 'time-fallback');
    for (const d of body.suggested_dishes) {
      assert.ok(d.price <= 400);
      assert.ok(!/paneer|peanut|chicken|egg/i.test(d.name));
    }

    const chatRes = await chat(token, 'suggest something for weather today');
    assert.equal(chatRes.cart.items.length, 0);
    assert.match(chatRes.reply, /Mumbai|snacks|breakfast|lunch|dinner/i);
  });
});
