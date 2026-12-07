"""Dates de suivi des dossiers patients (US-028)

`created_at` et `updated_at`, vides pour les dossiers existants : leur date
réelle est inconnue, et la remplir avec la date de migration ferait passer
de vieux dossiers pour des dossiers actifs.

Revision ID: e6f2a4b9c3d7
Revises: d5e1f3a8b2c6
Create Date: 2026-12-04
"""

import sqlalchemy as sa
from alembic import op

revision = "e6f2a4b9c3d7"
down_revision = "d5e1f3a8b2c6"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("patients", sa.Column("created_at", sa.DateTime(), nullable=True))
    op.add_column("patients", sa.Column("updated_at", sa.DateTime(), nullable=True))


def downgrade() -> None:
    op.drop_column("patients", "updated_at")
    op.drop_column("patients", "created_at")
