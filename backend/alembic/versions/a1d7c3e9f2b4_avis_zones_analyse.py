"""Avis du praticien sur les zones suspectes d'une analyse IA (US-090)

`zone_opinions` : par nom de zone, l'avis (« retenue » ou « faux_positif »),
son auteur et sa date. Vide pour les analyses existantes.

Revision ID: a1d7c3e9f2b4
Revises: d4f8b2c6e1a5
Create Date: 2026-12-05
"""

import sqlalchemy as sa
from alembic import op

revision = "a1d7c3e9f2b4"
down_revision = "d4f8b2c6e1a5"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("analysis_jobs", sa.Column("zone_opinions", sa.JSON(), nullable=True))


def downgrade() -> None:
    op.drop_column("analysis_jobs", "zone_opinions")
