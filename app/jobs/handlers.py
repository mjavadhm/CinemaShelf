"""Polling and recovery of download and library import jobs."""

from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.adapters.aria2.client import Aria2Port, Aria2TaskStatus, MissingTransfer
from app.core.errors import JobConflictError
from app.core.logging import get_logger
from app.modules.downloads.importing import import_completed
from app.modules.downloads.models import DownloadTask
from app.modules.downloads.models import DownloadTaskStatus as State
from app.modules.downloads.queue import (
    DownloadQueue,
    check_target,
    fail,
    is_within_schedule,
    release_slot,
)
from app.modules.downloads.repository import DownloadsRepository
from app.modules.sources.repository import SourcesRepository
from app.modules.sources.service import SourcesService

__all__ = [
    "is_within_schedule",
    "process_queued_downloads_jit",
    "sync_active_downloads",
]
logger = get_logger(__name__)


def transfer_error(task: DownloadTask, result: Aria2TaskStatus) -> None:
    message = (result.error_message or "").lower()
    if (
        "404" in message
        and not task.options.get("refresh")
        and not result.completed_length
        and not task.downloaded_bytes
    ):
        task.status = State.ERROR
        task.error_code = "not_found"
        task.error_message = "HTTP 404 Not Found"
    elif result.completed_length or task.downloaded_bytes:
        fail(task, "partial_file", "Check partial data before restarting.")
        return
    elif "space" in message or "permission" in message:
        fail(task, "destination_unavailable", "Check disk space and permissions.")
    elif any(
        code in message for code in ("403", "401", "404", "expired")
    ) and not task.options.get("refresh"):
        fail(task, "link_expired", "Replace the direct URL.")
    else:
        fail(
            task,
            "transfer_failed",
            "Transfer failed. Check source and connection.",
            True,
        )
    task.aria2_gid = None


def sync_active_downloads(session: Session, aria2: Aria2Port) -> int:
    count = 0
    repo = SourcesRepository(session)
    for task_id in DownloadsRepository(session).monitoring():
        task = repo.get_task_by_id(task_id)
        if not task:
            continue
        if task.import_status == "PENDING":
            import_completed(session, task)
            continue
        if task.status == State.RESOLVING:
            age = (
                datetime.now(UTC) - task.updated_at.replace(tzinfo=UTC)
            ).total_seconds()
            if age < 180:
                continue
            if not task.aria2_gid:
                task.status = State.QUEUED
                session.commit()
                continue
        gid = task.aria2_gid
        if not gid:
            continue
        try:
            result = aria2.tell_status(gid)
        except MissingTransfer:
            session.refresh(task)
            if task.aria2_gid == gid and task.status not in (
                State.REMOVED,
                State.COMPLETED,
            ):
                fail(
                    task,
                    "missing_transfer",
                    "GID missing. Inspect the destination and session before cancelling.",
                )
                session.commit()
            continue
        except Exception:  # noqa: BLE001
            if not aria2.is_daemon_running():
                aria2.start_local_daemon()
            session.refresh(task)
            if task.status in (State.REMOVED, State.COMPLETED) or task.aria2_gid != gid:
                continue
            if task.status != State.PAUSED:
                fail(task, "rpc_ambiguous", "Waiting for the original Aria2 transfer.")
                session.commit()
            continue
        session.refresh(task)
        if task.aria2_gid != gid or task.status in (State.REMOVED, State.COMPLETED):
            continue
        if result.status in ("active", "waiting") and result.file_path:
            task.result_path = result.file_path
        if result.status in ("active", "waiting") and task.status == State.PAUSED:
            aria2.pause(gid)
            continue
        if result.status in ("active", "waiting"):
            try:
                check_target(task)
            except (JobConflictError, OSError):
                if aria2.pause(gid):
                    task.status = State.PAUSED
                    task.error_code = "destination_unavailable"
                    task.error_message = "Check the destination before resuming."
                    task.download_speed_bps = 0
                    session.commit()
                continue
        if result.status == "error":
            transfer_error(task, result)
        elif result.status == "removed":
            task.status = State.REMOVED
            release_slot(task)
        elif result.status == "complete":
            task.error_code = task.error_message = None
            task.status = State.COMPLETED
            task.progress_percent = 100.0
            task.completed_at = datetime.now(UTC)
            task.import_status = "PENDING"
            task.result_path = result.file_path or (
                result.files[0].get("path") if result.files else task.result_path
            )
            count += 1
        elif result.status in ("active", "waiting", "paused"):
            task.status = State.PAUSED if result.status == "paused" else State.ACTIVE
            if task.error_code != "destination_unavailable":
                task.error_code = task.error_message = None
        task.total_bytes = result.total_length
        task.downloaded_bytes = result.completed_length
        task.download_speed_bps = (
            result.download_speed if task.status == State.ACTIVE else 0
        )
        if task.total_bytes and task.status != State.COMPLETED:
            task.progress_percent = round(
                task.downloaded_bytes / task.total_bytes * 100, 2
            )
        session.commit()
        if task.import_status == "PENDING":
            import_completed(session, task)
    return count


def process_queued_downloads_jit(
    session: Session,
    sources_service: SourcesService,
    max_concurrent: int = 2,
    night: bool | None = None,
) -> int:
    queue = DownloadQueue(sources_service)
    activated = 0
    for task_id in queue.repo.pending(night is not False):
        if (
            activated >= max_concurrent
            or sources_service.repository.count_active_downloads() >= max_concurrent
        ):
            break
        if queue.dispatch(task_id, max_concurrent, check_window=night is not None):
            activated += 1
    return activated
