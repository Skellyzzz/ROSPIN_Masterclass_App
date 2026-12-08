"""users.token_version and login_failures"""
from alembic import op
import sqlalchemy as sa

revision = "ed88a8382e05"
down_revision = "86af5cab1031"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("token_version", sa.Integer(), nullable=False, server_default=sa.text("0")))
    op.create_table(
        "login_failures",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("email", sa.String(320), nullable=False),
        sa.Column("ip", sa.String(64), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_login_failures_email_time", "login_failures", ["email", "created_at"])
    op.create_index("ix_login_failures_ip_time", "login_failures", ["ip", "created_at"])


def downgrade() -> None:
    op.drop_table("login_failures")
    op.drop_column("users", "token_version")
