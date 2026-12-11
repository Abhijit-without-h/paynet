"""Foundation schemas. Identity tables are added in this revision."""

import sqlalchemy as sa
from alembic import op

revision = "0001_foundation"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    # identity tables are added in this revision
    op.execute("CREATE SCHEMA IF NOT EXISTS core")
    op.execute("CREATE SCHEMA IF NOT EXISTS bank_a")
    op.execute("CREATE SCHEMA IF NOT EXISTS bank_b")
    op.create_table(
        "users",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("username", sa.String(32), nullable=False, unique=True),
        sa.Column("display_name", sa.String(120), nullable=False),
        sa.Column("password_hash", sa.String(256), nullable=False),
        sa.Column("role", sa.String(16), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("role IN ('customer', 'admin')", name="ck_users_role"),
        schema="core",
    )
    op.create_table(
        "sessions",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("core.users.id"), nullable=False),
        sa.Column("token_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        schema="core",
    )
    op.create_table(
        "banks",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("code", sa.String(32), nullable=False, unique=True),
        sa.Column("display_name", sa.String(120), nullable=False),
        sa.Column("vpa_suffix", sa.String(32), nullable=False, unique=True),
        sa.Column("schema_name", sa.String(32), nullable=False),
        sa.Column("enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("sim_delay_ms", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("sim_mode", sa.String(32), nullable=False, server_default=sa.text("'ok'")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "sim_mode IN ('ok', 'reject', 'timeout_before', 'timeout_after', 'unavailable')",
            name="ck_banks_sim_mode",
        ),
        schema="core",
    )
    for schema, status_ck, balance_ck in (
        ("bank_a", "ck_bank_a_accounts_status", "ck_bank_a_accounts_balance"),
        ("bank_b", "ck_bank_b_accounts_status", "ck_bank_b_accounts_balance"),
    ):
        op.create_table(
            "accounts",
            sa.Column("id", sa.Uuid(), primary_key=True),
            sa.Column("user_id", sa.Uuid(), sa.ForeignKey("core.users.id"), nullable=False),
            sa.Column("status", sa.String(16), nullable=False, server_default=sa.text("'ACTIVE'")),
            sa.Column("balance_paise", sa.BigInteger(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.CheckConstraint("status IN ('ACTIVE', 'BLOCKED')", name=status_ck),
            sa.CheckConstraint("balance_paise >= 0", name=balance_ck),
            schema=schema,
        )
    op.create_table(
        "vpas",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("core.users.id"), nullable=False),
        sa.Column("bank_id", sa.Uuid(), sa.ForeignKey("core.banks.id"), nullable=False),
        sa.Column("account_id", sa.Uuid(), nullable=False),
        sa.Column("address", sa.String(80), nullable=False, unique=True),
        sa.Column("status", sa.String(16), nullable=False),
        sa.CheckConstraint("status IN ('ACTIVE', 'INACTIVE')", name="ck_vpas_status"),
        schema="core",
    )
    op.create_index(
        "uq_one_active_vpa_per_account",
        "vpas",
        ["bank_id", "account_id"],
        unique=True,
        schema="core",
        postgresql_where=sa.text("status = 'ACTIVE'"),
    )


def downgrade() -> None:
    op.drop_table("vpas", schema="core")
    op.drop_table("sessions", schema="core")
    op.drop_table("accounts", schema="bank_a")
    op.drop_table("accounts", schema="bank_b")
    op.drop_table("banks", schema="core")
    op.drop_table("users", schema="core")
    op.execute("DROP SCHEMA IF EXISTS bank_b CASCADE")
    op.execute("DROP SCHEMA IF EXISTS bank_a CASCADE")
    op.execute("DROP SCHEMA IF EXISTS core CASCADE")
