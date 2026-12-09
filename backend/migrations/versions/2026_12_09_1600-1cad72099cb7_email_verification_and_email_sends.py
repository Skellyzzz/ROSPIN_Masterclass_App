"""users.email_verified_at and email_sends"""
from alembic import op
import sqlalchemy as sa

revision = "1cad72099cb7"
down_revision = "03f5bdc70320"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("email_verified_at", sa.DateTime()))
    # Accounts made before confirmation existed count as confirmed, so nobody is locked out.
    op.execute("UPDATE users SET email_verified_at = (now() AT TIME ZONE 'utc')")
    op.create_table(
        "email_sends",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("email", sa.String(320), nullable=False),
        sa.Column("kind", sa.String(32), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_email_sends_email_kind_time", "email_sends", ["email", "kind", "created_at"])


def downgrade() -> None:
    op.drop_table("email_sends")
    op.drop_column("users", "email_verified_at")
