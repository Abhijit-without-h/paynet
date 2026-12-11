from __future__ import annotations

import asyncio
from dataclasses import dataclass
from enum import StrEnum
from typing import Protocol
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession


class OperationState(StrEnum):
    APPLIED = "APPLIED"
    REJECTED = "REJECTED"
    NOT_APPLIED = "NOT_APPLIED"
    UNKNOWN = "UNKNOWN"
    UNAVAILABLE = "UNAVAILABLE"


@dataclass(frozen=True)
class BankOperationResult:
    operation_type: str
    state: OperationState
    detail: str = ""


@dataclass(frozen=True)
class ResolvedAccount:
    account_id: UUID
    user_id: UUID
    bank_id: UUID
    schema_name: str
    status: str


class BankAdapter(Protocol):
    async def reserve_debit(self, transaction_id: UUID, account_ref: UUID, amount_paise: int) -> BankOperationResult: ...
    async def prepare_credit(self, transaction_id: UUID, account_ref: UUID, amount_paise: int) -> BankOperationResult: ...
    async def commit_debit(self, transaction_id: UUID) -> BankOperationResult: ...
    async def commit_credit(self, transaction_id: UUID) -> BankOperationResult: ...
    async def release_reservation(self, transaction_id: UUID) -> BankOperationResult: ...
    async def get_operation_status(self, transaction_id: UUID, operation_type: str) -> BankOperationResult: ...


class PostgresBankAdapter:
    """Bank-local operations; schema is validated and fixed by each concrete adapter."""

    schema: str

    def __init__(self, session: AsyncSession, sim_mode: str = "ok", sim_delay_ms: int = 0):
        self.session = session
        self.sim_mode = sim_mode
        self.sim_delay_ms = sim_delay_ms

    async def _before(self) -> BankOperationResult | None:
        # Delay is outside SQL statements/row locks.
        if self.sim_delay_ms:
            await asyncio.sleep(self.sim_delay_ms / 1000)
        if self.sim_mode == "unavailable":
            return BankOperationResult("", OperationState.UNAVAILABLE)
        if self.sim_mode == "reject":
            return BankOperationResult("", OperationState.REJECTED)
        if self.sim_mode == "timeout_before":
            return BankOperationResult("", OperationState.UNKNOWN, "timeout before apply")
        return None

    async def _operation(self, tx: UUID, kind: str, account: UUID | None = None, amount: int | None = None) -> BankOperationResult:
        prior = await self.get_operation_status(tx, kind)
        if prior.state != OperationState.NOT_APPLIED:
            return prior
        early = await self._before()
        if early:
            return BankOperationResult(kind, early.state, early.detail)
        table = f"{self.schema}.operations"
        # The DB unique constraint is the authority. The adapter transaction must
        # atomically record the result alongside its account/reservation mutation.
        if kind == "RESERVE_DEBIT":
            result = await self.session.execute(text(f"""
                UPDATE {self.schema}.accounts SET balance_paise = balance_paise - :amount
                WHERE id = :account AND status = 'ACTIVE' AND balance_paise >= :amount
                RETURNING id
            """), {"amount": amount, "account": account})
            if result.first() is None:
                return BankOperationResult(kind, OperationState.REJECTED, "insufficient balance or inactive account")
            await self.session.execute(text(f"""INSERT INTO {self.schema}.reservations
                (transaction_id, account_id, amount_paise, status) VALUES (:tx,:account,:amount,'RESERVED')"""),
                {"tx": tx, "account": account, "amount": amount})
        elif kind == "PREPARE_CREDIT":
            await self.session.execute(text(f"""INSERT INTO {self.schema}.reservations
                (transaction_id, account_id, amount_paise, status) VALUES (:tx,:account,:amount,'CREDIT_PREPARED')"""),
                {"tx": tx, "account": account, "amount": amount})
        elif kind == "COMMIT_DEBIT":
            await self.session.execute(text(f"""UPDATE {self.schema}.reservations SET status='DEBIT_COMMITTED'
                WHERE transaction_id=:tx AND status='RESERVED'"""), {"tx": tx})
            await self._ledger(tx, kind, "DEBIT")
        elif kind == "COMMIT_CREDIT":
            # Separate bank-specific SQL avoids a shared account-update function.
            await self.session.execute(text(f"""UPDATE {self.schema}.accounts a SET balance_paise = a.balance_paise + r.amount_paise
                FROM {self.schema}.reservations r WHERE r.transaction_id=:tx AND r.account_id=a.id
                AND r.status='CREDIT_PREPARED'"""), {"tx": tx})
            await self.session.execute(text(f"""UPDATE {self.schema}.reservations SET status='CREDIT_COMMITTED'
                WHERE transaction_id=:tx AND status='CREDIT_PREPARED'"""), {"tx": tx})
            await self._ledger(tx, kind, "CREDIT")
        elif kind == "RELEASE_RESERVATION":
            await self.session.execute(text(f"""UPDATE {self.schema}.accounts a SET balance_paise=a.balance_paise+r.amount_paise
                FROM {self.schema}.reservations r WHERE r.transaction_id=:tx AND r.account_id=a.id AND r.status='RESERVED'"""), {"tx": tx})
            await self.session.execute(text(f"""UPDATE {self.schema}.reservations SET status='RELEASED'
                WHERE transaction_id=:tx AND status='RESERVED'"""), {"tx": tx})
        else:
            raise ValueError(f"unsupported operation: {kind}")
        state = OperationState.APPLIED
        if self.sim_mode == "timeout_after":
            state = OperationState.UNKNOWN
        await self.session.execute(text(f"INSERT INTO {table} (transaction_id, operation_type, result) VALUES (:tx,:kind,:result) ON CONFLICT (transaction_id, operation_type) DO NOTHING"),
                                   {"tx": tx, "kind": kind, "result": state.value})
        return BankOperationResult(kind, state, "timeout after apply" if state == OperationState.UNKNOWN else "")

    async def _ledger(self, tx: UUID, operation: str, direction: str) -> None:
        await self.session.execute(text(f"""INSERT INTO {self.schema}.ledger_entries
            (transaction_id, account_id, operation_type, direction, amount_paise)
            SELECT :tx, account_id, :operation, :direction, amount_paise FROM {self.schema}.reservations
            WHERE transaction_id=:tx ON CONFLICT DO NOTHING"""),
            {"tx": tx, "operation": operation, "direction": direction})

    async def reserve_debit(self, transaction_id: UUID, account_ref: UUID, amount_paise: int) -> BankOperationResult:
        return await self._operation(transaction_id, "RESERVE_DEBIT", account_ref, amount_paise)

    async def prepare_credit(self, transaction_id: UUID, account_ref: UUID, amount_paise: int) -> BankOperationResult:
        return await self._operation(transaction_id, "PREPARE_CREDIT", account_ref, amount_paise)

    async def commit_debit(self, transaction_id: UUID) -> BankOperationResult:
        return await self._operation(transaction_id, "COMMIT_DEBIT")

    async def commit_credit(self, transaction_id: UUID) -> BankOperationResult:
        return await self._operation(transaction_id, "COMMIT_CREDIT")

    async def release_reservation(self, transaction_id: UUID) -> BankOperationResult:
        return await self._operation(transaction_id, "RELEASE_RESERVATION")

    async def get_operation_status(self, transaction_id: UUID, operation_type: str) -> BankOperationResult:
        row = (await self.session.execute(text(f"SELECT result FROM {self.schema}.operations WHERE transaction_id=:tx AND operation_type=:kind"),
                                          {"tx": transaction_id, "kind": operation_type})).first()
        if row is None:
            return BankOperationResult(operation_type, OperationState.NOT_APPLIED)
        return BankOperationResult(operation_type, OperationState(row[0]))


class HDFCAdapter(PostgresBankAdapter):
    schema = "bank_a"


class SBIAdapter(PostgresBankAdapter):
    schema = "bank_b"
