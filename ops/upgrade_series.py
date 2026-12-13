"""Run from the project root after stopping services, using python -m ops.upgrade_series."""

import sqlite3
from contextlib import closing
from datetime import UTC, datetime
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy.engine import make_url

from app.core.config import get_settings


def verify(db):
    if (
        db.execute("PRAGMA integrity_check").fetchone() != ("ok",)
        or db.execute("PRAGMA foreign_key_check").fetchone()
    ):
        raise RuntimeError("Integrity check failed")
    return {
        name: db.execute(
            f'SELECT COUNT(*) FROM "{name.replace(chr(34), chr(34) * 2)}"'
        ).fetchone()[0]
        for (name,) in db.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
        )
    }


def main():
    settings = get_settings()
    url = make_url(settings.database_url)
    if (
        not url.database
        or url.get_backend_name() != "sqlite"
        or not Path("alembic.ini").is_file()
    ):
        raise RuntimeError("Expected CinemaShelf project root and SQLite catalogue")
    path = Path(url.database).resolve(strict=True)
    folder = settings.data_dir / "backups"
    folder.mkdir(exist_ok=True, parents=True)
    dest = folder / (
        "before-series-" + datetime.now(UTC).strftime("%Y%m%dT%H%M%S%fZ") + ".sqlite"
    )
    dest.touch(mode=0o600, exist_ok=False)
    uri = path.as_uri() + "?mode=ro"
    with (
        closing(sqlite3.connect(uri, uri=True)) as src,
        closing(sqlite3.connect(dest)) as backup,
    ):
        src.backup(backup)
        before = verify(backup)
    print("Verified backup", dest.resolve(), flush=True)
    command.upgrade(Config("alembic.ini"), "head")
    with closing(sqlite3.connect(uri, uri=True)) as migrated:
        after = verify(migrated)
        if any(after.get(name) != count for name, count in before.items()):
            raise RuntimeError(
                "Existing row counts changed. Check backup before restarting."
            )
        print("Verified", len(before), "tables and", after["media_files"], "files")


if __name__ == "__main__":
    main()
