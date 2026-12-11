"""Two bearer tokens on one origin: Abhi sends, Rahul sees it, balances come back."""

import uuid

import pytest
from fastapi.testclient import TestClient

from app.main import app


@pytest.fixture(autouse=True)
def _reset_limit():
    from app.core.limit import limiter

    limiter.reset()
    yield
    limiter.reset()


def _login(client: TestClient, username: str, password: str) -> dict[str, str]:
    response = client.post(
        "/api/v1/auth/login",
        json={"username": username, "password": password},
    )
    assert response.status_code == 200, response.text
    token = response.json()["token"]
    return {"Authorization": f"Bearer {token}"}


def _balance(client: TestClient, headers: dict[str, str]) -> int:
    response = client.get("/api/v1/accounts", headers=headers)
    assert response.status_code == 200, response.text
    return response.json()["accounts"][0]["balance_paise"]


def _send(client: TestClient, headers: dict[str, str], recipient: str, amount: int):
    return client.post(
        "/api/v1/payments",
        headers={**headers, "Idempotency-Key": uuid.uuid4().hex},
        json={
            "recipient_vpa": recipient,
            "amount_paise": amount,
            "confirmation": "SIMULATE",
        },
    )


def test_two_tabs_keep_separate_sign_ins_and_see_the_transfer():
    client = TestClient(app)
    abhi = _login(client, "abhi", "demo-abhi")
    rahul = _login(client, "rahul", "demo-rahul")

    me_abhi = client.get("/api/v1/users/me", headers=abhi)
    me_rahul = client.get("/api/v1/users/me", headers=rahul)
    assert me_abhi.json()["username"] == "abhi"
    assert me_rahul.json()["username"] == "rahul"

    before_abhi = _balance(client, abhi)
    before_rahul = _balance(client, rahul)
    amount = 100

    try:
        paid = _send(client, abhi, "rahul@sbisim", amount)
        assert paid.status_code == 200, paid.text
        payment = paid.json()
        assert payment["status"] == "COMPLETED"
        assert payment["sender_vpa"] == "abhi@hdfcsim"
        assert payment["recipient_vpa"] == "rahul@sbisim"
        assert payment["amount_paise"] == amount

        listed = client.get("/api/v1/payments", headers=rahul)
        assert listed.status_code == 200, listed.text
        assert any(row["id"] == payment["id"] for row in listed.json()["payments"])
        assert _balance(client, abhi) == before_abhi - amount
        assert _balance(client, rahul) == before_rahul + amount
    finally:
        delta = before_abhi - _balance(client, abhi)
        if delta > 0:
            back = _send(client, rahul, "abhi@hdfcsim", delta)
            assert back.status_code == 200, back.text
        elif delta < 0:
            back = _send(client, abhi, "rahul@sbisim", -delta)
            assert back.status_code == 200, back.text

    assert _balance(client, abhi) == before_abhi
    assert _balance(client, rahul) == before_rahul


def test_open_bank_deposit_and_save_a_friend():
    client = TestClient(app)
    abhi = _login(client, "abhi", "demo-abhi")
    codes = {bank["code"] for bank in client.get("/api/v1/banks", headers=abhi).json()["banks"]}
    assert {"HDFC_SIM", "SBI_SIM", "ICICI_SIM", "AXIS_SIM", "KOTAK_SIM"} <= codes

    opened = client.post("/api/v1/accounts", headers=abhi, json={"bank_code": "ICICI_SIM"})
    accounts = client.get("/api/v1/accounts", headers=abhi).json()["accounts"]
    icici = next(row for row in accounts if row["bank_code"] == "ICICI_SIM")
    if opened.status_code == 409:
        assert icici["id"]
    else:
        assert opened.status_code == 200, opened.text
        assert opened.json()["id"] == icici["id"]
        assert opened.json()["vpa"].endswith("@icicisim")

    before = icici["balance_paise"]
    added = client.post(
        f"/api/v1/accounts/{icici['id']}/deposit",
        headers=abhi,
        json={"amount_paise": 25_000},
    )
    assert added.status_code == 200, added.text
    assert added.json()["balance_paise"] == before + 25_000

    friend = client.post("/api/v1/friends", headers=abhi, json={"vpa": "meera@axissim"})
    assert friend.status_code == 200, friend.text
    assert friend.json()["vpa"] == "meera@axissim"
    assert friend.json()["bank_display_name"] == "Axis Simulator"
    again = client.post("/api/v1/friends", headers=abhi, json={"vpa": "meera@axissim"})
    assert again.status_code == 200, again.text
    saved = client.get("/api/v1/friends", headers=abhi).json()["friends"]
    assert any(row["vpa"] == "meera@axissim" for row in saved)

    paid = client.post(
        "/api/v1/payments",
        headers={**abhi, "Idempotency-Key": uuid.uuid4().hex},
        json={
            "recipient_vpa": "meera@axissim",
            "amount_paise": 100,
            "confirmation": "SIMULATE",
            "account_id": icici["id"],
        },
    )
    assert paid.status_code == 200, paid.text
    assert paid.json()["recipient_vpa"] == "meera@axissim"
    assert paid.json()["sender_vpa"].endswith("@icicisim")
    after = next(
        row["balance_paise"]
        for row in client.get("/api/v1/accounts", headers=abhi).json()["accounts"]
        if row["id"] == icici["id"]
    )
    assert after == before + 25_000 - 100
