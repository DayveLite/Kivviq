
"""secure API keys and link runs to keys

Revision ID: a01e5ccf78d9
Revises: 051b31831b07
"""

import hashlib

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "a01e5ccf78d9"
down_revision = "051b31831b07"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Add secure API-key metadata.
    op.add_column(
        "api_keys",
        sa.Column("key_hash", sa.String(64), nullable=True),
    )
    op.add_column(
        "api_keys",
        sa.Column("key_prefix", sa.String(12), nullable=True),
    )

    # Add the relationship to runs.
    # Nullable preserves historical runs created with test keys.
    op.add_column(
        "runs",
        sa.Column(
            "api_key_id",
            postgresql.UUID(as_uuid=True),
            nullable=True,
        ),
    )

    connection = op.get_bind()

    # Hash existing registered API keys.
    api_keys = connection.execute(
        sa.text("SELECT id, key FROM api_keys")
    ).fetchall()

    for record in api_keys:
        if not record.key:
            raise RuntimeError(
                f"API key record {record.id} has an empty key."
            )

        key_hash = hashlib.sha256(
            record.key.encode("utf-8")
        ).hexdigest()

        connection.execute(
            sa.text("""
                UPDATE api_keys
                SET key_hash = :key_hash,
                    key_prefix = :key_prefix
                WHERE id = :key_id
            """),
            {
                "key_hash": key_hash,
                "key_prefix": record.key[:12],
                "key_id": record.id,
            },
        )

    # Link historical runs only when an exact match exists.
    # Unmatched historical runs remain preserved with NULL api_key_id.
    connection.execute(
        sa.text("""
            UPDATE runs
            SET api_key_id = api_keys.id
            FROM api_keys
            WHERE runs.api_key = api_keys.key
        """)
    )

    # Enforce required metadata for registered API keys.
    op.alter_column(
        "api_keys",
        "key_hash",
        existing_type=sa.String(64),
        nullable=False,
    )
    op.alter_column(
        "api_keys",
        "key_prefix",
        existing_type=sa.String(12),
        nullable=False,
    )

    op.create_index(
        "ix_api_keys_key_hash",
        "api_keys",
        ["key_hash"],
        unique=True,
    )

    op.create_index(
        "ix_runs_api_key_id",
        "runs",
        ["api_key_id"],
    )

    op.create_foreign_key(
        "fk_runs_api_key_id_api_keys",
        "runs",
        "api_keys",
        ["api_key_id"],
        ["id"],
        ondelete="RESTRICT",
    )


def downgrade() -> None:
    op.drop_constraint(
        "fk_runs_api_key_id_api_keys",
        "runs",
        type_="foreignkey",
    )

    op.drop_index("ix_runs_api_key_id", table_name="runs")
    op.drop_index("ix_api_keys_key_hash", table_name="api_keys")

    op.drop_column("runs", "api_key_id")
    op.drop_column("api_keys", "key_prefix")
    op.drop_column("api_keys", "key_hash")
