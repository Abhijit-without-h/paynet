"""Canonical payment state transitions and reliability helpers."""
from sqlalchemy import text

TRANSITIONS = {
    "INITIATED": {"VALIDATING"}, "VALIDATING": {"RESERVING", "FAILED"},
    "RESERVING": {"PROCESSING_CREDIT", "FAILED", "UNKNOWN"},
    "PROCESSING_CREDIT": {"COMMITTING", "FAILED", "UNKNOWN"},
    "COMMITTING": {"COMPLETED", "UNKNOWN"},
    "UNKNOWN": {"COMPLETED", "FAILED", "COMPENSATING"},
    "PENDING": {"COMPLETED", "FAILED", "UNKNOWN"},
    "COMPENSATING": {"REVERSED", "UNKNOWN"},
    "COMPLETED": set(), "FAILED": set(), "REVERSED": set(),
}

async def transition(session, payment_id, target, actor="system", reason=""):
    """Persist one allowed transition; caller owns transaction boundaries."""
    row = (await session.execute(text("SELECT status FROM core.payments WHERE id=:id FOR UPDATE"), {"id": payment_id})).first()
    if row is None:
        raise LookupError("payment not found")
    source = row[0]
    if target not in TRANSITIONS.get(source, set()):
        raise ValueError(f"invalid payment transition: {source} -> {target}")
    await session.execute(text("UPDATE core.payments SET status=:to, updated_at=now() WHERE id=:id"), {"to": target, "id": payment_id})
    await session.execute(text("INSERT INTO core.payment_transitions(payment_id, from_status, to_status, actor, reason) VALUES (:id,:src,:dst,:actor,:reason)"),
                          {"id": payment_id, "src": source, "dst": target, "actor": actor, "reason": reason})
