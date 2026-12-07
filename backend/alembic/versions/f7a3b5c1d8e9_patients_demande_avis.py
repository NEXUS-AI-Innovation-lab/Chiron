"""Demande d'avis sur un dossier patient (US-100)

`review_status` (vide, « en_attente » ou « rendu ») et la date de la
demande. Aucun dossier existant n'attend d'avis : les deux restent vides.

Revision ID: f7a3b5c1d8e9
Revises: e6f2a4b9c3d7
Create Date: 2026-12-04
"""

import sqlalchemy as sa
from alembic import op

revision = "f7a3b5c1d8e9"
down_revision = "e6f2a4b9c3d7"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("patients", sa.Column("review_status", sa.String(), nullable=True))
    op.add_column("patients", sa.Column("review_requested_at", sa.DateTime(), nullable=True))


def downgrade() -> None:
    op.drop_column("patients", "review_requested_at")
    op.drop_column("patients", "review_status")
