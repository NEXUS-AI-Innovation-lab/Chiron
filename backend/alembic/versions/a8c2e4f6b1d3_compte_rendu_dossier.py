"""Un compte rendu par dossier patient, des tracés par lame (US-130)

Le workflow (4 étapes du compte rendu) était rattaché à une extraction :
il fallait découper une zone avant de pouvoir rédiger. Il est désormais
rattaché au dossier patient, un seul par dossier.

Les anciens états ne sont PAS repris : ils décrivaient des extractions et
non des dossiers, et la base est une base de test. Les tables du workflow
sont donc recréées vides.

Les tracés gagnent la lame sur laquelle ils sont dessinés (`biopsy_id`) et
l'identifiant de leur auteur (`author_id`, le `sub` du jeton Supabase),
qui sert à ne laisser chacun modifier que ses propres tracés. Les tracés
d'extraction existants restent rattachés à leur extraction.

Revision ID: a8c2e4f6b1d3
Revises: f7a3b5c1d8e9
Create Date: 2026-12-05
"""

import sqlalchemy as sa
from alembic import op

revision = "a8c2e4f6b1d3"
down_revision = "f7a3b5c1d8e9"
branch_labels = None
depends_on = None


def _drop_workflow_tables() -> None:
    op.drop_table("workflow_step_states")
    op.drop_table("workflow_states")


def _create_workflow_tables(owner_column: str, owner_table: str) -> None:
    op.create_table(
        "workflow_states",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column(owner_column, sa.Integer(), nullable=False),
        sa.Column("current_step", sa.String(), nullable=False),
        sa.Column("completed_at", sa.DateTime(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint([owner_column], [f"{owner_table}.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f(f"ix_workflow_states_{owner_column}"), "workflow_states", [owner_column], unique=True
    )
    op.create_index(op.f("ix_workflow_states_id"), "workflow_states", ["id"], unique=False)
    op.create_table(
        "workflow_step_states",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("workflow_state_id", sa.Integer(), nullable=False),
        sa.Column("step", sa.String(), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("data", sa.JSON(), nullable=False),
        sa.Column("validated_at", sa.DateTime(), nullable=True),
        sa.Column("validated_by", sa.String(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(["workflow_state_id"], ["workflow_states.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("workflow_state_id", "step", name="uq_workflow_step"),
    )
    op.create_index(op.f("ix_workflow_step_states_id"), "workflow_step_states", ["id"], unique=False)
    op.create_index(
        op.f("ix_workflow_step_states_workflow_state_id"),
        "workflow_step_states",
        ["workflow_state_id"],
        unique=False,
    )
    # Toute table métier active RLS (voir b7e4c1d2a9f0).
    for table in ("workflow_states", "workflow_step_states"):
        op.execute(f'ALTER TABLE "{table}" ENABLE ROW LEVEL SECURITY')


def upgrade() -> None:
    _drop_workflow_tables()
    _create_workflow_tables("patient_id", "patients")

    op.add_column("drawings", sa.Column("biopsy_id", sa.Integer(), nullable=True))
    op.add_column("drawings", sa.Column("author_id", sa.String(), nullable=True))
    op.create_foreign_key(
        "fk_drawings_biopsy_id", "drawings", "biopsies", ["biopsy_id"], ["id"], ondelete="CASCADE"
    )
    op.create_index(op.f("ix_drawings_biopsy_id"), "drawings", ["biopsy_id"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_drawings_biopsy_id"), table_name="drawings")
    op.drop_constraint("fk_drawings_biopsy_id", "drawings", type_="foreignkey")
    op.drop_column("drawings", "author_id")
    op.drop_column("drawings", "biopsy_id")

    _drop_workflow_tables()
    _create_workflow_tables("extraction_id", "extractions")
