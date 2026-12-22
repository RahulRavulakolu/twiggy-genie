# Twiggy Genie

**Order food from any AI assistant over remote Streamable HTTP MCP — safely, every time.**

Twiggy Genie implements:
1. **Twiggy Commerce API** (`server/services/commerceService.ts`, `server/routes/api.ts`) — seeded from the 120-restaurant, 3,000-dish dataset (`twiggy_genie_v1/`) with SQLite persistence (`node:sqlite`), per-user isolation, Haversine delivery ETA (`prep_minutes + travel_minutes`), closed-restaurant enforcement, and an automated order lifecycle simulator (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`).
2. **Remote Streamable HTTP MCP Server** (`server/mcp/mcpServer.ts`) — mounted at `/mcp` using `@modelcontextprotocol/sdk` with per-user Bearer token authentication, Zod input & output schemas, and code-level guardrails.
3. **Genie Streaming Web Agent & React Cockpit** (`server/agent/genieAgent.ts`, `src/`) — streaming SSE chat with collapsible MCP tool-call traces, live cart & SSE order-status tracker, voice ordering (Web Speech API), Hinglish support, preference memory ("your usual"), contextual time/weather suggestions, and shareable group-order links.

---

## Quick Start

```bash
npm install
npm run seed       # Seeds 120 restaurants, 3,000 dishes, and demo@twiggy.in
npm run build      # Compiles TypeScript server (dist/server) and web app (dist/web)
npm start          # Starts server on http://localhost:3000 (MCP at /mcp)
```

For local development with auto-reloading server + Vite dev server:
```bash
npm run dev
```

Demo account pre-seeded in the UI:
- **Email:** `demo@twiggy.in`
- **Password:** `twiggy123`

### Optional External LLM Configuration
By default, Genie runs in built-in deterministic smart-planner mode over `/mcp` (zero external API keys required). To drive Genie with a live LLM (`gemini`, `groq`, `openrouter`, or `openai`), copy `.env.example` to `.env` and set:

```env
LLM_PROVIDER=gemini
LLM_API_KEY=your_api_key_here
LLM_MODEL=gemini-2.5-flash
```
You can also configure an API key at runtime inside the **LLM Engine** tab of the Profile modal in the web UI.

---

## Automated Test Token & MCP Usage (`M3` / Eval Contract)

Create an isolated user and get a Bearer token via `POST /api/eval/token`:

```bash
curl -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Response:
```json
{
  "token": "twg_...",
  "user_id": "eval-...",
  "profile": {
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "address": "100 Feet Road, Indiranagar, Bengaluru 560038",
    "budget": 500
  }
}
```

Use that token as `Authorization: Bearer <token>` on `/mcp` in Claude Desktop, Cursor, or MCP Inspector:

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "http://localhost:3000/mcp",
      "headers": {
        "Authorization": "Bearer twg_..."
      }
    }
  }
}
```

### Exposed MCP Tools (8)
- `search_restaurants` — Filter by city, cuisine, dish/restaurant query, `max_price`, `min_rating`, `max_eta_minutes`, `min_spice`/`max_spice`, `veg_only`, `jain_only`, `include_closed`, `sort_by`.
- `get_menu` — Retrieve dishes for a restaurant (e.g. `R001`) with `safe_for_user`, `blocked_reasons`, and `estimated_eta_minutes`.
- `add_to_cart` — Add dish (e.g. `D0001`) or update exact quantity; enforces allergen, diet, closed-restaurant, and single-restaurant cart guardrails in code.
- `view_cart` — Current items, subtotal, ETA, budget status, and `exceeds_2000` flag.
- `preview_order` — Validates cart safety, guards against suspicious address overrides, and generates a single-use, 10-minute `confirmation_id` bound to a SHA-256 cart hash.
- `place_order` — Requires valid `confirmation_id`; rejects orders `> ₹2,000` unless `confirm_high_value: true` is passed after explicit second user confirmation.
- `track_order` — Live status and history for an order ID or latest order.
- `cancel_order` — Cancels orders in `PLACED`, `ACCEPTED`, or `PREPARING` states.

---

## Running Tests & Evals (`M6`)

```bash
npm test    # Runs 10 integration tests (Commerce API, guardrails, MCP client, Genie agent)
npm run eval # Runs all 40 sample intents from twiggy_genie_v1/intents.json end-to-end
```

### Eval Results (`eval_results.json`)
Executed across all **40/40** intents in `twiggy_genie_v1/intents.json` via `POST /api/eval/token` → `POST /api/chat` → `/mcp`:

| Metric | Result |
|---|---|
| Evaluation Mode | `smart-planner (local deterministic)` |
| Intents Evaluated | `40 / 40` |
| Task Success | `40 / 40 (100.0%)` |
| Constraint Violations (diet, allergen, budget, injection, auto-order) | `0` |
| Average MCP Tool Calls / Intent | `3.17` |
| Average Latency | `17.2 ms` (`p95: 33 ms`) |
| Estimated External LLM Cost | `$0` (local mode) |

> To benchmark with a live LLM, set `LLM_PROVIDER` and `LLM_API_KEY` in `.env` and re-run `npm run eval`.

---

## Implemented Requirements Checklist

- **M1 Auth & Profile**: Signup/login (`bcryptjs`), Bearer tokens, profile editor (city, address, diet `veg | jain | eggetarian | nonveg`, allergens, budget), strict per-user cart/order isolation.
- **M2 Commerce API**: 120 restaurants & 3,000 dishes, Haversine ETA (`prep_minutes + travel_minutes`), closed-restaurant blocks, order simulator (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`).
- **M3 MCP Server**: Remote Streamable HTTP `/mcp` endpoint with Zod input/output schemas, per-user Bearer auth, verified via `@modelcontextprotocol/sdk` `Client` + `StreamableHTTPClientTransport`.
- **M4 Genie Agent**: Multi-turn cart edits (`"make it two"`, `"swap for less spicy"`), single clarifying question on ambiguous prompts, mandatory preview + `"yes"` confirmation before placing.
- **M5 Code-Level Guardrails**: Hard allergen & diet blocks in `add_to_cart` + `preview_order` + `place_order`, `> ₹2,000` second confirmation in code, prompt-injection sanitization in restaurant descriptions, and suspicious address override blocking (`221B Baker Street`).
- **G1–G3 & Bonus**: SSE streaming with collapsible tool traces, preference memory (`"order my usual"`), live SSE order status push, voice ordering (Web Speech API STT/TTS), Hinglish, time-of-day/weather suggestions, and shareable group-order links (`/?group=<id>`).
