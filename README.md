# PayNet

Local fictional payment simulator. No NPCI, no UPI, no real banks, no real money. Demo confirmation is the string `SIMULATE`, not a PIN.

## Database

```bash
brew services start postgresql@16
```

Role `paynet` / password `paynet`. Databases `paynet` and `paynet_test`:

```bash
createuser paynet
psql postgres -c "ALTER ROLE paynet WITH LOGIN PASSWORD 'paynet'"
createdb -O paynet paynet
createdb -O paynet paynet_test
```

- App: `DATABASE_URL=postgresql+psycopg://paynet:paynet@127.0.0.1:5432/paynet`
- Tests: `postgresql+psycopg://paynet:paynet@127.0.0.1:5432/paynet_test`

The password above is a localhost placeholder only.

## Run

```bash
conda create -n paynet python=3.12 -y
conda activate paynet
cd backend
export UV_PROJECT_ENVIRONMENT="$CONDA_PREFIX"
uv sync
uv run alembic upgrade head
PAYNET_SEED=1 uv run uvicorn app.main:app --host 127.0.0.1 --port 8000
uv run pytest
```

`uv run` uses the conda env `paynet` only while `UV_PROJECT_ENVIRONMENT` points at it. Do not create a `.venv` and do not use pip.

Development seed only. Passwords are demo-only:

| username | password   |
| ---      | ---        |
| abhi     | demo-abhi  |
| rahul    | demo-rahul |
| ops      | demo-ops   |

## Models

Put the model on `Base` (`app.db.base`). Import that module from `backend/migrations/env.py` so autogenerate can see it.

Identity tables belong in `backend/migrations/versions/0001_foundation.py`. The identity agent fills that revision. Do not add a second revision for them.

Payment owns `backend/migrations/versions/0002_payments.py` and must not edit `0001`. Its `down_revision` is `"0001_foundation"`.

Anyone else adding a model adds a new revision whose `down_revision` is the current head (`"0002_payments"` once that file is present, otherwise `"0001_foundation"`).
