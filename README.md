# PayNet

A local, fictional payment simulator. Two practice banks, two practice people, and a
receipt you can read. No NPCI, no UPI, no real banks, no real money.

`PayNet demo` · `Simulated balance` · `No real money is transferred`

**Tags:** `nextjs` `react` `typescript` `tailwindcss` `fastapi` `postgresql`
`payments-simulator` `fintech-demo` `mobile-first` `cloudflare`

---

## What it is

PayNet shows the shape of a bank transfer without any of the money. You sign in as a
seeded customer, look up another practice address, enter rupees, type `SIMULATE`, and the
backend decides the result. The receipt only ever shows the status the server returned.
An operations identity can read the clearing figures, change a bank's simulated delay or
failure mode, and search payments by id.

The demo is deliberately small: two banks (`HDFC Simulator`, `SBI Simulator`), three
identities, and one confirmation word. It is an interface for a payment state machine,
not a payment product.

## Needs

| Need | Why |
| --- | --- |
| Node.js 20+ and npm | Build and run the Next.js app |
| A PayNet API on `http://127.0.0.1:8000` | The browser never invents a balance or a status |
| Python 3.12 + [uv](https://docs.astral.sh/uv/) + PostgreSQL 16 | Only to run the local FastAPI backend |
| A Cloudflare account (optional) | Publish the static frontend with Wrangler |
| A Vercel account and a Postgres URL (optional) | Host the FastAPI backend and its database |

The frontend can run alone against any API that follows [`CONTRACT.md`](CONTRACT.md).
Without a reachable API it says so and shows no fake numbers.

## Demo identities

| Username | Password | Role | Bank |
| --- | --- | --- | --- |
| `abhi` | `demo-abhi` | Customer | HDFC Simulator |
| `rahul` | `demo-rahul` | Customer | SBI Simulator |
| `ops` | `demo-ops` | Admin | Operations desk |

These are local simulator credentials, not real bank logins. The confirmation word is
`SIMULATE`; it is not a bank PIN.

## Screens

| Route | What it does |
| --- | --- |
| `/` | Demo sign-in; pick an identity, password is prefilled |
| `/home` | Simulated balance, bank and masked account, payment address, recent payments |
| `/send` | Look up a practice address, enter rupees, confirm with `SIMULATE` |
| `/payments?id=…` | Stamped paper receipt with the backend's status and a status check |
| `/ops` | Admin-only bank simulator controls, status counts, p50/p95/p99, reconciliation, payment-id search |

Money is integer paise on the wire. Rupees are parsed by splitting the string, never by
floating-point maths, and displayed with `Intl.NumberFormat("en-IN")`. Every amount carries
a small `SIM` stamp.

## Mobile first

The layout starts at the phone and grows:

- Base styles are one column; `sm:` and `lg:` only add columns.
- The header collapses its links into a second row below `sm`.
- The payment list becomes stacked cards on small screens and a grid from `sm`.
- Tap targets are 40px or taller; text never goes below 11px.
- Motion is purposeful, short, and disabled under `prefers-reduced-motion`.
- No horizontal scrolling at 375px; the receipt is capped at a readable 680px.

## Run the frontend

```bash
cd frontend
cp ../.env.example .env.local   # NEXT_PUBLIC_API_URL=http://127.0.0.1:8000
npm install
npm run dev                     # http://localhost:3000
```

Checks:

```bash
npx tsc --noEmit
npm run lint
npm run build
```

## Run the backend

```bash
brew services start postgresql@16

createuser paynet
psql postgres -c "ALTER ROLE paynet WITH LOGIN PASSWORD 'paynet'"
createdb -O paynet paynet
createdb -O paynet paynet_test

conda create -n paynet python=3.12 -y
conda activate paynet
cd backend
export UV_PROJECT_ENVIRONMENT="$CONDA_PREFIX"
uv sync
uv run alembic upgrade head
PAYNET_SEED=1 uv run uvicorn app.main:app --host 127.0.0.1 --port 8000
```

`DATABASE_URL=postgresql+psycopg://paynet:paynet@127.0.0.1:5432/paynet`. The password is a
localhost placeholder. Tests use `paynet_test`.

## API in one paragraph

`POST /api/v1/auth/login` sets the HttpOnly `paynet_session` cookie. Identity is read from
that cookie, never from a client-supplied sender. `POST /api/v1/payments` takes
`{recipient_vpa, amount_paise, confirmation}` and one `Idempotency-Key`; `confirmation`
must be the exact string `SIMULATE`. A repeat with the same key returns the original
result. `UNKNOWN` and `PENDING` are not success; `POST /api/v1/payments/{id}/status-check`
asks the backend again. Admin routes require `role=admin`. Full detail is in
[`CONTRACT.md`](CONTRACT.md).

## Deploy

Two pieces, two hosts: the FastAPI app on **Vercel** and the static Next.js export on
**Cloudflare Pages**.

### Backend on Vercel

The backend directory is a zero-config Vercel FastAPI project (`app.main:app`), using
Neon Postgres through the Vercel Marketplace. `core.demo_*` tables are created and seeded
on the first request, so no migrations are needed for the demo.

```bash
cd backend
vercel link
vercel integration accept-terms neon --yes
vercel integration add neon --name paynet-db --environment production
vercel env add CORS_ORIGIN_REGEX production   # https://[a-z0-9-]+\.pages\.dev
vercel deploy --prod
```

`DATABASE_URL` is provided by the integration. Plain `postgres://` URLs are rewritten to
the psycopg driver automatically. Set `CORS_ORIGINS` (comma separated) instead of the regex
if you pin a single frontend origin.

### Frontend on Cloudflare

`PAYNET_STATIC=1` turns on `output: "export"`; the default `next dev`/`next build` path is
unchanged.

```bash
cd frontend
PAYNET_STATIC=1 NEXT_PUBLIC_API_URL="https://your-api.vercel.app" npx next build
npx wrangler pages deploy out --project-name paynet
```

The API URL is compiled into the bundle, so rebuild the frontend when the backend URL
changes. For a local backend use `NEXT_PUBLIC_API_URL="http://127.0.0.1:8000"`.

## Project layout

```
backend/    FastAPI app, identity, payments, reliability, migrations
frontend/   Next.js App Router UI, components, API client, money formatting
CONTRACT.md The API, state, auth, and money rules
```

## Safety

This is a local simulator. It calls no real payment network, asks for no real bank
credentials or UPI PIN, and moves no real money. Every screen says so. Use it to learn how
a transfer changes state, not to move funds.
