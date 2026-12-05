"""Zones exportées : lame d'origine et auteur (US-132)

Une extraction devient une « zone exportée » à la demande. Elle retient la
lame dont elle vient (`biopsy_id`, vidé si la lame est supprimée) et
l'identifiant de son auteur (`owner_id`, le `sub` Supabase), qui seul peut
la supprimer. Les extractions existantes gardent leur auteur par nom.

Revision ID: d4f8b2c6e1a5
Revises: c2e6a8b4d9f1
Create Date: 2026-12-05
"""

import sqlalchemy as sa
from alembic import op

revision = "d4f8b2c6e1a5"
down_revision = "c2e6a8b4d9f1"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("extractions", sa.Column("biopsy_id", sa.Integer(), nullable=True))
    op.add_column("extractions", sa.Column("owner_id", sa.String(), nullable=True))
    op.create_foreign_key(
        "fk_extractions_biopsy_id", "extractions", "biopsies", ["biopsy_id"], ["id"], ondelete="SET NULL"
    )


def downgrade() -> None:
    op.drop_constraint("fk_extractions_biopsy_id", "extractions", type_="foreignkey")
    op.drop_column("extractions", "owner_id")
    op.drop_column("extractions", "biopsy_id")
