from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from pathlib import Path
from unittest.mock import AsyncMock, Mock

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy.orm import Session

from app.adapters.metadata_providers import artwork
from app.adapters.metadata_providers.client import ExternalWorkDetails
from app.core.config import get_settings
from app.core.database import get_db_session
from app.main import create_app
from app.modules.metadata.models import MediaWork, Person, WorkType
from app.modules.metadata.service import MetadataService


@pytest.fixture
def download(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Mock:
    monkeypatch.setattr(get_settings(), "poster_cache_dir", tmp_path)
    monkeypatch.setattr(get_settings(), "artwork_online", True)
    source = BytesIO()
    Image.new("RGB", (400, 600), "tan").save(source, "JPEG")
    fetch = Mock(return_value=source.getvalue())
    monkeypatch.setattr(artwork, "download", fetch)
    return fetch


def test_manual_only_and_restart(db_session: Session, download: Mock) -> None:
    db_session.add_all(
        [
            MediaWork(
                tmdb_id=1,
                title="Example",
                work_type=WorkType.MOVIE,
                poster_path="/a.jpg",
                backdrop_path="/b.jpg",
            ),
            Person(tmdb_person_id=2, name="Example person", profile_path="/c.jpg"),
            MediaWork(
                tmdb_id=3,
                title="Duplicate",
                work_type=WorkType.MOVIE,
                poster_path="/a.jpg",
            ),
        ]
    )
    db_session.commit()
    base = "/api/metadata/artwork"
    app = create_app()
    app.dependency_overrides[get_db_session] = lambda: db_session
    with TestClient(app) as client:
        assert (
            client.get(base, params={"path": "/a.jpg"}).headers["content-type"]
            == "image/svg+xml"
        )
        items = client.get(base + "/stats").json()["items"]
        assert [i["kind"] for i in items] == ["Poster", "Backdrop", "Portrait"]
        assert not any(i["ready"] for i in items)
        assert client.post(base + "/repair/Poster/99").status_code == 404
        download.assert_not_called()
        assert client.post(base + "/repair/Poster/1").json() == {
            "ready": True,
            "path": "/a.jpg",
        }
        download.assert_called_once_with("a.jpg")
    with TestClient(app) as client:
        response = client.get(base, params={"path": "/a.jpg", "thumb": True})
        assert Image.open(BytesIO(response.content)).size == (185, 278)
        stats = client.get(base + "/stats").json()
        assert stats["bytes_used"] > 0
        assert sum(i["ready"] for i in stats["items"]) == 1
        download.assert_called_once()


def test_repair_and_local_only(tmp_path: Path, download: Mock) -> None:
    cache = artwork.ArtworkCache(tmp_path, True)
    offline = artwork.ArtworkCache(tmp_path, False)
    assert not offline.repair("x.png")
    assert cache.repair("/x.png")
    paths = cache.paths("/x.png")
    assert paths
    full, small = paths
    small.write_bytes(b"partial")
    assert not cache.ready("/x.png")
    assert offline.repair("/x.png")
    download.assert_called_once()
    full.write_bytes(b"broken")
    assert not offline.repair("/x.png")
    assert offline.get("x.png") == small.read_bytes()
    assert cache.repair("/x.png")
    assert download.call_count == 2


def test_duplicate_jobs_and_bad_input(tmp_path: Path, download: Mock) -> None:
    cache = artwork.ArtworkCache(tmp_path, True)
    for value in [
        "../secret.jpg",
        "https://other.invalid/file.png",
        "//x.jpg",
        "/a.jpg?key=1",
    ]:
        assert not cache.repair(value)
    with ThreadPoolExecutor(max_workers=3) as pool:
        assert all(pool.map(cache.repair, ["/a.jpg"] * 3))
    download.assert_called_once()
    download.return_value = b"invalid"
    assert not cache.repair("/bad.jpg")
    assert cache.get("/bad.jpg") is None


@pytest.mark.asyncio
async def test_manual_refresh(db_session: Session, download: Mock) -> None:
    work = MediaWork(
        tmdb_id=1,
        title="Example",
        work_type=WorkType.MOVIE,
        persian_title="نمونه",
        poster_path="/a.jpg",
    )
    db_session.add(work)
    db_session.commit()
    provider = AsyncMock()
    provider.fetch_details.return_value = ExternalWorkDetails(
        tmdb_id=1, title="Updated", work_type="MOVIE", backdrop_path="/b.jpg"
    )
    refreshed = await MetadataService(db_session, provider).refresh_work(work.id)
    assert refreshed.title == "Updated"
    assert refreshed.persian_title == "نمونه"
    assert refreshed.poster_path == "/a.jpg"
    assert refreshed.backdrop_path == "/b.jpg"
    download.assert_not_called()
