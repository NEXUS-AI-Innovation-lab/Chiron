"""Analyses IA en arrière-plan (US-131)

Une ligne par analyse lancée : périmètre (zone ou lame entière), état,
avancement et résultat. RLS activé comme pour toute table métier.

Revision ID: c2e6a8b4d9f1
Revises: b9d3f5a7c2e4
Create Date: 2026-12-05
"""

import sqlalchemy as sa
from alembic import op

revision = "c2e6a8b4d9f1"
down_revision = "b9d3f5a7c2e4"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "analysis_jobs",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("patient_id", sa.Integer(), nullable=False),
        sa.Column("biopsy_id", sa.Integer(), nullable=False),
        sa.Column("scope", sa.String(), nullable=False),
        sa.Column("region", sa.JSON(), nullable=True),
        sa.Column("status", sa.String(), nullable=False),
        sa.Column("percent", sa.Integer(), nullable=False),
        sa.Column("message", sa.String(), nullable=True),
        sa.Column("cancel_requested", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column("result", sa.JSON(), nullable=True),
        sa.Column("created_by", sa.String(), nullable=True),
        sa.Column("created_by_id", sa.String(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("started_at", sa.DateTime(), nullable=True),
        sa.Column("finished_at", sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(["patient_id"], ["patients.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["biopsy_id"], ["biopsies.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_analysis_jobs_id"), "analysis_jobs", ["id"], unique=False)
    op.create_index(op.f("ix_analysis_jobs_patient_id"), "analysis_jobs", ["patient_id"], unique=False)
    op.create_index(op.f("ix_analysis_jobs_biopsy_id"), "analysis_jobs", ["biopsy_id"], unique=False)
    op.execute('ALTER TABLE "analysis_jobs" ENABLE ROW LEVEL SECURITY')


def downgrade() -> None:
    op.drop_table("analysis_jobs")
