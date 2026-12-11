from sqlalchemy import select

from app.db.session import SessionLocal
from app.identity.models import ACCOUNT_MODELS, Bank, User, Vpa
from app.identity.passwords import hash_password

_BANKS = (
    ("HDFC_SIM", "HDFC Simulator", "hdfcsim", "bank_a"),
    ("SBI_SIM", "SBI Simulator", "sbisim", "bank_b"),
)
_CUSTOMERS = (
    ("abhi", "demo-abhi", "Abhi", "bank_a", 5000000, "abhi@hdfcsim"),
    ("rahul", "demo-rahul", "Rahul", "bank_b", 5000000, "rahul@sbisim"),
)


def run() -> None:
    db = SessionLocal()
    try:
        banks = {
            schema: _bank(db, code, name, suffix, schema) for code, name, suffix, schema in _BANKS
        }
        for username, password, display_name, schema, balance, address in _CUSTOMERS:
            user = _user(db, username, password, display_name, "customer")
            account = _account(db, ACCOUNT_MODELS[schema], user.id, balance)
            _vpa(db, user.id, banks[schema].id, account.id, address)
        _user(db, "ops", "demo-ops", "Ops", "admin")
        db.commit()
    finally:
        db.close()


def _bank(db, code, display_name, vpa_suffix, schema_name) -> Bank:
    bank = db.scalar(select(Bank).where(Bank.code == code))
    if bank is not None:
        return bank
    bank = Bank(
        code=code,
        display_name=display_name,
        vpa_suffix=vpa_suffix,
        schema_name=schema_name,
        enabled=True,
        sim_delay_ms=0,
        sim_mode="ok",
    )
    db.add(bank)
    db.flush()
    return bank


def _user(db, username, password, display_name, role) -> User:
    user = db.scalar(select(User).where(User.username == username))
    if user is not None:
        return user
    user = User(
        username=username,
        display_name=display_name,
        password_hash=hash_password(password),
        role=role,
    )
    db.add(user)
    db.flush()
    return user


def _account(db, model, user_id, balance):
    account = db.scalar(select(model).where(model.user_id == user_id))
    if account is not None:
        return account
    # ponytail: opening ledger row is payment's job; identity only stores balance_paise
    account = model(user_id=user_id, status="ACTIVE", balance_paise=balance)
    db.add(account)
    db.flush()
    return account


def _vpa(db, user_id, bank_id, account_id, address) -> None:
    if db.scalar(select(Vpa).where(Vpa.address == address)) is not None:
        return
    db.add(
        Vpa(
            user_id=user_id,
            bank_id=bank_id,
            account_id=account_id,
            address=address,
            status="ACTIVE",
        )
    )
