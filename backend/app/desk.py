"""Tab-scoped demo sign-in and transfers.

ponytail: one payments table and bearer tokens in sessionStorage. The
bank_a/bank_b coordinator replaces this when it is mounted. A shared cookie
cannot keep two accounts signed in across tabs, so Authorization wins.
"""

from __future__ import annotations

import hashlib
import hmac
import os
import re
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Header, Request
from pydantic import BaseModel
from sqlalchemy import text

from app.core.config import settings
from app.core.errors import APIError
from app.db.session import SessionLocal

router = APIRouter()

_SEED = (
    ("abhi", "Abhi", "demo-abhi", "customer", "HDFC Simulator", "abhi@hdfcsim", "HDFC_SIM"),
    ("rahul", "Rahul", "demo-rahul", "customer", "SBI Simulator", "rahul@sbisim", "SBI_SIM"),
    ("ops", "Ops", "demo-ops", "admin", "Operations", None, "OPS"),
)

# Fictional desks only. Nothing here talks to a real bank.
_BANKS = (
    ("hdfc", "HDFC_SIM", "HDFC Simulator", "hdfcsim"),
    ("sbi", "SBI_SIM", "SBI Simulator", "sbisim"),
    ("icici", "ICICI_SIM", "ICICI Simulator", "icicisim"),
    ("axis", "AXIS_SIM", "Axis Simulator", "axissim"),
    ("kotak", "KOTAK_SIM", "Kotak Simulator", "kotaksim"),
)
_ADDRESS = re.compile(r"^[a-z0-9][a-z0-9.]{0,30}[a-z0-9]@[a-z0-9]{3,16}$")
_MAX_DEPOSIT = 10_000_000


def _hash_password(password: str, salt: bytes | None = None) -> str:
    salt = salt or os.urandom(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1, dklen=32)
    return f"{salt.hex()}${digest.hex()}"


def _password_ok(password: str, stored: str) -> bool:
    salt_hex, digest_hex = stored.split("$", 1)
    digest = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt_hex), n=2**14, r=8, p=1, dklen=32)
    return hmac.compare_digest(digest.hex(), digest_hex)


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _fingerprint(recipient: str, amount: int) -> str:
    return hashlib.sha256(f"{recipient}:{amount}".encode()).hexdigest()


def ensure() -> None:
    statements = (
        "CREATE SCHEMA IF NOT EXISTS core",
        """
        CREATE TABLE IF NOT EXISTS core.demo_users (
            id uuid PRIMARY KEY,
            username text UNIQUE NOT NULL,
            display_name text NOT NULL,
            password_hash text NOT NULL,
            role text NOT NULL,
            bank_name text NOT NULL,
            bank_code text NOT NULL,
            vpa text UNIQUE,
            balance_paise bigint NOT NULL CHECK (balance_paise >= 0)
        )
        """,
        """
        CREATE TABLE IF NOT EXISTS core.demo_sessions (
            token_hash text PRIMARY KEY,
            user_id uuid NOT NULL REFERENCES core.demo_users(id),
            expires_at timestamptz NOT NULL
        )
        """,
        """
        CREATE TABLE IF NOT EXISTS core.demo_transfers (
            id uuid PRIMARY KEY,
            payer_user_id uuid NOT NULL,
            idempotency_key text,
            request_fingerprint text NOT NULL,
            sender_vpa text NOT NULL,
            recipient_vpa text NOT NULL,
            sender_bank text NOT NULL,
            recipient_bank text NOT NULL,
            amount_paise bigint NOT NULL,
            status text NOT NULL,
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now(),
            UNIQUE (payer_user_id, idempotency_key)
        )
        """,
        """
        CREATE TABLE IF NOT EXISTS core.demo_accounts (
            id uuid PRIMARY KEY,
            user_id uuid NOT NULL REFERENCES core.demo_users(id),
            bank_name text NOT NULL,
            bank_code text NOT NULL,
            vpa text UNIQUE NOT NULL,
            balance_paise bigint NOT NULL CHECK (balance_paise >= 0),
            UNIQUE (user_id, bank_code)
        )
        """,
        """
        CREATE TABLE IF NOT EXISTS core.demo_friends (
            owner_user_id uuid NOT NULL REFERENCES core.demo_users(id),
            vpa text NOT NULL,
            display_name text NOT NULL,
            bank_name text NOT NULL,
            PRIMARY KEY (owner_user_id, vpa)
        )
        """,
    )
    with SessionLocal() as db:
        for statement in statements:
            db.execute(text(statement))
        for username, display, password, role, bank, vpa, code in _SEED:
            exists = db.execute(
                text("SELECT 1 FROM core.demo_users WHERE username = :username"),
                {"username": username},
            ).first()
            if exists:
                continue
            db.execute(
                text(
                    """
                    INSERT INTO core.demo_users
                    (id, username, display_name, password_hash, role, bank_name, bank_code, vpa, balance_paise)
                    VALUES (:id, :username, :display, :password, :role, :bank, :code, :vpa, :balance)
                    """
                ),
                {
                    "id": str(uuid.uuid4()),
                    "username": username,
                    "display": display,
                    "password": _hash_password(password),
                    "role": role,
                    "bank": bank,
                    "code": code,
                    "vpa": vpa,
                    "balance": 0 if role == "admin" else 5_000_000,
                },
            )
        db.execute(
            text(
                """
                INSERT INTO core.demo_accounts (id, user_id, bank_name, bank_code, vpa, balance_paise)
                SELECT u.id, u.id, u.bank_name, u.bank_code, u.vpa, u.balance_paise
                FROM core.demo_users u
                WHERE u.vpa IS NOT NULL AND u.role = 'customer'
                  AND NOT EXISTS (SELECT 1 FROM core.demo_accounts a WHERE a.user_id = u.id)
                """
            )
        )
        db.commit()


def _user_row(row) -> dict:
    return {
        "id": str(row.id),
        "username": row.username,
        "display_name": row.display_name,
        "role": row.role,
    }


def _payment_row(row) -> dict:
    created = row.created_at
    updated = row.updated_at
    return {
        "id": str(row.id),
        "status": row.status,
        "amount_paise": int(row.amount_paise),
        "sender_vpa": row.sender_vpa,
        "recipient_vpa": row.recipient_vpa,
        "sender_bank": row.sender_bank,
        "recipient_bank": row.recipient_bank,
        "created_at": created.isoformat() if isinstance(created, datetime) else str(created),
        "updated_at": updated.isoformat() if isinstance(updated, datetime) else str(updated),
    }


def _bank_by_code(code: str):
    for bank in _BANKS:
        if bank[1] == code:
            return bank
    return None


def _bank_by_suffix(suffix: str):
    for bank in _BANKS:
        if bank[3] == suffix:
            return bank
    return None


def _account_out(row) -> dict:
    tail = re.sub(r"[^a-z0-9]", "", row.vpa.split("@", 1)[0])[-4:] or "0000"
    return {
        "id": str(row.id),
        "status": "ACTIVE",
        "bank_name": row.bank_name,
        "bank_code": row.bank_code,
        "balance_paise": int(row.balance_paise),
        "masked_account": f"•••• {tail}",
        "vpa": row.vpa,
    }


def _my_accounts(db, user_id):
    return db.execute(
        text("SELECT * FROM core.demo_accounts WHERE user_id = :id ORDER BY vpa"),
        {"id": user_id},
    ).all()


def _account_by_vpa(db, vpa: str):
    return db.execute(
        text(
            """
            SELECT a.*, u.display_name, u.role
            FROM core.demo_accounts a
            JOIN core.demo_users u ON u.id = a.user_id
            WHERE a.vpa = :vpa
            """
        ),
        {"vpa": vpa},
    ).first()


def _people(db, query: str, viewer_id):
    clause = "u.role = 'customer' AND a.user_id <> :viewer"
    params: dict = {"viewer": viewer_id}
    cleaned = query.strip().lower()
    if cleaned:
        escaped = cleaned.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        params["like"] = f"%{escaped}%"
        clause += """
            AND (
                u.display_name ILIKE :like ESCAPE '\\'
                OR u.username ILIKE :like ESCAPE '\\'
                OR a.vpa ILIKE :like ESCAPE '\\'
                OR a.bank_name ILIKE :like ESCAPE '\\'
            )
        """
    return db.execute(
        text(
            f"""
            SELECT a.vpa, a.bank_name, u.display_name
            FROM core.demo_accounts a
            JOIN core.demo_users u ON u.id = a.user_id
            WHERE {clause}
            ORDER BY u.display_name, a.vpa
            LIMIT 50
            """
        ),
        params,
    ).all()


def _mirror_primary(db, user_id) -> None:
    db.execute(
        text(
            """
            UPDATE core.demo_users u
            SET balance_paise = a.balance_paise, vpa = a.vpa, bank_name = a.bank_name, bank_code = a.bank_code
            FROM core.demo_accounts a
            WHERE a.id = u.id AND u.id = :id
            """
        ),
        {"id": user_id},
    )


def _fresh_address(db, username: str, suffix: str) -> str:
    for n in range(0, 20):
        local = username if n == 0 else f"{username}{n + 1}"
        candidate = f"{local}@{suffix}"
        taken = db.execute(
            text("SELECT 1 FROM core.demo_accounts WHERE vpa = :vpa"),
            {"vpa": candidate},
        ).first()
        if taken is None:
            return candidate
    raise APIError(409, "address_taken", "That simulated bank has no free address for this sign-in.")


def _bearer(request: Request) -> str | None:
    header = request.headers.get("authorization", "")
    if header.lower().startswith("bearer "):
        token = header[7:].strip()
        return token or None
    return request.cookies.get(settings.cookie_name)


def _require_user(request: Request):
    token = _bearer(request)
    if not token:
        raise APIError(401, "sign_in_required", "Sign in to continue.")
    with SessionLocal() as db:
        row = db.execute(
            text(
                """
                SELECT u.* FROM core.demo_users u
                JOIN core.demo_sessions s ON s.user_id = u.id
                WHERE s.token_hash = :token AND s.expires_at > now()
                """
            ),
            {"token": _token_hash(token)},
        ).first()
    if row is None:
        raise APIError(401, "sign_in_required", "Sign in to continue.")
    return row


class LoginBody(BaseModel):
    username: str
    password: str


class PaymentBody(BaseModel):
    recipient_vpa: str
    amount_paise: int
    confirmation: str
    account_id: str | None = None


@router.post("/api/v1/auth/login")
def login(body: LoginBody):
    ensure()
    username = body.username.strip().lower()
    with SessionLocal() as db:
        row = db.execute(
            text("SELECT * FROM core.demo_users WHERE username = :username"),
            {"username": username},
        ).first()
        if row is None or not _password_ok(body.password, row.password_hash):
            raise APIError(401, "sign_in_failed", "That practice account or password does not match.")
        token = uuid.uuid4().hex + uuid.uuid4().hex
        db.execute(
            text(
                """
                INSERT INTO core.demo_sessions (token_hash, user_id, expires_at)
                VALUES (:token, :user_id, :expires)
                """
            ),
            {
                "token": _token_hash(token),
                "user_id": row.id,
                "expires": datetime.now(timezone.utc) + timedelta(seconds=settings.session_ttl_seconds),
            },
        )
        db.commit()
    return {"token": token, "user": _user_row(row)}


@router.get("/api/v1/users/me")
def me(request: Request):
    ensure()
    return _user_row(_require_user(request))


class AccountBody(BaseModel):
    bank_code: str


class DepositBody(BaseModel):
    amount_paise: int


class FriendBody(BaseModel):
    vpa: str


def _friend_out(row) -> dict:
    return {
        "vpa": row.vpa,
        "display_name": row.display_name,
        "bank_display_name": row.bank_name,
    }


@router.get("/api/v1/accounts")
def accounts(request: Request):
    ensure()
    user = _require_user(request)
    if user.role != "customer":
        return {"accounts": []}
    with SessionLocal() as db:
        rows = _my_accounts(db, user.id)
    return {"accounts": [_account_out(row) for row in rows]}


@router.post("/api/v1/accounts")
def open_account(body: AccountBody, request: Request):
    ensure()
    user = _require_user(request)
    if user.role != "customer":
        raise APIError(403, "cannot_open", "This sign-in cannot open a bank account.")
    bank = _bank_by_code(body.bank_code.strip().upper())
    if bank is None:
        raise APIError(400, "bank_unknown", "Choose one of the simulated banks.")
    with SessionLocal() as db:
        existing = db.execute(
            text("SELECT * FROM core.demo_accounts WHERE user_id = :id AND bank_code = :code"),
            {"id": user.id, "code": bank[1]},
        ).first()
        if existing is not None:
            raise APIError(409, "bank_open", "You already have an account at that simulated bank.")
        address = _fresh_address(db, user.username, bank[3])
        account_id = str(uuid.uuid4())
        db.execute(
            text(
                """
                INSERT INTO core.demo_accounts
                (id, user_id, bank_name, bank_code, vpa, balance_paise)
                VALUES (:id, :user_id, :bank, :code, :vpa, 0)
                """
            ),
            {
                "id": account_id,
                "user_id": user.id,
                "bank": bank[2],
                "code": bank[1],
                "vpa": address,
            },
        )
        db.commit()
        row = db.execute(
            text("SELECT * FROM core.demo_accounts WHERE id = :id"),
            {"id": account_id},
        ).first()
    return _account_out(row)


@router.post("/api/v1/accounts/{account_id}/deposit")
def deposit(account_id: str, body: DepositBody, request: Request):
    ensure()
    user = _require_user(request)
    if body.amount_paise <= 0 or body.amount_paise > _MAX_DEPOSIT:
        raise APIError(400, "amount_invalid", "Add between ₹0.01 and ₹1,00,000 of simulated rupees.")
    with SessionLocal() as db:
        row = db.execute(
            text("SELECT * FROM core.demo_accounts WHERE id = :id AND user_id = :user FOR UPDATE"),
            {"id": account_id, "user": user.id},
        ).first()
        if row is None:
            raise APIError(404, "account_unknown", "That practice account is not on this sign-in.")
        db.execute(
            text("UPDATE core.demo_accounts SET balance_paise = balance_paise + :amount WHERE id = :id"),
            {"amount": body.amount_paise, "id": row.id},
        )
        _mirror_primary(db, user.id)
        db.commit()
        stored = db.execute(
            text("SELECT * FROM core.demo_accounts WHERE id = :id"),
            {"id": row.id},
        ).first()
    return _account_out(stored)


@router.get("/api/v1/vpas/me")
def my_vpas(request: Request):
    ensure()
    user = _require_user(request)
    with SessionLocal() as db:
        rows = _my_accounts(db, user.id)
    return {
        "vpas": [
            {
                "id": str(row.id),
                "address": row.vpa,
                "account_id": str(row.id),
                "status": "ACTIVE",
                "bank_name": row.bank_name,
            }
            for row in rows
        ]
    }


@router.get("/api/v1/banks")
def banks(request: Request):
    ensure()
    _require_user(request)
    return {
        "banks": [
            {"id": bank_id, "code": code, "display_name": name, "vpa_suffix": suffix}
            for bank_id, code, name, suffix in _BANKS
        ]
    }


@router.get("/api/v1/vpas/search")
def search_people(request: Request, q: str = ""):
    ensure()
    user = _require_user(request)
    if len(q) > 64:
        raise APIError(400, "query_invalid", "Use a shorter name or address.")
    with SessionLocal() as db:
        rows = _people(db, q, user.id)
    return {
        "results": [
            {
                "vpa": row.vpa,
                "display_name": row.display_name,
                "bank_display_name": row.bank_name,
                "status": "ACTIVE",
            }
            for row in rows
        ]
    }


@router.get("/api/v1/vpas/resolve/{vpa}")
def resolve(vpa: str, request: Request):
    ensure()
    _require_user(request)
    address = vpa.strip().lower()
    with SessionLocal() as db:
        row = _account_by_vpa(db, address)
    if row is None or row.role != "customer":
        raise APIError(404, "address_unknown", "No practice account uses that address.")
    return {
        "vpa": row.vpa,
        "display_name": row.display_name,
        "bank_display_name": row.bank_name,
        "status": "ACTIVE",
    }


@router.get("/api/v1/friends")
def list_friends(request: Request):
    ensure()
    user = _require_user(request)
    with SessionLocal() as db:
        rows = db.execute(
            text(
                """
                SELECT * FROM core.demo_friends
                WHERE owner_user_id = :id
                ORDER BY display_name, vpa
                """
            ),
            {"id": user.id},
        ).all()
    return {"friends": [_friend_out(row) for row in rows]}


@router.post("/api/v1/friends")
def add_friend(body: FriendBody, request: Request):
    ensure()
    user = _require_user(request)
    if user.role != "customer":
        raise APIError(403, "cannot_add", "This sign-in cannot add friends.")
    address = body.vpa.strip().lower()
    if _ADDRESS.fullmatch(address) is None:
        raise APIError(400, "address_invalid", "Use a practice address like meera@icicisim.")
    local, suffix = address.split("@", 1)
    with SessionLocal() as db:
        mine = {row.vpa for row in _my_accounts(db, user.id)}
        if address in mine:
            raise APIError(400, "same_account", "That address is already one of yours.")
        row = _account_by_vpa(db, address)
        if row is None:
            bank = _bank_by_suffix(suffix)
            if bank is None:
                known = ", ".join(f"@{item[3]}" for item in _BANKS)
                raise APIError(400, "bank_unknown", f"Practice addresses end in {known}.")
            username = local.replace(".", "")
            if not re.fullmatch(r"[a-z0-9]{2,32}", username):
                username = "friend" + uuid.uuid4().hex[:6]
            taken = db.execute(
                text("SELECT 1 FROM core.demo_users WHERE username = :username"),
                {"username": username},
            ).first()
            if taken is not None:
                username = (username[:24] + uuid.uuid4().hex[:6])[:32]
            friend_id = str(uuid.uuid4())
            display = local.replace(".", " ").title()
            db.execute(
                text(
                    """
                    INSERT INTO core.demo_users
                    (id, username, display_name, password_hash, role, bank_name, bank_code, vpa, balance_paise)
                    VALUES (:id, :username, :display, :password, 'customer', :bank, :code, :vpa, 0)
                    """
                ),
                {
                    "id": friend_id,
                    "username": username,
                    "display": display,
                    "password": _hash_password(uuid.uuid4().hex),
                    "bank": bank[2],
                    "code": bank[1],
                    "vpa": address,
                },
            )
            db.execute(
                text(
                    """
                    INSERT INTO core.demo_accounts
                    (id, user_id, bank_name, bank_code, vpa, balance_paise)
                    VALUES (:id, :user_id, :bank, :code, :vpa, 0)
                    """
                ),
                {
                    "id": friend_id,
                    "user_id": friend_id,
                    "bank": bank[2],
                    "code": bank[1],
                    "vpa": address,
                },
            )
            display_name = display
            bank_name = bank[2]
        else:
            display_name = row.display_name
            bank_name = row.bank_name
        db.execute(
            text(
                """
                INSERT INTO core.demo_friends (owner_user_id, vpa, display_name, bank_name)
                VALUES (:owner, :vpa, :display, :bank)
                ON CONFLICT (owner_user_id, vpa) DO UPDATE
                SET display_name = EXCLUDED.display_name, bank_name = EXCLUDED.bank_name
                """
            ),
            {"owner": user.id, "vpa": address, "display": display_name, "bank": bank_name},
        )
        db.commit()
    return {"vpa": address, "display_name": display_name, "bank_display_name": bank_name}


def _load_payment(db, payment_id: str):
    return db.execute(
        text("SELECT * FROM core.demo_transfers WHERE id = :id"),
        {"id": payment_id},
    ).first()


@router.get("/api/v1/payments")
def list_payments(request: Request):
    ensure()
    user = _require_user(request)
    with SessionLocal() as db:
        rows = db.execute(
            text(
                """
                SELECT * FROM core.demo_transfers
                WHERE payer_user_id = :id
                   OR sender_vpa IN (SELECT vpa FROM core.demo_accounts WHERE user_id = :id)
                   OR recipient_vpa IN (SELECT vpa FROM core.demo_accounts WHERE user_id = :id)
                ORDER BY created_at DESC
                LIMIT 20
                """
            ),
            {"id": user.id},
        ).all()
    return {"payments": [_payment_row(row) for row in rows]}


@router.get("/api/v1/payments/{payment_id}")
def get_payment(payment_id: str, request: Request):
    ensure()
    user = _require_user(request)
    with SessionLocal() as db:
        row = _load_payment(db, payment_id)
    if row is None:
        raise APIError(404, "payment_unknown", "That transfer is not on this practice book.")
    if user.role != "admin" and user.id != row.payer_user_id:
        mine = {item.vpa for item in _my_accounts(db, user.id)}
        if row.sender_vpa not in mine and row.recipient_vpa not in mine:
            raise APIError(404, "payment_unknown", "That transfer is not on this practice book.")
    return _payment_row(row)


@router.post("/api/v1/payments/{payment_id}/status-check")
def status_check(payment_id: str, request: Request):
    return get_payment(payment_id, request)


@router.post("/api/v1/payments")
def pay(
    body: PaymentBody,
    request: Request,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
):
    ensure()
    user = _require_user(request)
    if user.role != "customer":
        raise APIError(403, "cannot_send", "This account cannot send money.")
    if body.confirmation != "SIMULATE":
        raise APIError(400, "confirmation_required", "Type SIMULATE to confirm. It is not a bank PIN.")
    if body.amount_paise <= 0:
        raise APIError(400, "amount_invalid", "Enter an amount greater than zero.")
    recipient = body.recipient_vpa.strip().lower()
    key = (idempotency_key or "").strip() or None

    with SessionLocal() as db:
        mine = _my_accounts(db, user.id)
        if not mine:
            raise APIError(403, "cannot_send", "Open a practice account before sending.")
        chosen = None
        if body.account_id:
            chosen = next((row for row in mine if str(row.id) == body.account_id), None)
            if chosen is None:
                raise APIError(404, "account_unknown", "That practice account is not on this sign-in.")
        else:
            chosen = next((row for row in mine if row.vpa == user.vpa), mine[0])
        if recipient == chosen.vpa or recipient in {row.vpa for row in mine}:
            raise APIError(400, "same_account", "Choose a different practice account.")
        fingerprint = _fingerprint(f"{chosen.id}:{recipient}", body.amount_paise)
        if key:
            prior = db.execute(
                text(
                    """
                    SELECT * FROM core.demo_transfers
                    WHERE payer_user_id = :payer AND idempotency_key = :key
                    """
                ),
                {"payer": user.id, "key": key},
            ).first()
            if prior is not None:
                if prior.request_fingerprint != fingerprint:
                    raise APIError(409, "idempotency_conflict", "That attempt was already used for a different amount.")
                return _payment_row(prior)

        recipient_row = _account_by_vpa(db, recipient)
        if recipient_row is None or recipient_row.role != "customer":
            raise APIError(404, "address_unknown", "No practice account uses that address. Add them as a friend first.")

        first, second = sorted((str(chosen.id), str(recipient_row.id)))
        locked = {
            str(row.id): row
            for row in db.execute(
                text("SELECT * FROM core.demo_accounts WHERE id IN (:a, :b) ORDER BY id FOR UPDATE"),
                {"a": first, "b": second},
            ).all()
        }
        payer = locked[str(chosen.id)]
        payee = locked[str(recipient_row.id)]
        if int(payer.balance_paise) < body.amount_paise:
            raise APIError(409, "insufficient", "Not enough simulated rupees in this account.")

        payment_id = str(uuid.uuid4())
        db.execute(
            text("UPDATE core.demo_accounts SET balance_paise = balance_paise - :amount WHERE id = :id"),
            {"amount": body.amount_paise, "id": payer.id},
        )
        db.execute(
            text("UPDATE core.demo_accounts SET balance_paise = balance_paise + :amount WHERE id = :id"),
            {"amount": body.amount_paise, "id": payee.id},
        )
        _mirror_primary(db, payer.user_id)
        _mirror_primary(db, payee.user_id)
        db.execute(
            text(
                """
                INSERT INTO core.demo_transfers (
                    id, payer_user_id, idempotency_key, request_fingerprint,
                    sender_vpa, recipient_vpa, sender_bank, recipient_bank,
                    amount_paise, status
                ) VALUES (
                    :id, :payer, :key, :fingerprint,
                    :sender_vpa, :recipient_vpa, :sender_bank, :recipient_bank,
                    :amount, 'COMPLETED'
                )
                """
            ),
            {
                "id": payment_id,
                "payer": user.id,
                "key": key,
                "fingerprint": fingerprint,
                "sender_vpa": payer.vpa,
                "recipient_vpa": payee.vpa,
                "sender_bank": payer.bank_name,
                "recipient_bank": payee.bank_name,
                "amount": body.amount_paise,
            },
        )
        db.commit()
        stored = _load_payment(db, payment_id)
    return _payment_row(stored)
