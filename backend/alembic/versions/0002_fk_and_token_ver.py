"""Add token/refresh versions and ON DELETE SET NULL foreign keys.

Revision ID: 0002_fk_and_token_ver
Revises: 0001_baseline
Create Date: 2026-12-16
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0002_fk_and_token_ver"
down_revision: Union[str, None] = "0001_baseline"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _replace_fk(
    table_name: str,
    constrained_col: str,
    referred_table: str,
    referred_col: str,
    new_name: str,
    ondelete: str | None,
) -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    for fk in inspector.get_foreign_keys(table_name):
        if fk.get("constrained_columns") == [constrained_col] and fk.get("name"):
            op.drop_constraint(fk["name"], table_name, type_="foreignkey")
    op.create_foreign_key(
        new_name,
        table_name,
        referred_table,
        [constrained_col],
        [referred_col],
        ondelete=ondelete,
    )


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("token_version", sa.Integer(), server_default="1", nullable=False),
    )
    op.add_column(
        "users",
        sa.Column("refresh_version", sa.Integer(), server_default="1", nullable=False),
    )
    _replace_fk(
        "workspaces",
        "repo_id",
        "repositories",
        "id",
        "fk_workspaces_repo_id_repositories",
        ondelete="SET NULL",
    )
    _replace_fk(
        "conversations",
        "workspace_id",
        "workspaces",
        "id",
        "fk_conversations_workspace_id_workspaces",
        ondelete="SET NULL",
    )


def downgrade() -> None:
    _replace_fk(
        "conversations",
        "workspace_id",
        "workspaces",
        "id",
        "conversations_workspace_id_fkey",
        ondelete=None,
    )
    _replace_fk(
        "workspaces",
        "repo_id",
        "repositories",
        "id",
        "workspaces_repo_id_fkey",
        ondelete=None,
    )
    op.drop_column("users", "refresh_version")
    op.drop_column("users", "token_version")
