"""Ajoute le signalement urgent des dossiers patients (US-024)

Colonne `patients.urgent`, fausse par défaut : les dossiers existants ne
deviennent pas urgents. Aucune table nouvelle, donc rien à faire pour RLS.

Revision ID: c4d9e2f7a1b3
Revises: b7e4c1d2a9f0
Create Date: 2026-12-04
"""

import sqlalchemy as sa
from alembic import op

revision = "c4d9e2f7a1b3"
down_revision = "b7e4c1d2a9f0"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "patients",
        sa.Column("urgent", sa.Boolean(), nullable=False, server_default=sa.false()),
    )


def downgrade() -> None:
    op.drop_column("patients", "urgent")
