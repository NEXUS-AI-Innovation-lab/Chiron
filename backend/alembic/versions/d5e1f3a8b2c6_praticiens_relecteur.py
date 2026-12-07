"""Praticiens et relecteur des dossiers patients (US-127)

* table `practitioners` : un praticien par compte Supabase, inscrit à chaque
  `GET /me` ; RLS activé, comme toute table métier ;
* colonne `patients.reviewer_id`, vide par défaut (« Non assigné »). Si le
  praticien est supprimé, ses dossiers redeviennent non assignés.

Revision ID: d5e1f3a8b2c6
Revises: c4d9e2f7a1b3
Create Date: 2026-12-04
"""

import sqlalchemy as sa
from alembic import op

revision = "d5e1f3a8b2c6"
down_revision = "c4d9e2f7a1b3"
branch_labels = None
depends_on = None

FK_NAME = "fk_patients_reviewer_id_practitioners"


def upgrade() -> None:
    op.create_table(
        "practitioners",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("display_name", sa.String(), nullable=False),
        sa.Column("email", sa.String(), nullable=True),
        sa.Column("profession", sa.String(), nullable=True),
        sa.Column("last_seen_at", sa.DateTime(), nullable=True),
    )
    op.execute('ALTER TABLE "practitioners" ENABLE ROW LEVEL SECURITY')

    op.add_column("patients", sa.Column("reviewer_id", sa.String(), nullable=True))
    op.create_foreign_key(FK_NAME, "patients", "practitioners", ["reviewer_id"], ["id"], ondelete="SET NULL")


def downgrade() -> None:
    op.drop_constraint(FK_NAME, "patients", type_="foreignkey")
    op.drop_column("patients", "reviewer_id")
    op.drop_table("practitioners")
