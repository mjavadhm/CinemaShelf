"""Offline regression tests for the shared downloader on SQLite."""

from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import cast
from unittest.mock import MagicMock, patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.adapters.aria2.client import Aria2TaskStatus
from app.adapters.zarfilm.client import (
    ZarfilmBrowserClient,
    ZarfilmMovieCard,
    ZarfilmReleaseCandidate,
)
from app.core.config import Settings
from app.core.errors import JobConflictError
from app.jobs.handlers import process_queued_downloads_jit, sync_active_downloads
from app.main import app
from app.modules.downloads.importing import import_completed
from app.modules.downloads.queue import DownloadQueue
from app.modules.downloads.router import get_sources_service
from app.modules.library.models import LibraryItem, LibraryItemStatus, MediaFile
from app.modules.metadata.models import MediaWork, WorkType
from app.modules.sources.models import DownloadTaskStatus as State
from app.modules.sources.schemas import DownloadTaskCreate
from app.modules.sources.service import SourcesService


def film(db: Session, number: int = 1) -> int:
    work = MediaWork(
        work_type=WorkType.MOVIE,
        title=f"Film {number}",
        tmdb_id=number,
        release_year=2020,
    )
    item = LibraryItem(work=work, status=LibraryItemStatus.ARCHIVED)
    db.add(item)
    db.commit()
    return item.id


def releases(token: str = "new") -> tuple[str, list[ZarfilmReleaseCandidate]]:
    return "https://example.org", [
        ZarfilmReleaseCandidate(
            download_url=f"https://example.org/{quality}?token={token}",
            quality_label=quality,
            resolution=quality,
            size_bytes=size,
            has_persian_sub=True,
        )
        for quality, size in [("720p", 500), ("1080p", 900)]
    ]


@pytest.fixture
def queue(db_session: Session, tmp_path: Path) -> DownloadQueue:
    rpc = MagicMock()
    rpc.add_uri.side_effect = lambda **kw: kw["gid"]
    browser = MagicMock()
    browser.search_and_extract.return_value = releases()
    return DownloadQueue(
        SourcesService(
            db_session,
            aria2_client=rpc,
            zarfilm_client=browser,
            settings=Settings(
                download_dir=tmp_path,
                scheduler_enabled=True,
                scheduler_force_run=False,
                scheduler_start_hour=0,
                scheduler_end_hour=0,
            ),
        )
    )


def test_api_schedule_snapshot_and_cancel(queue: DownloadQueue) -> None:
    item = film(queue.db)
    with (
        patch.dict(
            app.dependency_overrides, {get_sources_service: lambda: queue.sources}
        ),
        TestClient(app) as client,
    ):
        endpoint = "/api/downloads"
        defaults = client.get(endpoint + "/settings").json()
        defaults.update(mode="smart", preference="small", max_size_bytes=600)
        assert client.put(endpoint + "/settings", json=defaults).status_code == 200
        assert (
            client.put(
                endpoint + "/settings", json={**defaults, "min_size_bytes": 700}
            ).status_code
            == 422
        )
        payload = {"library_item_id": item, "schedule": "night", "request_id": "same"}
        assert (
            client.post(endpoint + "?start_immediately=true", json=payload).status_code
            == 422
        )
        response = client.post(endpoint, json=payload)
        assert response.status_code == 201
        task = response.json()
        assert task["status"] == "QUEUED" and "download_url" not in task
        assert client.post(endpoint, json=payload).json()["id"] == task["id"]
        assert client.post(endpoint, json={"library_item_id": item}).status_code == 409
        defaults.update(max_size_bytes=1000)
        client.put(endpoint + "/settings", json=defaults).raise_for_status()
        assert process_queued_downloads_jit(queue.db, queue.sources, night=False) == 0
        cast(MagicMock, queue.sources.zarfilm).search_and_extract.assert_not_called()
        assert process_queued_downloads_jit(queue.db, queue.sources, night=True) == 1
        path = endpoint + "/" + str(task["id"])
        active = client.get(path).json()
        assert active["selection_method"] == "auto"
        assert active["quality_label"] == "720p"
        assert "token=" not in str(active)
        assert client.delete(path).json()["status"] == "REMOVED"
        restored = queue.db.get(LibraryItem, item)
        assert restored and restored.status == LibraryItemStatus.ARCHIVED


def test_capacity_pause_and_priority(queue: DownloadQueue) -> None:
    queue.save(queue.settings().model_copy(update={"max_concurrent": 1}))
    late = queue.create(
        DownloadTaskCreate(library_item_id=film(queue.db), selection_mode="auto"), False
    )
    first = queue.create(
        DownloadTaskCreate(
            library_item_id=film(queue.db, 2), download_url="https://example.org/1"
        ),
        True,
    )
    second = queue.create(
        DownloadTaskCreate(
            library_item_id=film(queue.db, 3), download_url="https://example.org/2"
        ),
        True,
    )
    assert first.status == State.ACTIVE and second.status == State.QUEUED
    assert not queue.dispatch(first.id, 2)
    queue.control(second.id, "pause")
    assert queue.control(second.id, "resume").status == State.QUEUED
    queue.control(first.id, "cancel")
    assert process_queued_downloads_jit(queue.db, queue.sources, 1, night=True) == 1
    assert second.status == State.ACTIVE and late.status == State.QUEUED
    cast(MagicMock, queue.sources.zarfilm).search_and_extract.assert_not_called()


def test_expiry_refresh_same_version(queue: DownloadQueue) -> None:
    item = film(queue.db)
    _, rows = queue.sources.discover_and_save_releases(item)
    manual = queue.create(
        DownloadTaskCreate(library_item_id=item, release_id=rows[0].id), False
    )
    cast(MagicMock, queue.sources.zarfilm).search_and_extract.return_value = releases(
        "fresh"
    )
    assert queue.dispatch(manual.id, 1)
    assert (
        cast(MagicMock, queue.rpc)
        .add_uri.call_args.kwargs["url"]
        .endswith("720p?token=fresh")
    )
    cast(MagicMock, queue.rpc).tell_status.return_value = Aria2TaskStatus(
        gid=manual.aria2_gid or "",
        status="error",
        error_message="403 expired token=private",
    )
    sync_active_downloads(queue.db, queue.rpc)
    assert (
        manual.status == State.RETRY_WAIT
        and manual.attempt == 1
        and "private" not in (manual.error_message or "")
    )
    assert not queue.dispatch(manual.id, 1)
    manual.next_retry_at = datetime.now(UTC) - timedelta(seconds=1)
    queue.db.commit()
    cast(MagicMock, queue.sources.zarfilm).search_and_extract.return_value = releases(
        "refreshed"
    )
    assert queue.dispatch(manual.id, 1)
    assert (
        cast(MagicMock, queue.rpc)
        .add_uri.call_args.kwargs["url"]
        .endswith("720p?token=refreshed")
    )


def test_lost_rpc_ack_and_import_recovery(queue: DownloadQueue, tmp_path: Path) -> None:
    item = film(queue.db)
    cast(MagicMock, queue.rpc).add_uri.side_effect = TimeoutError()
    task = queue.create(
        DownloadTaskCreate(
            library_item_id=item, download_url="https://example.org/file"
        ),
        True,
    )
    assert task.error_code == "rpc_ambiguous" and task.aria2_gid
    with pytest.raises(JobConflictError):
        queue.control(task.id, "retry")
    path = tmp_path / "file.mkv"
    path.write_bytes(b"bad")
    cast(MagicMock, queue.rpc).tell_status.return_value = Aria2TaskStatus(
        gid=task.aria2_gid,
        status="complete",
        total_length_bytes=4,
        completed_length_bytes=4,
        file_path=str(path),
    )
    sync_active_downloads(queue.db, queue.rpc)
    assert task.status == State.COMPLETED and task.import_status == "FAILED"
    path.write_bytes(b"good")
    assert import_completed(queue.db, task).import_status == "IMPORTED"
    task.import_status = "PENDING"
    queue.db.commit()
    sync_active_downloads(queue.db, queue.rpc)
    assert queue.db.query(MediaFile).count() == 1
    assert task.import_status == "IMPORTED"
    cast(MagicMock, queue.rpc).add_uri.assert_called_once()


def test_destination_and_no_match(queue: DownloadQueue) -> None:
    item = film(queue.db)
    task = queue.create(
        DownloadTaskCreate(library_item_id=item, selection_mode="auto"), False
    )
    task.options = {**task.options, "device": -1}
    queue.db.commit()
    assert not queue.dispatch(task.id, 1)
    assert task.status == State.NEEDS_ACTION
    cast(MagicMock, queue.rpc).add_uri.assert_not_called()
    cast(MagicMock, queue.sources.zarfilm).search_and_extract.assert_not_called()
    queue.control(task.id, "cancel")
    cast(MagicMock, queue.sources.zarfilm).search_and_extract.return_value = (None, [])
    other = queue.create(
        DownloadTaskCreate(library_item_id=item, selection_mode="auto"), False
    )
    assert not queue.dispatch(other.id, 1)
    assert other.error_code == "no_release"
    cast(MagicMock, queue.rpc).add_uri.assert_not_called()


def test_retry_limit(queue: DownloadQueue) -> None:
    task = queue.create(
        DownloadTaskCreate(library_item_id=film(queue.db), selection_mode="smart"),
        False,
    )
    cast(
        MagicMock, queue.sources.zarfilm
    ).search_and_extract.side_effect = TimeoutError("secret")
    for attempt in range(4):
        assert not queue.dispatch(task.id, 1)
        if attempt < 3:
            assert task.status == State.RETRY_WAIT
            task.next_retry_at = datetime.now(UTC) - timedelta(seconds=1)
            queue.db.commit()
    assert task.status == State.ERROR and task.attempt == 3
    assert "secret" not in (task.error_message or "")
    assert not queue.dispatch(task.id, 1)


def test_unattended_match_requires_identity() -> None:
    browser = ZarfilmBrowserClient()
    wrong = ZarfilmMovieCard(title="Film", year="2021", href="https://example.org")
    with (
        patch.object(browser, "search_cards", return_value=[wrong]),
        patch.object(browser, "extract_releases") as scrape,
    ):
        assert browser.search_and_extract("Film", 2020, strict=True) == (None, [])
        scrape.assert_not_called()


def test_recovery_keeps_gid_and_pauses_offline_target(queue: DownloadQueue) -> None:
    from app.adapters.aria2.client import MissingTransfer

    task = queue.create(
        DownloadTaskCreate(
            library_item_id=film(queue.db), download_url="https://example.org/transfer"
        ),
        True,
    )
    gid = task.aria2_gid
    assert gid
    rpc = cast(MagicMock, queue.rpc)
    rpc.tell_status.side_effect = [
        MissingTransfer(),
        Aria2TaskStatus(gid=gid, status="active"),
        Aria2TaskStatus(gid=gid, status="active"),
    ]
    sync_active_downloads(queue.db, queue.rpc)
    assert task.error_code == "missing_transfer"
    assert task.aria2_gid == gid
    sync_active_downloads(queue.db, queue.rpc)
    assert task.status == State.ACTIVE
    task.options = {**task.options, "device": -1}
    queue.db.commit()
    sync_active_downloads(queue.db, queue.rpc)
    assert task.status == State.PAUSED
    rpc.pause.assert_called_once_with(gid)
    rpc.add_uri.assert_called_once()


def test_stale_reservation_and_version_mismatch(queue: DownloadQueue) -> None:
    item = film(queue.db)
    _, rows = queue.sources.discover_and_save_releases(item)
    task = queue.create(
        DownloadTaskCreate(library_item_id=item, release_id=rows[0].id), False
    )
    task.status = State.RESOLVING
    task.updated_at = datetime.now(UTC) - timedelta(minutes=10)
    queue.db.commit()
    sync_active_downloads(queue.db, queue.rpc)
    assert task.status == State.QUEUED
    cast(MagicMock, queue.sources.zarfilm).search_and_extract.return_value = (
        "page",
        releases()[1][1:],
    )
    assert not queue.dispatch(task.id, 1)
    assert task.status == State.NEEDS_ACTION
    cast(MagicMock, queue.rpc).add_uri.assert_not_called()
