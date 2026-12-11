# PayNet integration contract

Integration owner: the orchestrator in the Loomspace T3 thread. Specialists must not redefine names in this file.

PayNet is a local fictional simulator. No NPCI, no UPI, no real banks, no real money, no real UPI PIN, no card data. Demo confirmation is the exact string `SIMULATE`, not a numeric PIN.

Specs (read, do not edit): `/Users/abhijitsr/paynet_project_docs/`.

Code root: `/Users/abhijitsr/paynet`. Do not modify `/Users/abhijitsr/loomspace-landing`.

## Stack

- `frontend/`: Next.js, React, TypeScript, Tailwind. App Router. No UI kit, no Three.js, no animation libraries.
- `backend/`: FastAPI, Pydantic v2, SQLAlchemy 2, Alembic, psycopg. One process.
- PostgreSQL 16 already installed via Homebrew (`postgresql@16`). It is stopped. Do not install Docker. Start only this one server if you need it: `brew services start postgresql@16`.
- Databases: `paynet` and `paynet_test`. Role `paynet` with password `paynet` is fine on localhost.
- Default URL: `postgresql+psycopg://paynet:paynet@127.0.0.1:5432/paynet`
- Test URL: `postgresql+psycopg://paynet:paynet@127.0.0.1:5432/paynet_test`
- No Redis, Kafka, Kubernetes, microservices, or extra databases.

## Money and auth

- Integer paise only. `₹500.00` is `50000`. Reject zero, negative, and more than 2 decimal places.
- Session cookie `paynet_session`, HttpOnly, SameSite=Lax. Store only a hash of the token.
- Identity comes from that cookie. Never trust a client `user_id`.
- Passwords: `hashlib.scrypt`. Demo passwords live in the README, not in logs.
- CORS: `http://127.0.0.1:3000` and `http://localhost:3000`, credentials allowed.

## Error shape

`{"code": "snake_case", "message": "short", "request_id": "uuid", "details": {}}`

## Public API

Prefix `/api/v1`. Money fields are `amount_paise` integers. Timestamps are UTC ISO-8601. IDs are UUID strings.

- `POST /api/v1/auth/register` `{display_name, username, password}`
- `POST /api/v1/auth/login` `{username, password}` sets the cookie
- `GET /api/v1/users/me`
- `GET /api/v1/banks`
- `POST /api/v1/accounts` `{bank_code}`
- `GET /api/v1/accounts`
- `GET /api/v1/accounts/{id}/balance` `{balance_paise}`
- `POST /api/v1/vpas` `{account_id, local_part}`
- `GET /api/v1/vpas/me`
- `GET /api/v1/vpas/resolve/{vpa}` returns only `vpa`, `display_name`, `bank_display_name`, `status`
- `DELETE /api/v1/vpas/{id}` deactivates. It does not delete history.
- `POST /api/v1/payments/validate`
- `POST /api/v1/payments` header `Idempotency-Key`. Body `{recipient_vpa, amount_paise, confirmation}`. `confirmation` must be `SIMULATE`.
- `GET /api/v1/payments/{id}`
- `GET /api/v1/payments`
- `POST /api/v1/payments/{id}/status-check`
- `GET /health` liveness, no database
- `GET /ready` database check
- `GET /api/v1/admin/metrics`
- `GET /api/v1/admin/banks`
- `POST /api/v1/admin/banks/{bank_id}/simulation-config` `{delay_ms, mode}`
- `GET /api/v1/admin/payments`
- `GET /api/v1/admin/reconciliation`

Admin routes require `role=admin`. Customer routes reject admin-only actions and the reverse.

Payment JSON:

```json
{
  "id": "uuid",
  "status": "COMPLETED",
  "amount_paise": 10000,
  "sender_vpa": "abhi@hdfcsim",
  "recipient_vpa": "rahul@sbisim",
  "sender_bank": "HDFC Simulator",
  "recipient_bank": "SBI Simulator",
  "created_at": "2026-12-11T00:00:00Z",
  "updated_at": "2026-12-11T00:00:00Z"
}
```

Do not return internal account ids on customer responses.

## States

`INITIATED`, `VALIDATING`, `RESERVING`, `PROCESSING_CREDIT`, `COMMITTING`, `COMPLETED`, `FAILED`, `PENDING`, `UNKNOWN`, `COMPENSATING`, `REVERSED`.

Allowed:

- `INITIATED -> VALIDATING`
- `VALIDATING -> RESERVING | FAILED`
- `RESERVING -> PROCESSING_CREDIT | FAILED | UNKNOWN`
- `PROCESSING_CREDIT -> COMMITTING | FAILED | UNKNOWN`
- `COMMITTING -> COMPLETED | UNKNOWN`
- `UNKNOWN -> COMPLETED | FAILED | COMPENSATING` only after a status inquiry
- `COMPENSATING -> REVERSED | UNKNOWN`
- `PENDING -> COMPLETED | FAILED | UNKNOWN` only after a status inquiry

Terminal states `COMPLETED`, `FAILED`, `REVERSED` are not overwritten by retries. A timeout is `UNKNOWN` or `PENDING`, never an assumed failure.

## Tables

One database. Schemas `core`, `bank_a`, `bank_b`.

Foundation and identity own:

- `core.users` (`id`, `username` unique, `display_name`, `password_hash`, `role` `customer|admin`, timestamps)
- `core.sessions` (`id`, `user_id`, `token_hash` unique, `expires_at`)
- `core.banks` (`id`, `code` unique, `display_name`, `vpa_suffix` unique, `schema_name`, `enabled`, `sim_delay_ms` default 0, `sim_mode` default `ok`)
- `bank_a.accounts` and `bank_b.accounts` (`id`, `user_id`, `status` `ACTIVE|BLOCKED`, `balance_paise` check `>= 0`)
- `core.vpas` (`id`, `user_id`, `bank_id`, `account_id`, `address` unique, `status` `ACTIVE|INACTIVE`)

Payment and reliability own:

- `core.payments` including `payer_user_id`, `idempotency_key`, `request_fingerprint`, amount, state, sender and recipient VPA and account refs
- unique `(payer_user_id, idempotency_key)`
- `core.payment_transitions` (from, to, actor, reason, at)
- `core.outbox`
- `core.audit_events`
- `bank_a` / `bank_b` `reservations`, `operations`, `ledger_entries`
- unique `(transaction_id, operation_type)` per bank operations table
- ledger append-only: no update or delete grants in application code

`sim_mode` values: `ok`, `reject`, `timeout_before`, `timeout_after`, `unavailable`.

## Seed

Development seed only:

- customer `abhi` / `demo-abhi`, bank `HDFC_SIM`, suffix `hdfcsim`, VPA `abhi@hdfcsim`, opening balance `5000000`
- customer `rahul` / `demo-rahul`, bank `SBI_SIM`, suffix `sbisim`, VPA `rahul@sbisim`, opening balance `5000000`
- admin `ops` / `demo-ops`
- One active VPA per account. A user may own more than one account.
- Opening ledger rows must match those balances. Identity writes the balance. Payment startup inserts a missing opening ledger row for each seeded account. Do not invent a second balance.

## Module paths

- `backend/app/main.py` is owned by foundation. It includes `app.identity.router` and, if importable, `app.payments.router` and `app.admin.router`. Payment must not replace this file.
- `backend/app/db/base.py` exports `Base`.
- `backend/app/identity/` users, banks, accounts, VPAs.
- `backend/app/payments/` switch, adapters, coordinator, ledger writes.
- `backend/app/reliability/` transition function, idempotency helpers, reconciliation, recovery.
- `backend/app/admin/` ops routes, using reliability and bank sim columns.
- Alembic revisions: `0001_foundation` then `0002_payments` with `down_revision = "0001_foundation"`.
- Adapters are in-process. HDFC uses `bank_a`. SBI uses `bank_b`. They do not share account-update functions.
- Same-account transfer is rejected. Same-bank transfer is allowed.
- Outbox rows commit with the state change. Drain them in-process at the end of the request. No worker process.
- Bank adapter methods match `payment.md`: `resolve_vpa`, `reserve_debit`, `prepare_credit`, `commit_debit`, `commit_credit`, `release_reservation`, `get_operation_status`. Idempotent on `(transaction_id, operation_type)`.

## File ownership

- Grok 4.7: foundation and identity. `backend/app/main.py`, `backend/app/core/`, `backend/app/db/`, `backend/app/identity/`, `backend/migrations/env.py`, `backend/migrations/versions/0001_foundation.py`, `backend/pyproject.toml`, `backend/tests/test_identity.py`, `docker-compose.yml` is not wanted, `README.md`, `.env.example`. Python runs in conda env `paynet`, installed with uv. No virtualenv, no pip.
- GPT-6 Luna: `backend/app/payments/`, `backend/app/reliability/`, `backend/app/admin/`, `backend/migrations/versions/0002_payments.py`, `backend/tests/test_payments.py`, `backend/tests/test_reliability.py`, `backend/scripts/load_once.py`.
- DeepSeek V4.1 Flash Free: `frontend/` only.
- Do not delete or rewrite another owner's files. If your import target is not on disk yet, import the path above anyway.

## Done for this pass

Two seeded users at two banks can transfer virtual paise. A retry does not double-debit. Concurrent spends cannot overdraw. A timeout stays unknown until status inquiry. The UI shows the backend status and says no real money moves.

## Ponytail

Shortest code that keeps the invariants. Stdlib before a new dependency. No interface with one implementation except the bank adapter, which has two banks. Mark a known shortcut with a `ponytail:` comment that names the ceiling.
