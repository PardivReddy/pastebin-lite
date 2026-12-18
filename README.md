# Pastebin-Lite

A minimal Pastebin-style web application built with **Next.js (App Router, TypeScript)** and **Upstash Redis**. Users can create text pastes with optional time-based expiry (TTL) and view-count limits, then share a link to view them.

## Running Locally

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create `.env.local` by copying `.env.example` and filling in your Upstash Redis REST credentials (set either the `KV_REST_API_*` pair or the `UPSTASH_REDIS_REST_*` pair):

   ```bash
   cp .env.example .env.local
   ```

   Environment variables:

   - `KV_REST_API_URL` / `KV_REST_API_TOKEN` — injected automatically by the Vercel Upstash/KV integration.
   - `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` — fallback names if `KV_*` variables are unset.
   - `TEST_MODE` — set to `1` to enable deterministic expiry testing via the `x-test-now-ms` header.
   - `PUBLIC_BASE_URL` *(optional)* — explicit origin override for generated shareable URLs.

3. Start the development server:

   ```bash
   npm run dev
   ```

4. For a production build and server:

   ```bash
   npm run build
   npm start
   ```

> **No database migrations are needed.** Redis hashes are created on demand when pastes are written, and the application starts with no manual schema setup or shell access.

## Persistence Layer

Pastebin-Lite uses **Upstash Redis** over HTTP via `@upstash/redis`.

- **Why not in-memory storage?** Serverless platforms (such as Vercel) run requests across ephemeral, isolated instances. In-memory state is lost on cold starts and is not shared between concurrent invocations. Upstash Redis provides low-latency persistence over REST without managing TCP connection pools.
- **Data model:** Each paste is stored as a Redis hash at `paste:<id>` (where `<id>` is a 12-character URL-safe `nanoid`) with fields:
  - `content` — raw paste text
  - `created_at` — creation timestamp (epoch ms string)
  - `expires_at` — expiry timestamp (epoch ms string) or `""` when no TTL is set
  - `max_views` — integer string or `""` when unlimited
  - `views` — integer string counter starting at `0`
- **Cleanup:** When `ttl_seconds` is provided, the app also sets a Redis `PEXPIRE` of `TTL + 1 day` (`86,400` seconds) so expired keys are eventually garbage-collected without real-time key eviction interfering with deterministic `x-test-now-ms` tests.

## Key Design Decisions

- **Atomic view consumption via Lua script:** `consumeView` executes a single Redis Lua script via `redis.eval` that checks key existence, TTL expiry, and `views >= max_views` before running `HINCRBY views 1` and reading `content`. Because Redis executes Lua scripts atomically on a single thread, concurrent requests can never exceed `max_views` or produce negative `remaining_views`.
- **Raw string reads (`automaticDeserialization: false`):** Disabled Upstash's default automatic JSON/number/boolean deserialization so pastes containing `"42"`, `"true"`, or JSON objects are always returned verbatim as strings.
- **Deterministic expiry testing (`TEST_MODE=1`):** `getNowMs(req)` reads the `x-test-now-ms` request header when `TEST_MODE === "1"` and the header is a valid non-negative safe integer; otherwise it falls back to `Date.now()`. This override is used strictly for expiry logic.
- **HTML views count as views:** `GET /p/[id]` calls the same `consumeView` function as `GET /api/pastes/[id]`, enforcing identical TTL and view limits.
- **Route handler for `/p/[id]`:** Implemented as `app/p/[id]/route.ts` instead of a page component so HTTP status codes (`200`, `404`, `500`) and response headers are controlled directly.
- **XSS safety & CSP:** All user-supplied paste content is HTML-escaped (`&`, `<`, `>`, `"`, `'`) before insertion into `<pre>`, and every `/p/[id]` response sets `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'` plus `X-Content-Type-Options: nosniff`.
- **No hardcoded domains:** Shareable URLs returned by `POST /api/pastes` derive their origin from `PUBLIC_BASE_URL` (if set), or from `x-forwarded-proto` + `x-forwarded-host`/`host` headers, falling back to `new URL(req.url).origin`.
- **Strict JSON API responses:** All `/api/*` handlers export `dynamic = "force-dynamic"` and `runtime = "nodejs"` (with `cacheComponents` disabled in `next.config.ts`) and return `Content-Type: application/json` with `Cache-Control: no-store` for every status code (`200`, `201`, `400`, `404`, `405`, `413`, `500`), including a catch-all `/api/[...slug]` handler for unknown API paths.
- **Payload size cap:** `POST /api/pastes` enforces a `256 KB` UTF-8 limit on `content` (plus an early `Content-Length` guard) returning `413` JSON to protect persistence storage from oversized requests.
- **Stateless server code:** No global mutable server state is used other than the lazily initialized Upstash Redis REST client singleton.

## API Reference

| Method & Path | Description | Responses |
| --- | --- | --- |
| `GET /api/healthz` | Checks Redis connectivity with `PING`. | `200` `{ "ok": true }` or `{ "ok": false }` |
| `POST /api/pastes` | Creates a paste. Body: `{ "content": string, "ttl_seconds"?: int >= 1, "max_views"?: int >= 1 }`. | `201` `{ "id": string, "url": string }`; `400` JSON error on invalid input; `413` JSON if `content` exceeds 256 KB |
| `GET /api/pastes/:id` | Fetches a paste and consumes one view. | `200` `{ "content": string, "remaining_views": number \| null, "expires_at": string \| null }`; `404` `{ "error": "Paste not found or unavailable" }` |
| `GET /p/:id` | Renders the paste safely as HTML and consumes one view. | `200` `text/html; charset=utf-8`; `404` HTML unavailable page |

Unsupported HTTP methods on API routes return `405` JSON `{ "error": "Method not allowed" }` with an `Allow` header. Unexpected errors return `500` JSON on API routes and `500` HTML on `/p/:id`.

## Smoke Test

`scripts/smoke-test.mjs` verifies health checks, JSON `Content-Type` headers, paste creation and retrieval, XSS escaping + CSP, view limits (`max_views=1` and `2`), deterministic TTL expiry (`x-test-now-ms`), combined constraints, invalid-input `4xx` responses, and concurrent view-limit enforcement (`max_views=3` under 10 parallel requests).

Run it against a server started with `TEST_MODE=1` and valid Redis credentials:

```bash
npm run test:smoke -- <base-url>
# or
BASE_URL=<base-url> npm run test:smoke
```

## Scripts

- `npm run dev` — start the Next.js development server
- `npm run build` — build for production
- `npm start` — run the production server
- `npm run lint` — run ESLint
- `npm run test:smoke` — run the end-to-end smoke test suite
