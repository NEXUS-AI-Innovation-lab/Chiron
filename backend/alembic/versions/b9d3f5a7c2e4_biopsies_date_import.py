"""Date d'import des lames (US-046)

Affichée dans le sélecteur de lame de la visionneuse. Les lames déjà
importées n'ont pas de date connue : la colonne reste vide pour elles.

Revision ID: b9d3f5a7c2e4
Revises: a8c2e4f6b1d3
Create Date: 2026-12-05
"""

import sqlalchemy as sa
from alembic import op

revision = "b9d3f5a7c2e4"
down_revision = "a8c2e4f6b1d3"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("biopsies", sa.Column("created_at", sa.DateTime(), nullable=True))


def downgrade() -> None:
    op.drop_column("biopsies", "created_at")
