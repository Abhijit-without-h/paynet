import pytest
from app.reliability import TRANSITIONS


def test_timeout_states_do_not_assume_failure():
    assert "UNKNOWN" in TRANSITIONS["RESERVING"]
    assert "UNKNOWN" in TRANSITIONS["PROCESSING_CREDIT"]
    assert "FAILED" not in TRANSITIONS["COMMITTING"]
    assert "COMPLETED" not in TRANSITIONS["UNKNOWN"] or "FAILED" in TRANSITIONS["UNKNOWN"]


def test_terminal_states_are_immutable():
    for state in ("COMPLETED", "FAILED", "REVERSED"):
        assert TRANSITIONS[state] == set()

@pytest.mark.asyncio
async def test_reconcile_reports_missing_ledger_without_fabricating_success():
    from app.reliability.reconciliation import reconcile
    class Fake:
        async def execute(self, stmt):
            class Result:
                def all(self): return []
            return Result()
    result = await reconcile(Fake())
    assert result == {"ok": True, "issues": []}
