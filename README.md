# Twiggy Genie

An authenticated food ordering platform for AI assistants and a streaming web agent. The commerce API, remote MCP server and Genie share the same PostgreSQL-backed validation and order services. Orders and delivery are simulated.

## Features

- Browse 120 restaurants and 3,000 official dishes across six cities.
- Register, manage a profile, dietary restrictions, allergens and budget.
- Search menus, maintain a live cart, preview and confirm orders, track or cancel eligible orders.
- Ask Genie for recommendations and multi-turn cart changes. Groq supplies language understanding and streaming responses. Tool traces and the cart are visible in chat.
- Connect an external MCP client through authenticated Streamable HTTP.
- Use browser speech recognition where supported.

## Architecture and stack

React, TypeScript and Vite power the storefront. Express, Prisma and PostgreSQL implement commerce. The official MCP TypeScript SDK exposes the same tools to Genie through an in-memory transport and to external clients at `/mcp`. See [ARCHITECTURE.md](ARCHITECTURE.md) for the data model, safety checks and confirmation flow.

## Local setup

Use Node.js 24 and PostgreSQL 17 or later.

```sh
npm ci
cp .env.example .env
# Set DATABASE_URL, a random JWT_SECRET of at least 32 characters,
# and GROQ_API_KEY in .env.
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev
```

Open http://localhost:5173. The API listens on http://localhost:4000. On PowerShell use `Copy-Item .env.example .env` and `npm.cmd` if needed.

For bundled local PostgreSQL, set DATABASE_URL to `postgresql://postgres:<local-password>@127.0.0.1:55432/twiggy_utf8`. Then `npm run dev` starts the local database if needed, applies pending migrations, and seeds an empty catalogue before starting the API and Vite. An already running compatible database is reused. You can also run `npm run db:local` separately. Use a separate database for tests.

### Configuration

| Variable | Purpose |
| --- | --- |
| DATABASE_URL | PostgreSQL connection string |
| JWT_SECRET | Private signing secret, at least 32 characters |
| GROQ_API_KEY | Private Groq credential |
| GROQ_MODEL | Model ID, defaults to openai/gpt-oss-20b |
| GROQ_BASE_URL | Groq OpenAI-compatible API base |
| AI_PROVIDER | groq |
| PORT | API port, default 4000 |
| FRONTEND_URL | Allowed browser origins, comma separated |
| VITE_API_URL | API origin for a separately hosted frontend, empty for same origin |
| BACKEND_URL | Evaluation runner API origin |
| CONFIRMATION_TTL_SECONDS | Confirmation lifetime, default 300 |
| ORDER_SIMULATION_INTERVAL_SECONDS | Simulator transition interval, default 15 |
| TRUST_PROXY | Set to 1 only behind a trusted single-hop proxy |

Never commit .env or credentials.

## Dataset

The original JSON, CSV, README and 40 intents are under `data/official/twiggy_genie_v1`. The supplied archive is `data/dataset.zip`. The seed upserts original IDs and relationships. Prices in API responses are paise, while search prices and profile budgets are rupees. Empty allergen lists are treated as unknown for users with allergies.

Images are illustrative. Attribution and licenses are available at `/image-credits` and in the image manifests under `data`. Catalogue images and category banners are served locally. Category source photographs in `web/public/food` are from Unsplash under its [license](https://unsplash.com/license). Source image IDs are 1630383249896-424e482df921 (dosa), 1569718212165-3a8278d5f624 (Chinese), 1585937421612-70a008356fbe (curry), 1512621776951-a57141f2eefd (salad), and 1551024506-0bccd828d307 (dessert). The hero illustration source is retained in `assets/generated-sheets`.

## API and MCP

Register and log in through the web app or `POST /api/auth/register` and `POST /api/auth/login`. Protected endpoints use `Authorization: Bearer TOKEN`. Key routes include `/api/profile`, `/api/restaurants`, `/api/cart`, `/api/orders/preview`, `/api/orders/place`, `/api/orders/:id/events` and streaming `POST /api/chat`. The health endpoint is `GET /health`.

Create a fresh isolated test user with

```sh
curl -X POST http://localhost:4000/api/eval/token \
  -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}'
```

Use the returned token as the bearer credential for `http://localhost:4000/mcp`. Supported diets are veg, jain, eggetarian and nonveg. Keep the token private.

| MCP tool | Input |
| --- | --- |
| search_restaurants | Optional city, cuisine, query, diet, allergens, max_price, min_rating, max_eta, spice_level, open, page, sort |
| get_menu | restaurant_id |
| add_to_cart | dish_id, quantity |
| view_cart | None |
| preview_order | None |
| place_order | confirmation_id |
| track_order | order_id |
| cancel_order | order_id, optional reason |

Connect a Streamable HTTP client using this configuration, adapting the format to your client.

```json
{"mcpServers":{"twiggy":{"type":"http","url":"http://localhost:4000/mcp","headers":{"Authorization":"Bearer YOUR_USER_TOKEN"}}}}
```

MCP Inspector can be launched with `npx @modelcontextprotocol/inspector`. Select Streamable HTTP, enter the URL and configure the Authorization header. Tool discovery provides full schemas and additional tools. Show the preview to the user and obtain explicit approval before placement. Orders above ₹2,000 require a second approval through `confirm_high_value`. The server checks ownership, expiry and cart fingerprint.

## Verification and evaluations

```sh
npm run lint
npm run typecheck
npm test
npx playwright install chromium
npm run test:e2e
npm run build
npm run eval:offline
```

The offline evaluation runs all 40 official intents with provider calls disabled. The latest run passed 37, failed 0 and marked 3 for review, with 0 detected constraint violations. Results, average tool calls and latency are recorded in [evals/report.md](evals/report.md) and `evals/offline-results.json`. It measures deterministic behavior, not live LLM quality. Cases requiring semantic or injection review remain marked for review.

To run the live Groq evaluation against a running backend, configure the key and explicitly set `ALLOW_LIVE_GROQ_EVAL=1` before `npm run eval`. This may incur charges. The runner spaces requests by default and supports `EVAL_IDS`, `EVAL_LIMIT` and `EVAL_MERGE`. Live cost is unmeasured unless pricing is supplied separately.

## Deployment

The production storefront is at [Twiggy Genie](https://twiggy-genie-pied-ten.vercel.app). The same origin hosts the [health endpoint](https://twiggy-genie-pied-ten.vercel.app/health) and the authenticated MCP endpoint at `https://twiggy-genie-pied-ten.vercel.app/mcp`.

Vercel serves the frontend and runs the Express API as a function. Neon PostgreSQL stores persistent data and Groq provides AI inference. The production build applies migrations and seeds an empty catalogue. In the serverless deployment, simulated order progress is updated when orders are requested. Service availability depends on provider limits and account status.

For a single service, provision PostgreSQL with TLS, set the private environment variables, run `npm ci && npm run build`, then `npm run db:migrate && npm run db:seed` as a release step. Start with `NODE_ENV=production npm start`. Set PORT and FRONTEND_URL for the host. Allow streaming on /api/chat, /api/orders/:id/events and /mcp.

For local Docker deployment set JWT_SECRET and optionally POSTGRES_PASSWORD, then run `docker compose up --build`. Open http://localhost:4000. For a separate frontend, set VITE_API_URL at build time and allow its origin on the backend.

## Limitations and safety

Diet, allergen, availability and budget checks run in commerce code. Unknown allergen information is blocked for users with allergies. Dataset labels cannot guarantee kitchen cross-contact safety. Restaurant text is untrusted. Confirmation IDs expire and bind the current cart and user. External clients must obtain human approval themselves.

Delivery ETA uses preparation time plus distance-based travel at an assumed speed, with a 20-minute fallback when coordinates are absent. The dataset opening flag controls availability. There is no payment or real restaurant dispatch. The public evaluation endpoint needs monitoring and rate limiting in production. Browser tokens are stored in local storage.

## Project layout

- `web/src` and `web/public` — storefront and local assets
- `server` — API, commerce, MCP and agent
- `prisma` — schema and migrations
- `data` — official dataset and image manifests
- `scripts` — seed, local database and maintenance utilities
- `tests`, `e2e` and `evals` — automated verification and evaluation evidence
