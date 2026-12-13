from pathlib import Path
import pytest
from sqlalchemy import select
from app.core.config import get_settings
from app.modules.library.models import (
    Library,
    LibraryContentType,
    LibraryRoot,
    MediaFile,
    ScanJob,
)
from app.modules.library.recognition import parse
from app.modules.library.scanner import LibraryScanner
from app.modules.metadata.models import MediaWork, WorkType
from app.modules.metadata.repository import MetadataRepository


@pytest.mark.parametrize(
    "filename,title,year",
    [
        ("Blade.Runner.2049.2017.1080p.mkv", "Blade Runner 2049", 2017),
        ("1917.2019.mkv", "1917", 2019),
        ("2012.2009.mkv", "2012", 2009),
        ("2001.A.Space.Odyssey.1968.mkv", "2001 A Space Odyssey", 1968),
        ("Blade.Runner.2049.mkv", "Blade Runner 2049", None),
        ("1917.mkv", "1917", None),
    ],
)
def test_numeric_titles(filename, title, year):
    result = parse(Path(filename))
    assert (result.title, result.year) == (title, year)


@pytest.mark.parametrize(
    "filename,title,season,episodes",
    [
        ("Dark.S02E04.2019.mkv", "Dark", 2, (4,)),
        ("Dark.2x05.mkv", "Dark", 2, (5,)),
        ("Dark/Season 02/E05.mkv", "Dark", 2, (5,)),
        ("Dark/Season 01/۰۳.mkv", "Dark", 1, (3,)),
        ("Dark.S00E01.mkv", "Dark", 0, (1,)),
        ("Dark.S01E01E02.mkv", "Dark", 1, (1, 2)),
        ("Dark.S01E01-E03.mkv", "Dark", 1, (1, 2, 3)),
    ],
)
def test_episode_names(filename, title, season, episodes):
    result = parse(Path(filename))
    assert (result.title, result.season, result.episodes) == (title, season, episodes)
    assert not result.conflict


def test_identical_tmdb_ids(db_session):
    db_session.add_all(
        [MediaWork(title="A", work_type=t, tmdb_id=42) for t in WorkType]
    )
    db_session.commit()
    repo = MetadataRepository(db_session)
    assert (
        repo.get_work_by_tmdb_id(42).id
        != repo.get_work_by_tmdb_id(42, WorkType.SHOW).id
    )


async def scan(db, tmp_path, monkeypatch):
    monkeypatch.setattr(get_settings(), "library_search_online", False)
    lib = Library(name="TV", content_type=LibraryContentType.SHOW)
    root = LibraryRoot(library=lib, label="TV", mount_path=str(tmp_path))
    db.add(root)
    db.commit()
    for name in (
        "Dark.S01E01E02.1080p.mkv",
        "Dark.S01E01.720p.mkv",
        "Dark.S02E01.mkv",
        "Dark.S00E01.mkv",
    ):
        (tmp_path / name).write_bytes(b"fixture")
    for _ in range(2):
        job = ScanJob(library_id=lib.id, root_id=root.id)
        db.add(job)
        db.commit()
        await LibraryScanner(db).scan_root(root, job)
        assert job.files_imported == 4
    return db.scalars(select(MediaWork)).one()


@pytest.mark.asyncio
async def test_series_coverage(db_session, tmp_path, monkeypatch):
    show = await scan(db_session, tmp_path, monkeypatch)
    assert show.work_type == WorkType.SHOW
    assert len(show.episodes) == 4
    assert len(show.seasons) == 3
    assert len(show.library_item.media_files) == 4
    assert sum(len(f.episode_ids) for f in db_session.scalars(select(MediaFile))) == 5
