"""Preserve existing transfers and add queue policies and import state."""

import sqlalchemy as sa
from alembic import op

revision = "71a0b7c301ad"
down_revision = "e73007bb5b51"
branch_labels = None
depends_on = None

fields: list[sa.Column] = [
    sa.Column("request_id", sa.String(80)),
    sa.Column("active_key", sa.String(80)),
    sa.Column("schedule", sa.String(10), nullable=False, server_default="night"),
    sa.Column("selection_mode", sa.String(10), nullable=False, server_default="manual"),
    sa.Column("options", sa.JSON(), nullable=False, server_default="{}"),
    sa.Column("selection_method", sa.String(10)),
    sa.Column("selection_reason", sa.Text()),
    sa.Column("quality_label", sa.Text()),
    sa.Column("attempt", sa.Integer(), nullable=False, server_default="0"),
    sa.Column("next_retry_at", sa.DateTime(timezone=True)),
    sa.Column("error_code", sa.String(64)),
    sa.Column("import_status", sa.String(16)),
    sa.Column("result_path", sa.Text()),
    sa.Column("media_file_id", sa.Integer()),
]


def upgrade() -> None:
    op.create_table(
        "download_defaults",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("values", sa.JSON(), nullable=False),
    )
    with op.batch_alter_table("download_tasks") as batch:
        batch.alter_column("download_url", existing_type=sa.Text(), nullable=True)
        batch.alter_column("status", existing_type=sa.String(9), type_=sa.String(12))
        for column in fields:
            batch.add_column(column)
        batch.create_unique_constraint("uq_download_request", ["request_id"])
        batch.create_unique_constraint("uq_download_active", ["active_key"])
    op.execute(
        "UPDATE download_tasks SET schedule='now' WHERE status IN ('ACTIVE','PAUSED')"
    )
    op.execute(
        "UPDATE download_tasks SET import_status='REVIEW' WHERE status='COMPLETED'"
    )


def downgrade() -> None:
    if op.get_bind().scalar(
        sa.text(
            "SELECT count(*) FROM download_tasks WHERE download_url IS NULL OR status IN ('RESOLVING','RETRY_WAIT','NEEDS_ACTION')"
        )
    ):
        raise RuntimeError(
            "Restore a pre-upgrade backup to preserve unresolved transfers."
        )
    with op.batch_alter_table("download_tasks") as batch:
        batch.drop_constraint("uq_download_request", type_="unique")
        batch.drop_constraint("uq_download_active", type_="unique")
        for column in fields:
            batch.drop_column(column.name)
        batch.alter_column("download_url", existing_type=sa.Text(), nullable=False)
        batch.alter_column("status", existing_type=sa.String(12), type_=sa.String(9))
    op.drop_table("download_defaults")
