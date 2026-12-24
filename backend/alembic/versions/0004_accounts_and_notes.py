"""password resets, study notes per lesson, and which lesson each message belongs to

Revision ID: 0004
Revises: 0003
Create Date: 2026-12-24
"""
from alembic import op
import sqlalchemy as sa


revision = '0004'
down_revision = '0003'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        'password_resets',
        sa.Column('token_hash', sa.Text(), primary_key=True),
        sa.Column('user_id', sa.Text(), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
        sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
    )
    op.add_column('lesson_progress', sa.Column('notes', sa.Text(), nullable=True))
    op.add_column('messages', sa.Column('lesson_id', sa.Text(), nullable=True))
    op.create_foreign_key('fk_messages_lesson', 'messages', 'course_lessons', ['lesson_id'], ['id'], ondelete='SET NULL')
    op.create_index('idx_messages_lesson', 'messages', ['lesson_id'])


def downgrade() -> None:
    op.drop_index('idx_messages_lesson', table_name='messages')
    op.drop_constraint('fk_messages_lesson', 'messages', type_='foreignkey')
    op.drop_column('messages', 'lesson_id')
    op.drop_column('lesson_progress', 'notes')
    op.drop_table('password_resets')
