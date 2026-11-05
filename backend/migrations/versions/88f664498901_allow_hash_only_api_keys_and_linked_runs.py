
"""allow hash-only API keys and linked runs

Revision ID: 88f664498901
Revises: a01e5ccf78d9
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "88f664498901"
down_revision: Union[str, None] = "a01e5ccf78d9"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # New API keys will store only their hash, not the raw secret.
    # Existing key values remain untouched.
    op.alter_column(
        "api_keys",
        "key",
        existing_type=sa.String(length=255),
        nullable=True,
    )

    # New runs will reference API keys through api_key_id.
    # Existing run records and their legacy api_key values remain untouched.
    op.alter_column(
        "runs",
        "api_key",
        existing_type=sa.String(length=255),
        nullable=True,
    )


def downgrade() -> None:
    connection = op.get_bind()

    # Refuse downgrade if hash-only records or linked-only runs exist.
    # This prevents a downgrade from failing halfway through or losing data.
    null_api_keys = connection.execute(
        sa.text("SELECT COUNT(*) FROM api_keys WHERE key IS NULL")
    ).scalar_one()

    null_run_keys = connection.execute(
        sa.text("SELECT COUNT(*) FROM runs WHERE api_key IS NULL")
    ).scalar_one()

    if null_api_keys or null_run_keys:
        raise RuntimeError(
            "Cannot downgrade: hash-only API keys or linked-only runs exist."
        )

    op.alter_column(
        "runs",
        "api_key",
        existing_type=sa.String(length=255),
        nullable=False,
    )

    op.alter_column(
        "api_keys",
        "key",
        existing_type=sa.String(length=255),
        nullable=False,
    )
