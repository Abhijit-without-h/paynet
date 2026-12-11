"""Payment and reliability tables."""
from alembic import op
import sqlalchemy as sa
from app.db.base import Base  # noqa: F401

revision = "0002_payments"
down_revision = "0001_foundation"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table("payments",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("payer_user_id", sa.Uuid(), nullable=False),
        sa.Column("idempotency_key", sa.String(255), nullable=False),
        sa.Column("request_fingerprint", sa.String(64), nullable=False),
        sa.Column("amount_paise", sa.BigInteger(), nullable=False),
        sa.Column("status", sa.String(24), nullable=False),
        sa.Column("sender_vpa", sa.String(255), nullable=False), sa.Column("recipient_vpa", sa.String(255), nullable=False),
        sa.Column("sender_account_id", sa.Uuid(), nullable=False), sa.Column("recipient_account_id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("payer_user_id", "idempotency_key", name="uq_payment_payer_idempotency"), schema="core")
    op.create_table("payment_transitions", sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("payment_id", sa.Uuid(), nullable=False), sa.Column("from_status", sa.String(24), nullable=False),
        sa.Column("to_status", sa.String(24), nullable=False), sa.Column("actor", sa.String(80), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False, server_default=""), sa.Column("at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False), schema="core")
    op.create_table("outbox", sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True), sa.Column("event_type", sa.String(80), nullable=False), sa.Column("payload", sa.JSON(), nullable=False), sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False), sa.Column("drained_at", sa.DateTime(timezone=True)), schema="core")
    op.create_table("audit_events", sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True), sa.Column("payment_id", sa.Uuid()), sa.Column("event", sa.String(100), nullable=False), sa.Column("detail", sa.JSON(), nullable=False), sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False), schema="core")
    for schema in ("bank_a", "bank_b"):
        op.create_table("reservations", sa.Column("transaction_id", sa.Uuid(), primary_key=True), sa.Column("account_id", sa.Uuid(), nullable=False), sa.Column("amount_paise", sa.BigInteger(), nullable=False), sa.Column("status", sa.String(30), nullable=False), schema=schema)
        op.create_table("operations", sa.Column("transaction_id", sa.Uuid(), primary_key=True), sa.Column("operation_type", sa.String(40), primary_key=True), sa.Column("result", sa.String(20), nullable=False), schema=schema)
        op.create_table("ledger_entries", sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True), sa.Column("transaction_id", sa.Uuid(), nullable=False), sa.Column("account_id", sa.Uuid(), nullable=False), sa.Column("operation_type", sa.String(40), nullable=False), sa.Column("direction", sa.String(10), nullable=False), sa.Column("amount_paise", sa.BigInteger(), nullable=False), schema=schema)
        op.create_index(f"uq_{schema}_ledger_op", "ledger_entries", ["transaction_id", "operation_type"], unique=True, schema=schema)


def downgrade():
    for schema in ("bank_a", "bank_b"):
        op.drop_table("ledger_entries", schema=schema); op.drop_table("operations", schema=schema); op.drop_table("reservations", schema=schema)
    for table in ("audit_events", "outbox", "payment_transitions", "payments"):
        op.drop_table(table, schema="core")
