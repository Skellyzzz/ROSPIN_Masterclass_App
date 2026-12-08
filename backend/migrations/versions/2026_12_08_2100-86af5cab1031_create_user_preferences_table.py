"""create user_preferences table"""
from alembic import op
import sqlalchemy as sa

revision = "86af5cab1031"
down_revision = "f258dcce3b73"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "user_preferences",
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("level", sa.Text()),
        sa.Column("max_height_m", sa.Float()),
        sa.Column("max_walk_m", sa.Float()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("level IN ('beginner', 'intermediate', 'advanced')", name="level_known"),
        sa.CheckConstraint("max_height_m > 0", name="max_height_positive"),
        sa.CheckConstraint("max_walk_m >= 0", name="max_walk_not_negative"),
    )


def downgrade() -> None:
    op.drop_table("user_preferences")
