import hashlib
import re
import secrets
import uuid
from datetime import timedelta

from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, field_validator
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import APIError
from app.db.base import utcnow
from app.db.session import get_db
from app.identity.models import ACCOUNT_MODELS, AuthSession, Bank, User, Vpa
from app.identity.passwords import DUMMY_HASH, hash_password, verify_password

router = APIRouter(prefix="/api/v1")

_USERNAME = re.compile(r"^[a-z0-9]{2,32}$")
_LOCAL = re.compile(r"^[a-z0-9][a-z0-9._]{0,30}[a-z0-9]$")


class RegisterIn(BaseModel):
    display_name: str
    username: str
    password: str

    @field_validator("username")
    @classmethod
    def username_ok(cls, value: str) -> str:
        value = value.strip().lower()
        if _USERNAME.fullmatch(value) is None:
            raise ValueError("invalid username")
        return value

    @field_validator("display_name")
    @classmethod
    def display_name_ok(cls, value: str) -> str:
        value = value.strip()
        if not 1 <= len(value) <= 120:
            raise ValueError("invalid display name")
        return value


class LoginIn(BaseModel):
    username: str
    password: str


class AccountIn(BaseModel):
    bank_code: str


class VpaIn(BaseModel):
    account_id: uuid.UUID
    local_part: str

    @field_validator("local_part")
    @classmethod
    def local_part_ok(cls, value: str) -> str:
        value = value.strip().lower()
        if _LOCAL.fullmatch(value) is None:
            raise ValueError("invalid payment address")
        return value


def _user_out(user: User) -> dict:
    return {
        "id": user.id,
        "username": user.username,
        "display_name": user.display_name,
        "role": user.role,
    }


def _account_out(account, bank: Bank) -> dict:
    return {
        "id": account.id,
        "status": account.status,
        "bank_id": bank.id,
        "bank_code": bank.code,
        "bank_name": bank.display_name,
        "balance_paise": int(account.balance_paise),
    }


def _vpa_out(vpa: Vpa, bank: Bank) -> dict:
    return {
        "id": vpa.id,
        "address": vpa.address,
        "status": vpa.status,
        "account_id": vpa.account_id,
        "bank_id": vpa.bank_id,
        "bank_name": bank.display_name,
    }


def _commit(db: Session, message: str) -> None:
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise APIError(409, "conflict", message) from None


def _bank_for_schema(db: Session, schema_name: str) -> Bank | None:
    return db.scalar(select(Bank).where(Bank.schema_name == schema_name))


def _owned_account(db: Session, user: User, account_id: uuid.UUID):
    for schema_name, model in ACCOUNT_MODELS.items():
        account = db.get(model, account_id)
        if account is None:
            continue
        bank = _bank_for_schema(db, schema_name)
        if account.user_id != user.id or bank is None:
            break
        return account, bank
    raise APIError(404, "not_found", "not found")


def _accounts_for(db: Session, user_id: uuid.UUID) -> list[dict]:
    rows: list[dict] = []
    for schema_name, model in ACCOUNT_MODELS.items():
        bank = _bank_for_schema(db, schema_name)
        if bank is None:
            continue
        found = db.scalars(
            select(model).where(model.user_id == user_id).order_by(model.created_at, model.id)
        )
        rows.extend(_account_out(account, bank) for account in found)
    return rows


def current_user(request: Request, db: Session = Depends(get_db)) -> User:
    token = request.cookies.get(settings.cookie_name)
    if not token:
        raise APIError(401, "unauthorized", "sign in failed")
    digest = hashlib.sha256(token.encode()).hexdigest()
    row = db.scalar(
        select(AuthSession).where(
            AuthSession.token_hash == digest,
            AuthSession.expires_at > utcnow(),
        )
    )
    user = db.get(User, row.user_id) if row is not None else None
    if user is None:
        raise APIError(401, "unauthorized", "sign in failed")
    return user


def customer(user: User = Depends(current_user)) -> User:
    if user.role != "customer":
        raise APIError(403, "forbidden", "forbidden")
    return user


def resolve_for_switch(db: Session, address: str) -> dict | None:
    row = db.scalar(select(Vpa).where(Vpa.address == address.strip().lower()))
    if row is None or row.status != "ACTIVE":
        return None
    bank = db.get(Bank, row.bank_id)
    if bank is None:
        return None
    return {
        "account_id": row.account_id,
        "user_id": row.user_id,
        "bank_id": row.bank_id,
        "schema_name": bank.schema_name,
        "address": row.address,
    }


def _set_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        settings.cookie_name,
        token,
        max_age=settings.session_ttl_seconds,
        path="/",
        httponly=True,
        samesite="lax",
    )


@router.post("/auth/register")
def register(body: RegisterIn, db: Session = Depends(get_db)):
    if not 8 <= len(body.password) <= 128:
        raise APIError(422, "validation_error", "invalid request")
    user = User(
        username=body.username,
        display_name=body.display_name,
        password_hash=hash_password(body.password),
        role="customer",
    )
    db.add(user)
    _commit(db, "username is taken")
    return _user_out(user)


@router.post("/auth/login")
def login(body: LoginIn, response: Response, db: Session = Depends(get_db)):
    username = body.username.strip().lower()
    user = None
    if _USERNAME.fullmatch(username) is not None:
        user = db.scalar(select(User).where(User.username == username))
    password = body.password if len(body.password) <= 128 else ""
    ok = verify_password(password, user.password_hash if user is not None else DUMMY_HASH)
    if user is None or not ok:
        raise APIError(401, "unauthorized", "sign in failed")
    token = secrets.token_urlsafe(32)
    db.add(
        AuthSession(
            user_id=user.id,
            token_hash=hashlib.sha256(token.encode()).hexdigest(),
            expires_at=utcnow() + timedelta(seconds=settings.session_ttl_seconds),
        )
    )
    db.commit()
    _set_cookie(response, token)
    return _user_out(user)


@router.get("/users/me")
def me(user: User = Depends(current_user)):
    return _user_out(user)


@router.get("/banks")
def list_banks(_user: User = Depends(current_user), db: Session = Depends(get_db)):
    banks = db.scalars(select(Bank).where(Bank.enabled.is_(True)).order_by(Bank.code))
    return [
        {
            "id": bank.id,
            "code": bank.code,
            "display_name": bank.display_name,
            "vpa_suffix": bank.vpa_suffix,
            "enabled": bank.enabled,
            "sim_delay_ms": bank.sim_delay_ms,
            "sim_mode": bank.sim_mode,
        }
        for bank in banks
    ]


@router.post("/accounts")
def create_account(body: AccountIn, user: User = Depends(customer), db: Session = Depends(get_db)):
    bank = db.scalar(select(Bank).where(Bank.code == body.bank_code.strip()))
    if bank is None:
        raise APIError(404, "not_found", "not found")
    if not bank.enabled:
        raise APIError(409, "bank_disabled", "bank is disabled")
    model = ACCOUNT_MODELS.get(bank.schema_name)
    if model is None:
        raise APIError(404, "not_found", "not found")
    account = model(user_id=user.id, status="ACTIVE", balance_paise=0)
    db.add(account)
    db.commit()
    return _account_out(account, bank)


@router.get("/accounts")
def list_accounts(user: User = Depends(customer), db: Session = Depends(get_db)):
    return _accounts_for(db, user.id)


@router.get("/accounts/{account_id}/balance")
def account_balance(
    account_id: uuid.UUID, user: User = Depends(customer), db: Session = Depends(get_db)
):
    account, _bank = _owned_account(db, user, account_id)
    return {"balance_paise": int(account.balance_paise)}


@router.post("/vpas")
def create_vpa(body: VpaIn, user: User = Depends(customer), db: Session = Depends(get_db)):
    _account, bank = _owned_account(db, user, body.account_id)
    vpa = Vpa(
        user_id=user.id,
        bank_id=bank.id,
        account_id=body.account_id,
        address=f"{body.local_part}@{bank.vpa_suffix.strip().lower()}",
        status="ACTIVE",
    )
    db.add(vpa)
    _commit(db, "payment address is already in use")
    return _vpa_out(vpa, bank)


@router.get("/vpas/me")
def my_vpas(user: User = Depends(customer), db: Session = Depends(get_db)):
    rows = db.scalars(select(Vpa).where(Vpa.user_id == user.id).order_by(Vpa.address))
    out = []
    for vpa in rows:
        bank = db.get(Bank, vpa.bank_id)
        if bank is not None:
            out.append(_vpa_out(vpa, bank))
    return out


@router.get("/vpas/resolve/{address:path}")
def resolve_vpa(address: str, _user: User = Depends(current_user), db: Session = Depends(get_db)):
    row = db.scalar(select(Vpa).where(Vpa.address == address.strip().lower()))
    if row is None:
        raise APIError(404, "not_found", "not found")
    owner = db.get(User, row.user_id)
    bank = db.get(Bank, row.bank_id)
    if owner is None or bank is None:
        raise APIError(404, "not_found", "not found")
    return {
        "vpa": row.address,
        "display_name": owner.display_name,
        "bank_display_name": bank.display_name,
        "status": row.status,
    }


@router.delete("/vpas/{vpa_id}")
def deactivate_vpa(vpa_id: uuid.UUID, user: User = Depends(customer), db: Session = Depends(get_db)):
    vpa = db.get(Vpa, vpa_id)
    if vpa is None or vpa.user_id != user.id:
        raise APIError(404, "not_found", "not found")
    vpa.status = "INACTIVE"
    db.commit()
    bank = db.get(Bank, vpa.bank_id)
    if bank is None:
        raise APIError(404, "not_found", "not found")
    return _vpa_out(vpa, bank)
