"""Clear legacy plaintext API keys.

Revision ID: 1fb5698960f3
Revises: 88f664498901
"""

import hashlib

from alembic import op
import sqlalchemy as sa


revision = "1fb5698960f3"
down_revision = "88f664498901"
branch_labels = None
depends_on = None


def upgrade() -> None:
    connection = op.get_bind()

    # Verify every existing plaintext API key before clearing it.
    records = connection.execute(
        sa.text("""
            SELECT id, key, key_hash
            FROM api_keys
            WHERE key IS NOT NULL
        """)
    ).fetchall()

    for record in records:
        if not record.key_hash:
            raise RuntimeError(
                f"API key {record.id} has no hash. Cleanup aborted."
            )

        expected_hash = hashlib.sha256(
            record.key.encode("utf-8")
        ).hexdigest()

        if expected_hash != record.key_hash:
            raise RuntimeError(
                f"API key hash mismatch for {record.id}. Cleanup aborted."
            )

    # All registered API-key hashes have been verified.
    # Remove the original plaintext secrets.
    connection.execute(
        sa.text("""
            UPDATE api_keys
            SET key = NULL
            WHERE key IS NOT NULL
        """)
    )

    # Remove legacy plaintext values from runs.
    # Preserve all run records and their events.
    connection.execute(
        sa.text("""
            UPDATE runs
            SET api_key = NULL
            WHERE api_key IS NOT NULL
        """)
    )


def downgrade() -> None:
    raise RuntimeError(
        "This migration is irreversible: plaintext API keys "
        "were intentionally erased and cannot be restored."
    )