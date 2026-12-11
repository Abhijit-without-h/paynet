import os
import sys
from pathlib import Path

os.environ["DATABASE_URL"] = "postgresql+psycopg://paynet:paynet@127.0.0.1:5432/paynet_test"
os.environ["PAYNET_SEED"] = "0"
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import threading
import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, text
from sqlalchemy.orm import Session as OrmSession

from app.core.errors import APIError
from app.db.session import SessionLocal, check_db
from app.identity.models import Bank, User, Vpa
from app.identity.router import VpaIn, create_vpa, resolve_for_switch
from app.identity import seed
from app.main import app


def _truncate() -> None:
    db = SessionLocal()
    try:
        db.execute(
            text(
                "TRUNCATE core.vpas, core.sessions, bank_a.accounts, bank_b.accounts, "
                "core.banks, core.users CASCADE"
            )
        )
        db.commit()
    finally:
        db.close()


@pytest.fixture(autouse=True)
def clean_identity():
    from app.core.limit import limiter

    limiter.reset()
    _truncate()
    yield
    limiter.reset()


def _insert_bank(code, display_name, suffix, schema, enabled=True) -> None:
    db = SessionLocal()
    try:
        db.add(
            Bank(
                code=code,
                display_name=display_name,
                vpa_suffix=suffix,
                schema_name=schema,
                enabled=enabled,
                sim_delay_ms=0,
                sim_mode="ok",
            )
        )
        db.commit()
    finally:
        db.close()


def _sim_banks() -> None:
    _insert_bank("HDFC_SIM", "HDFC Simulator", "hdfcsim", "bank_a")
    _insert_bank("SBI_SIM", "SBI Simulator", "sbisim", "bank_b")


def _register(client, username, display_name, password="secret-pass"):
    return client.post(
        "/api/v1/auth/register",
        json={"display_name": display_name, "username": username, "password": password},
    )


def _login(client, username, password="secret-pass"):
    return client.post(
        "/api/v1/auth/login", json={"username": username, "password": password}
    )


def test_health_and_ready(monkeypatch):
    def explode():
        raise RuntimeError("down")

    monkeypatch.setattr("app.main.check_db", explode)
    with TestClient(app) as client:
        health = client.get("/health")
        assert health.status_code == 200
        assert health.json() == {"status": "ok"}

        monkeypatch.setattr("app.main.check_db", lambda: False)
        not_ready = client.get("/ready")
        assert not_ready.status_code == 503
        assert not_ready.json()["code"] == "not_ready"

        monkeypatch.setattr("app.main.check_db", check_db)
        ready = client.get("/ready")
        assert ready.status_code == 200
        assert ready.json() == {"status": "ready"}


def test_register_login_and_me():
    with TestClient(app) as client:
        created = _register(client, "Ada", "Ada Lovelace")
        assert created.status_code == 200
        body = created.json()
        assert set(body) == {"id", "username", "display_name", "role"}
        assert body["username"] == "ada"
        assert body["display_name"] == "Ada Lovelace"
        assert body["role"] == "customer"
        assert "password" not in body
        assert "paynet_session" not in created.headers.get("set-cookie", "")

        signed_in = _login(client, "Ada")
        assert signed_in.status_code == 200
        assert signed_in.json() == body
        assert "paynet_session" in signed_in.headers.get("set-cookie", "")
        assert client.cookies.get("paynet_session")

        me = client.get("/api/v1/users/me")
        assert me.status_code == 200
        assert me.json() == body
        assert "password" not in me.json()


def test_duplicate_username_is_conflict():
    with TestClient(app) as client:
        assert _register(client, "Ada", "Ada").status_code == 200
        again = _register(client, "ada", "Ada Two")
        assert again.status_code == 409
        assert again.json()["code"] == "conflict"


def test_bad_password_is_generic():
    with TestClient(app) as client:
        assert _register(client, "ada", "Ada").status_code == 200
        bad = _login(client, "ada", "wrong-password")
        missing = _login(client, "ghost", "wrong-password")
        assert bad.status_code == 401
        assert bad.json()["code"] == "unauthorized"
        assert bad.json()["message"] == "sign in failed"
        assert bad.json()["message"] == missing.json()["message"]
        assert bad.json()["code"] == missing.json()["code"]
        leaked = bad.text.lower()
        assert "password" not in leaked
        assert "username" not in leaked


def test_customer_creates_account_at_each_bank():
    _sim_banks()
    with TestClient(app) as client:
        assert _register(client, "ada", "Ada").status_code == 200
        assert _login(client, "ada").status_code == 200
        hdfc = client.post("/api/v1/accounts", json={"bank_code": "HDFC_SIM"})
        sbi = client.post("/api/v1/accounts", json={"bank_code": "SBI_SIM"})
        assert hdfc.status_code == 200
        assert sbi.status_code == 200
        assert hdfc.json()["bank_code"] == "HDFC_SIM"
        assert sbi.json()["bank_code"] == "SBI_SIM"
        assert hdfc.json()["balance_paise"] == 0
        assert type(hdfc.json()["balance_paise"]) is int
        assert type(sbi.json()["balance_paise"]) is int
        listed = client.get("/api/v1/accounts")
        assert listed.status_code == 200
        assert {row["bank_code"] for row in listed.json()} == {"HDFC_SIM", "SBI_SIM"}


def test_disabled_bank_rejects_account():
    _insert_bank("HDFC_SIM", "HDFC Simulator", "hdfcsim", "bank_a", enabled=False)
    with TestClient(app) as client:
        assert _register(client, "ada", "Ada").status_code == 200
        assert _login(client, "ada").status_code == 200
        denied = client.post("/api/v1/accounts", json={"bank_code": "HDFC_SIM"})
        assert denied.status_code == 409
        assert denied.json()["code"] == "bank_disabled"


def test_vpa_local_part_is_normalized():
    _sim_banks()
    with TestClient(app) as client:
        assert _register(client, "ada", "Ada").status_code == 200
        assert _login(client, "ada").status_code == 200
        account = client.post("/api/v1/accounts", json={"bank_code": "HDFC_SIM"})
        assert account.status_code == 200
        created = client.post(
            "/api/v1/vpas",
            json={"account_id": account.json()["id"], "local_part": "Abhi.User"},
        )
        assert created.status_code == 200
        assert created.json()["address"] == "abhi.user@hdfcsim"
        bad = client.post(
            "/api/v1/vpas",
            json={"account_id": account.json()["id"], "local_part": "nope!"},
        )
        assert bad.status_code == 422


def test_concurrent_vpa_registration_loses_on_unique_index(monkeypatch):
    _sim_banks()
    with TestClient(app) as client:
        assert _register(client, "ada", "Ada").status_code == 200
        assert _login(client, "ada").status_code == 200
        account = client.post("/api/v1/accounts", json={"bank_code": "HDFC_SIM"})
        assert account.status_code == 200
        account_id = uuid.UUID(account.json()["id"])
    db = SessionLocal()
    try:
        user_id = db.scalar(select(User.id).where(User.username == "ada"))
    finally:
        db.close()

    # Both calls pass the read and reach commit; the unique index rejects the loser.
    barrier = threading.Barrier(2, timeout=5)
    real_commit = OrmSession.commit

    def commit_together(self):
        barrier.wait()
        return real_commit(self)

    monkeypatch.setattr(OrmSession, "commit", commit_together)
    outcomes = []

    def attempt():
        session = SessionLocal()
        try:
            user = session.get(User, user_id)
            create_vpa(VpaIn(account_id=account_id, local_part="abhi.user"), user, session)
            outcomes.append((200, None))
        except APIError as exc:
            outcomes.append((exc.status_code, exc.code))
        finally:
            session.close()

    threads = [threading.Thread(target=attempt) for _ in range(2)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(10)
        assert not thread.is_alive()
    monkeypatch.setattr(OrmSession, "commit", real_commit)

    assert sorted(code for code, _reason in outcomes) == [200, 409]
    assert any(code == 409 and reason == "conflict" for code, reason in outcomes)
    db = SessionLocal()
    try:
        rows = list(db.scalars(select(Vpa).where(Vpa.account_id == account_id)))
        assert len(rows) == 1
        assert rows[0].status == "ACTIVE"
        assert rows[0].address == "abhi.user@hdfcsim"
    finally:
        db.close()


def test_resolve_returns_only_public_keys():
    _sim_banks()
    with TestClient(app) as client:
        assert _register(client, "ada", "Ada Lovelace").status_code == 200
        assert _login(client, "ada").status_code == 200
        account = client.post("/api/v1/accounts", json={"bank_code": "HDFC_SIM"})
        created = client.post(
            "/api/v1/vpas",
            json={"account_id": account.json()["id"], "local_part": "Ada.Pay"},
        )
        assert created.status_code == 200
        resolved = client.get("/api/v1/vpas/resolve/Ada.Pay@HDFCSIM")
        assert resolved.status_code == 200
        assert set(resolved.json()) == {"vpa", "display_name", "bank_display_name", "status"}
        assert resolved.json() == {
            "vpa": "ada.pay@hdfcsim",
            "display_name": "Ada Lovelace",
            "bank_display_name": "HDFC Simulator",
            "status": "ACTIVE",
        }


def test_deactivate_vpa_stays_resolvable_but_not_for_switch():
    _sim_banks()
    with TestClient(app) as client:
        assert _register(client, "ada", "Ada").status_code == 200
        assert _login(client, "ada").status_code == 200
        account = client.post("/api/v1/accounts", json={"bank_code": "SBI_SIM"})
        created = client.post(
            "/api/v1/vpas",
            json={"account_id": account.json()["id"], "local_part": "ada.pay"},
        )
        assert created.status_code == 200
        removed = client.delete(f"/api/v1/vpas/{created.json()['id']}")
        assert removed.status_code == 200
        assert removed.json()["status"] == "INACTIVE"
        resolved = client.get("/api/v1/vpas/resolve/ada.pay@sbisim")
        assert resolved.status_code == 200
        assert resolved.json()["status"] == "INACTIVE"
        assert set(resolved.json()) == {"vpa", "display_name", "bank_display_name", "status"}
    db = SessionLocal()
    try:
        assert resolve_for_switch(db, "ada.pay@sbisim") is None
        row = db.get(Vpa, uuid.UUID(created.json()["id"]))
        assert row is not None
        assert row.status == "INACTIVE"
    finally:
        db.close()


def test_other_user_cannot_list_or_deactivate_vpa():
    _sim_banks()
    with TestClient(app) as owner, TestClient(app) as other:
        assert _register(owner, "ada", "Ada").status_code == 200
        assert _login(owner, "ada").status_code == 200
        account = owner.post("/api/v1/accounts", json={"bank_code": "HDFC_SIM"})
        created = owner.post(
            "/api/v1/vpas",
            json={"account_id": account.json()["id"], "local_part": "ada.pay"},
        )
        assert created.status_code == 200
        assert _register(other, "bob", "Bob").status_code == 200
        assert _login(other, "bob").status_code == 200
        mine = other.get("/api/v1/vpas/me")
        assert mine.status_code == 200
        assert mine.json() == []
        denied = other.delete(f"/api/v1/vpas/{created.json()['id']}")
        assert denied.status_code == 404
        assert denied.json()["code"] == "not_found"
        still = owner.get("/api/v1/vpas/me")
        assert still.json()[0]["status"] == "ACTIVE"
        assert still.json()[0]["address"] == "ada.pay@hdfcsim"


def test_seeded_abhi_balance_is_int_paise():
    _truncate()
    seed.run()
    with TestClient(app) as client:
        signed_in = _login(client, "abhi", "demo-abhi")
        assert signed_in.status_code == 200
        listed = client.get("/api/v1/accounts")
        assert listed.status_code == 200
        assert len(listed.json()) == 1
        assert type(listed.json()[0]["balance_paise"]) is int
        balance = client.get(f"/api/v1/accounts/{listed.json()[0]['id']}/balance")
        assert balance.status_code == 200
        assert balance.json() == {"balance_paise": 5000000}
        assert type(balance.json()["balance_paise"]) is int


def test_admin_can_read_self_but_not_open_account():
    _truncate()
    seed.run()
    with TestClient(app) as client:
        signed_in = _login(client, "ops", "demo-ops")
        assert signed_in.status_code == 200
        me = client.get("/api/v1/users/me")
        assert me.status_code == 200
        assert me.json()["username"] == "ops"
        assert me.json()["role"] == "admin"
        assert me.json() == signed_in.json()
        denied = client.post("/api/v1/accounts", json={"bank_code": "HDFC_SIM"})
        assert denied.status_code == 403
        assert denied.json()["code"] == "forbidden"


def test_seed_vpas_resolve():
    _truncate()
    seed.run()
    with TestClient(app) as client:
        assert _login(client, "ops", "demo-ops").status_code == 200
        abhi = client.get("/api/v1/vpas/resolve/abhi@hdfcsim")
        rahul = client.get("/api/v1/vpas/resolve/rahul@sbisim")
        assert abhi.status_code == 200
        assert rahul.status_code == 200
        assert abhi.json() == {
            "vpa": "abhi@hdfcsim",
            "display_name": "Abhi",
            "bank_display_name": "HDFC Simulator",
            "status": "ACTIVE",
        }
        assert rahul.json() == {
            "vpa": "rahul@sbisim",
            "display_name": "Rahul",
            "bank_display_name": "SBI Simulator",
            "status": "ACTIVE",
        }
        db = SessionLocal()
        try:
            assert resolve_for_switch(db, "abhi@hdfcsim")["schema_name"] == "bank_a"
            assert resolve_for_switch(db, "rahul@sbisim")["schema_name"] == "bank_b"
        finally:
            db.close()
