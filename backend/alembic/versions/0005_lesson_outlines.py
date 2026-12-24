"""the lessons planned for each course file

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-24
"""
from alembic import op
import sqlalchemy as sa


revision = '0005'
down_revision = '0004'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column('documents', sa.Column('lessons', sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column('documents', 'lessons')
