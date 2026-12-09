"""users: google_sub, and password_hash optional (accounts made with Google sign-in)"""
from alembic import op
import sqlalchemy as sa

revision = "03f5bdc70320"
down_revision = "ed88a8382e05"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("google_sub", sa.String(255)))
    op.create_unique_constraint("users_google_sub_key", "users", ["google_sub"])
    op.alter_column("users", "password_hash", existing_type=sa.String(255), nullable=True)


def downgrade() -> None:
    # Accounts without a password cannot go back to the old table: remove them first.
    op.execute("DELETE FROM users WHERE password_hash IS NULL")
    op.alter_column("users", "password_hash", existing_type=sa.String(255), nullable=False)
    op.drop_constraint("users_google_sub_key", "users", type_="unique")
    op.drop_column("users", "google_sub")
