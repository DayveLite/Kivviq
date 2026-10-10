"""Create missing user and API-key tables safely.

Revision ID: 3bc958c698c1
Revises: 67d2c14e7903
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "3bc958c698c1"
down_revision: Union[str, None] = "67d2c14e7903"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    tables = set(sa.inspect(bind).get_table_names(schema="public"))

    if "users" not in tables:
        op.create_table(
            "users",
            sa.Column(
                "id", postgresql.UUID(as_uuid=True),
                server_default=sa.text("gen_random_uuid()"),
                nullable=False,
            ),
            sa.Column("email", sa.String(255), nullable=False),
            sa.Column("password_hash", sa.String(255), nullable=False),
            sa.Column(
                "is_active", sa.Boolean(),
                server_default=sa.true(), nullable=False,
            ),
            sa.Column(
                "created_at", sa.DateTime(),
                server_default=sa.func.now(), nullable=False,
            ),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("email", name="users_email_key"),
        )

    tables = set(sa.inspect(bind).get_table_names(schema="public"))

    if "api_keys" not in tables:
        op.create_table(
            "api_keys",
            sa.Column(
                "id", postgresql.UUID(as_uuid=True),
                nullable=False,
            ),
            sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
            sa.Column("key", sa.String(255), nullable=False),
            sa.Column("name", sa.String(100), nullable=False),
            sa.Column(
                "is_active", sa.Boolean(),
                server_default=sa.true(), nullable=False,
            ),
            sa.Column(
                "created_at", sa.DateTime(),
                server_default=sa.func.now(), nullable=False,
            ),
            sa.Column("last_used_at", sa.DateTime(), nullable=True),
            sa.ForeignKeyConstraint(
                ["user_id"], ["users.id"], ondelete="CASCADE",
            ),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index(
            "ix_api_keys_user_id", "api_keys", ["user_id"], unique=False,
        )
        op.create_index(
            "ix_api_keys_key", "api_keys", ["key"], unique=True,
        )


def downgrade() -> None:
    # Preserve existing user records when reverting this migration.
    bind = op.get_bind()
    tables = set(sa.inspect(bind).get_table_names(schema="public"))

    if "api_keys" in tables:
        op.drop_table("api_keys")
