"""Typed external identities and episode coverage."""

from alembic import op
import sqlalchemy as sa

revision = "ce821ab12001"
down_revision = "71a0b7c301ad"
branch_labels = None
depends_on = None


def upgrade():
    db = op.get_bind()
    if db.dialect.name == "sqlite":
        db.exec_driver_sql("PRAGMA foreign_keys=OFF")
        if db.exec_driver_sql("PRAGMA foreign_keys").scalar():
            raise RuntimeError("Cannot safely rebuild media_works")
    op.add_column("media_works", sa.Column("local_uid", sa.String(36)))
    db.execute(sa.text("UPDATE media_works SET local_uid=lower(hex(randomblob(16)))"))
    with op.batch_alter_table("media_works") as batch:
        batch.drop_index("ix_media_works_tmdb_id")
        batch.alter_column("tmdb_id", existing_type=sa.Integer(), nullable=True)
        batch.create_index("ix_media_works_tmdb_id", ["tmdb_id"])
        batch.create_unique_constraint("uq_work_type_tmdb", ["work_type", "tmdb_id"])
        batch.alter_column("local_uid", existing_type=sa.String(36), nullable=False)
        batch.create_unique_constraint("uq_work_local_uid", ["local_uid"])
        batch.add_column(
            sa.Column(
                "numbering", sa.String(20), nullable=False, server_default="season"
            )
        )
        for key in ("is_anime", "is_miniseries"):
            batch.add_column(
                sa.Column(key, sa.Boolean(), nullable=False, server_default="0")
            )

    def fk(name, table, pk=True, delete=None):
        return sa.Column(
            name,
            sa.Integer(),
            sa.ForeignKey(table + ".id", ondelete=delete),
            primary_key=pk,
            nullable=False,
        )

    def timestamps():
        return [
            sa.Column(k, sa.DateTime(), server_default=sa.func.now(), nullable=False)
            for k in ("created_at", "updated_at")
        ]

    def personal():
        return [
            sa.Column("rating", sa.Float()),
            sa.Column("notes", sa.String()),
            *timestamps(),
        ]

    op.create_table(
        "media_file_episodes",
        fk("file_id", "media_files", delete="CASCADE"),
        fk("episode_id", "media_episodes", delete="RESTRICT"),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("start_seconds", sa.Integer()),
        sa.Column("end_seconds", sa.Integer()),
    )
    op.create_index(
        "ix_media_file_episodes_episode_id", "media_file_episodes", ["episode_id"]
    )
    op.create_table(
        "episode_aliases",
        fk("work_id", "media_works"),
        sa.Column("absolute", sa.Integer(), primary_key=True),
        fk("episode_id", "media_episodes", False),
    )
    op.create_table(
        "file_matches",
        fk("file_id", "media_files", delete="CASCADE"),
        sa.Column("state", sa.String(), nullable=False),
        sa.Column("locked", sa.Boolean(), nullable=False),
        sa.Column("evidence", sa.JSON(), nullable=False),
        *timestamps(),
    )
    op.create_table(
        "catalog_changes",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("action", sa.String(), nullable=False),
        sa.Column("before", sa.JSON(), nullable=False),
        sa.Column("after", sa.JSON(), nullable=False),
        sa.Column("undone", sa.Boolean(), nullable=False),
        *timestamps(),
    )
    op.create_table(
        "episode_personal",
        fk("episode_id", "media_episodes"),
        sa.Column("watched", sa.Boolean(), nullable=False),
        *personal(),
    )
    op.create_table("season_personal", fk("season_id", "media_seasons"), *personal())
    op.execute("""INSERT INTO media_file_episodes(file_id,episode_id,position)
        SELECT f.id,e.id,0 FROM media_files f JOIN library_items i ON i.id=f.library_item_id
        JOIN media_episodes e ON e.id=f.episode_id AND e.work_id=i.work_id""")
    if db.exec_driver_sql("PRAGMA foreign_key_check").first():
        raise RuntimeError("Invalid references after series migration")


def downgrade():
    db = op.get_bind()
    for table in (
        "episode_personal",
        "season_personal",
        "file_matches",
        "catalog_changes",
        "episode_aliases",
    ):
        if db.exec_driver_sql(f"SELECT 1 FROM {table} LIMIT 1").first():
            raise RuntimeError(
                "Restore the pre-migration backup to avoid losing series data"
            )
    if (
        db.exec_driver_sql(
            "SELECT 1 FROM media_works GROUP BY tmdb_id HAVING tmdb_id IS NULL OR count(*)>1"
        ).first()
        or db.exec_driver_sql(
            "SELECT 1 FROM media_file_episodes WHERE position>0"
        ).first()
    ):
        raise RuntimeError(
            "This catalog requires typed identities or multi-episode support"
        )
    db.exec_driver_sql("PRAGMA foreign_keys=OFF")
    for table in (
        "episode_personal",
        "season_personal",
        "file_matches",
        "catalog_changes",
        "episode_aliases",
        "media_file_episodes",
    ):
        op.drop_table(table)
    with op.batch_alter_table("media_works") as batch:
        batch.drop_constraint("uq_work_local_uid", type_="unique")
        batch.drop_constraint("uq_work_type_tmdb", type_="unique")
        for col in ("local_uid", "numbering", "is_anime", "is_miniseries"):
            batch.drop_column(col)
        batch.drop_index("ix_media_works_tmdb_id")
        batch.create_index("ix_media_works_tmdb_id", ["tmdb_id"], unique=True)
        batch.alter_column("tmdb_id", existing_type=sa.Integer(), nullable=False)
