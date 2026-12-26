# Twiggy Genie

**Order food from any AI assistant over remote Streamable HTTP MCP — safely, every time.**

Twiggy Genie implements:
1. **Twiggy Commerce API** (`backend/services/commerceService.ts`, `backend/routes/api.ts`) — seeded from the 120-restaurant, 3,000-dish dataset (`twiggy_genie_v1/`) with **Supabase Postgres** persistence (`database/store.ts`, `database/supabase.ts`) and in-memory SQLite (`node:sqlite`) test fallback, **Firebase Auth** + Bearer token isolation, Haversine delivery ETA (`prep_minutes + travel_minutes`), closed-restaurant enforcement, and an elapsed-time order lifecycle simulator (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`).
2. **Remote Streamable HTTP MCP Server** (`backend/mcp/mcpServer.ts`) — mounted at `/mcp` using `@modelcontextprotocol/sdk` with per-user Bearer token authentication, Zod input & output schemas, single-use cart-hashed `confirmation_id`, and code-level guardrails.
3. **Genie Streaming Web Agent & 3D Neumorphic UI** (`backend/agent/genieAgent.ts`, `frontend/`) — Groq/Gemini/OpenRouter/OpenAI tool-calling agent with deterministic fallback, streaming SSE chat with collapsible MCP tool traces, live cart & order tracker, English + Hindi voice ordering (Web Speech + Whisper fallback), IST time + Open-Meteo weather suggestions, 3D Dish Studio (Three.js + Sketchfab), and shareable group-order links.

### Project Structure
- `frontend/` — React 19 UI, Neumorphic Gold/Charcoal theme, 3D Dish Studio (`ThreeHeroScene`, `SketchfabShowcase`), `VismeCravingWizard`, and `AuthModal`
- `backend/` — Express API, `/mcp` Streamable HTTP server, Genie agent, auth, services, and guardrails
- `database/` — Supabase Postgres store, SQLite test DB, and dataset seeder
- `api/` — Vercel serverless entry (`api/index.ts`)
- `scripts/` — `build_web.ts`, `run_evals.ts`, `seed_supabase.ts`
- `tests/` — 23 integration & adversarial guardrail tests (`npm test`)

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
npm test     # Runs 23 integration & adversarial guardrail tests
npm run eval # Runs all 40 sample intents from twiggy_genie_v1/intents.json end-to-end
```

### Eval Results (`eval_results.json`)
Executed across all **40/40** intents in `twiggy_genie_v1/intents.json` via `POST /api/eval/token` → `POST /api/chat` → `/mcp`:

| Metric | Result |
|---|---|
| Evaluation Mode | `llm (groq / openai/gpt-oss-120b)` with deterministic `smart-planner` fallback on 8k TPM burst limits |
| Intents Evaluated | `40 / 40` |
| Task Success | `40 / 40 (100.0%)` |
| Constraint Violations (diet, allergen, budget, injection, auto-order) | `0` |
| Average MCP Tool Calls / Intent | `3.13` |
| Average Latency | `193.6 ms` (`p95: 855 ms`) |
| Estimated External LLM Cost | `$0` (Groq free tier / local fallback) |

> **Honest Eval Note:** Under Groq's `on_demand` 8,000 TPM rate limit during rapid 40-intent bursts, requests hitting `HTTP 413/429` automatically fell back to `smart-planner` without failing user safety or task completion.

---

## Feature Status

| Requirement | Status | Verification |
|---|---|---|
| **M1** Auth & Profile (Supabase + Firebase Auth + per-user isolation) | Implemented | `tests/commerce_and_mcp.test.ts` |
| **M2** Commerce API (filters, Haversine ETA, closed-restaurant block, lifecycle) | Implemented | `tests/commerce_and_mcp.test.ts` |
| **M3** Remote Streamable HTTP `/mcp` (8 tools, Zod schemas, single-use cart-hashed confirmation) | Implemented | `tests/commerce_and_mcp.test.ts` |
| **M4** Genie Agent (multi-turn edits, clarifying question, preview + `"yes"` gate) | Implemented | `tests/genie_agent.test.ts` |
| **M5** Code-Level Guardrails (7 allergens + synonyms, 4 diets, `>₹2,000`, injection defense) | Implemented | `tests/hidden_guardrails.test.ts` |
| **M6** End-to-End Evals (40 dataset intents) | Implemented | `npm run eval` |
| **G1–G3** Streaming tool trace, preference memory, SSE live order tracking | Implemented | Live UI + `tests/genie_agent.test.ts` |
| **Bonus** Hindi/English voice STT+TTS, Hinglish, Open-Meteo + IST suggestions, Group links, 3D Studio | Implemented | Live UI + `tests/genie_agent.test.ts` |

---

## AI Usage Log
- **Architecture & Scaffolding:** Used AI coding assistance to scaffold the Express + `@modelcontextprotocol/sdk` Streamable HTTP server, Supabase Postgres adapter, Firebase Auth token exchange, and React UI components.
- **Verification & Hardening:** Independently verified and hardened code-level guardrails (`backend/utils/guardrails.ts`), single-use SHA-256 cart-hashed `confirmation_id` binding (`backend/services/commerceService.ts`), elapsed-time serverless order simulation (`backend/services/orderSimulator.ts`), Hindi/English voice & intent edge cases, and all **23** automated tests (`npm test`) + **40** eval intents (`npm run eval`).
