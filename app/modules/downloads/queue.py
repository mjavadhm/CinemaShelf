"""Durable download policies, reservations and commands shared by both API aliases."""

import os
import secrets
import shutil
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import TYPE_CHECKING
from urllib.parse import urlsplit

from sqlalchemy.exc import IntegrityError

from app.core.errors import ApplicationError, JobConflictError, ProviderUnavailableError
from app.modules.downloads.models import DownloadTask
from app.modules.downloads.models import DownloadTaskStatus as State
from app.modules.downloads.repository import DownloadsRepository
from app.modules.downloads.schemas import DownloadSettings, Quality, SelectionRequest
from app.modules.downloads.service import DownloadsService
from app.modules.library.models import LibraryItemStatus as ItemState
from app.modules.sources.models import ReleaseProvider, SourceRelease
from app.modules.sources.schemas import DownloadTaskCreate

if TYPE_CHECKING:
    from app.modules.sources.service import SourcesService

RETRY_DELAYS = (30, 120, 600)


def is_within_schedule(
    start_hour: int, end_hour: int, current_hour: int | None = None
) -> bool:
    hour = datetime.now().hour if current_hour is None else current_hour
    if start_hour < end_hour:
        return start_hour <= hour < end_hour
    return hour >= start_hour or hour < end_hour


def fingerprint(row: SourceRelease) -> dict:
    return {
        field: getattr(row, field)
        for field in (
            "quality_label",
            "resolution",
            "encoder",
            "size_bytes",
            "is_dubbed",
            "has_persian_sub",
        )
    }


def release_slot(task: DownloadTask) -> None:
    task.active_key = None
    item = task.library_item
    if item.status != ItemState.DOWNLOADING:
        return
    if any(
        other.id != task.id
        and other.status not in (State.ERROR, State.COMPLETED, State.REMOVED)
        for other in item.download_tasks
    ):
        return
    if any(not f.is_missing for f in item.media_files):
        item.status = ItemState.AVAILABLE
    else:
        previous = task.options.get("previous", "WANTED")
        item.status = (
            ItemState(previous) if previous != "DOWNLOADING" else ItemState.WANTED
        )


def fail(task: DownloadTask, code: str, message: str, transient: bool = False) -> None:
    task.error_code = code
    task.error_message = message
    task.download_speed_bps = 0
    task.next_retry_at = None
    if transient and task.attempt < len(RETRY_DELAYS):
        task.next_retry_at = datetime.now(UTC) + timedelta(
            seconds=RETRY_DELAYS[task.attempt]
        )
        task.attempt += 1
        task.status = State.RETRY_WAIT
    else:
        task.status = State.ERROR if transient else State.NEEDS_ACTION


def valid_url(url: str) -> bool:
    try:
        parts = urlsplit(url)
        return bool(
            parts.scheme in ("http", "https")
            and parts.hostname
            and not parts.username
            and not parts.password
            and "\n" not in url
            and "\r" not in url
        )
    except ValueError:
        return False


def check_target(task: DownloadTask) -> None:
    folder = Path(task.destination_dir)
    if (
        not folder.is_dir()
        or str(folder.resolve()) != task.destination_dir
        or (
            task.options.get("device") is not None
            and task.options["device"] != folder.stat().st_dev
        )
    ):
        raise JobConflictError("Destination is offline or changed.")
    if task.file_name and (folder / task.file_name).exists() and not task.aria2_gid:
        raise JobConflictError("A file already exists at the destination.")
    if not os.access(folder, os.W_OK):
        raise JobConflictError("Destination is not writable.")
    size = task.options.get("version", {}).get("size_bytes") or 0
    if shutil.disk_usage(folder).free < max(1, size - task.downloaded_bytes):
        raise JobConflictError("Insufficient free space.")


class DownloadQueue:
    def __init__(self, sources: "SourcesService"):
        self.sources = sources
        self.db = sources.session
        self.repo = DownloadsRepository(self.db)
        self.rpc = sources.aria2
        self.config = sources.settings

    def settings(self) -> DownloadSettings:
        row = self.repo.defaults()
        if row:
            return DownloadSettings.model_validate(row.values)
        cfg = self.config
        return DownloadSettings(
            destination_dir=str(cfg.download_dir.resolve()),
            preferred_quality=cfg.preferred_quality,
            prefer_x265=cfg.prefer_x265,
            max_concurrent=cfg.max_concurrent_downloads,
            start_hour=cfg.scheduler_start_hour,
            end_hour=cfg.scheduler_end_hour,
            night_enabled=cfg.scheduler_enabled,
        )

    def save(self, data: DownloadSettings) -> DownloadSettings:
        path = Path(data.destination_dir).expanduser()
        if not path.is_absolute() or not path.is_dir():
            raise ApplicationError(
                "invalid_destination", "Choose an existing absolute directory.", 422
            )
        data = data.model_copy(update={"destination_dir": str(path.resolve())})
        previous = self.settings()
        if (
            data.speed_kb != previous.speed_kb
            and self.rpc.is_daemon_running()
            and not self.rpc.set_speed_limit(data.speed_kb)
        ):
            raise ProviderUnavailableError("Could not apply the Aria2 speed limit.")
        self.repo.save(data.model_dump())
        self.db.commit()
        return data

    def night_open(self, policy: DownloadSettings) -> bool:
        return self.config.scheduler_force_run or (
            policy.night_enabled
            and is_within_schedule(policy.start_hour, policy.end_hour)
        )

    def create(
        self, req: DownloadTaskCreate, immediate: bool | None, *, stage: bool = False
    ) -> DownloadTask:
        if req.request_id:
            existing = self.repo.by_request(req.request_id)
            if existing:
                if existing.library_item_id != req.library_item_id:
                    raise JobConflictError("Request ID already in use.")
                return existing
        cfg = self.settings()
        item = self.sources.library_repo.get_item_by_id(req.library_item_id)
        if not item:
            raise ApplicationError("item_not_found", "Library item not found.", 404)
        if (
            req.schedule
            and immediate is not None
            and (req.schedule == "now") != immediate
        ):
            raise ApplicationError("invalid_schedule", "Conflicting schedule.", 422)
        schedule = req.schedule or ("night" if immediate is False else "now")
        mode = req.selection_mode or (
            "manual" if req.release_id or req.download_url else cfg.mode
        )
        if (mode == "manual") != bool(req.release_id or req.download_url):
            raise ApplicationError(
                "invalid_request", "Choose a release for manual mode only.", 400
            )
        if req.file_name is not None and (
            not req.file_name.strip()
            or Path(req.file_name).name != req.file_name
            or req.file_name in (".", "..")
            or "\\" in req.file_name
            or "\x00" in req.file_name
        ):
            raise ApplicationError("invalid_filename", "Use a single file name.", 422)
        if item.work.work_type.value == "SHOW" and not req.episode_id:
            raise JobConflictError("Choose a specific episode.")
        if req.episode_id is not None and not self.repo.episode_matches(
            req.episode_id, item.work_id
        ):
            raise JobConflictError("Episode belongs to another work.")
        if req.episode_id and mode != "manual":
            raise ApplicationError(
                "invalid_episode", "Automatic selection supports films only.", 422
            )
        if any(
            t.episode_id == req.episode_id
            and (
                t.active_key
                or t.status not in (State.REMOVED, State.COMPLETED, State.ERROR)
            )
            for t in item.download_tasks
        ):
            raise JobConflictError("Already in the queue.")
        if (
            any(
                (
                    req.episode_id in f.episode_ids
                    if req.episode_id
                    else f.episode_id is None
                )
                for f in item.media_files
            )
            and not req.allow_additional
        ):
            raise JobConflictError(
                "Already in your library. Confirm an additional version."
            )
        folder = req.destination_dir or cfg.destination_dir
        if "\x00" in folder or not folder.strip():
            raise ApplicationError("invalid_destination", "Invalid destination.", 422)
        dest = Path(folder).expanduser().resolve()
        if not dest.is_dir():
            raise ApplicationError(
                "invalid_destination", "Download folder is unavailable.", 409
            )
        policy = cfg.model_dump(include=set(Quality.model_fields))
        if req.constraints:
            policy.update(req.constraints.model_dump(exclude_unset=True))
        if req.preference is not None:
            policy["preference"] = req.preference
        if (policy["min_size_bytes"] or 0) > (policy["max_size_bytes"] or float("inf")):
            raise ApplicationError("invalid_range", "Check file size limits.", 422)
        options = {
            "policy": policy,
            "device": dest.stat().st_dev,
            "previous": item.status.value,
            "additional": req.allow_additional,
        }
        url = req.download_url
        if req.release_id:
            release = self.sources.get_release(req.release_id)
            if (
                release.work_id != item.work_id
                or release.episode_id != req.episode_id
                or (url and url != release.download_url)
            ):
                raise JobConflictError("Release changed. Refresh and select again.")
            options["version"] = fingerprint(release)
            options["refresh"] = (
                release.provider == ReleaseProvider.ZARFILM and req.episode_id is None
            )
            url = release.download_url
        if url and not valid_url(url):
            raise ApplicationError(
                "invalid_url", "Expected an HTTP or HTTPS download.", 422
            )
        task = DownloadTask(
            library_item_id=item.id,
            episode_id=req.episode_id,
            release_id=req.release_id,
            request_id=req.request_id,
            active_key=f"{item.id}:{req.episode_id or 0}",
            schedule=schedule,
            selection_mode=mode,
            options=options,
            download_url=url,
            destination_dir=str(dest),
            file_name=req.file_name,
            status=State.QUEUED,
        )
        try:
            self.sources.repository.create_task(task)
            if item.status in (ItemState.WANTED, ItemState.ARCHIVED):
                item.status = ItemState.DOWNLOADING
            if stage:
                return task
            self.db.commit()
        except IntegrityError as exc:
            self.db.rollback()
            if req.request_id:
                existing = self.repo.by_request(req.request_id)
                if existing and existing.library_item_id == req.library_item_id:
                    return existing
            raise JobConflictError("Already queued.") from exc
        if schedule == "now" and mode == "manual":
            self.dispatch(task.id, cfg.max_concurrent)
        return task

    def resolve(self, task: DownloadTask) -> None:
        work_id = task.library_item.work_id
        manual = task.selection_mode == "manual"
        recent_pick = (
            manual
            and task.schedule == "now"
            and task.attempt == 0
            and task.release is not None
            and task.download_url == task.release.download_url
            and task.release.discovered_at.replace(tzinfo=UTC)
            > datetime.now(UTC) - timedelta(minutes=5)
        )
        if manual and (recent_pick or not task.options.get("refresh")):
            task.selection_method = "manual"
            task.quality_label = task.options.get("version", {}).get("quality_label")
            return
        try:
            _, rows = self.sources.discover_and_save_releases(work_id, automatic=True)
        finally:
            self.sources.zarfilm.close()
        if not rows:
            raise ApplicationError("no_release", "No releases found.", 409)
        if manual or task.options.get("version"):
            matches = [r for r in rows if fingerprint(r) == task.options.get("version")]
            if len(matches) != 1:
                raise JobConflictError(
                    "Original version unavailable or ambiguous. Select again."
                )
            release = matches[0]
            task.selection_method = task.selection_method or "manual"
        else:
            result = DownloadsService(self.db).select_release(
                SelectionRequest(
                    work_id=work_id,
                    mode="smart" if task.selection_mode == "smart" else "auto",
                    **task.options["policy"],
                ),
                fresh_only=True,
            )
            release = self.sources.get_release(result.release_id)
            task.selection_method = result.method
            task.selection_reason = result.reason
        task.quality_label = release.quality_label or release.resolution
        task.options = {
            **task.options,
            "version": fingerprint(release),
            "refresh": True,
        }
        task.release_id = release.id
        task.download_url = release.download_url

    def dispatch(self, task_id: int, limit: int, check_window: bool = True) -> bool:
        if not self.repo.claim(task_id, limit):
            self.db.rollback()
            return False
        self.db.commit()
        task = self.sources.get_task(task_id)
        try:
            check_target(task)
            if not task.aria2_gid:
                if (
                    not task.options
                    and task.release
                    and task.release.provider == ReleaseProvider.ZARFILM
                ):
                    task.options = {
                        "refresh": True,
                        "version": fingerprint(task.release),
                    }
                    self.db.commit()
                self.resolve(task)
            self.db.refresh(task, ["status"])
            if task.status != State.RESOLVING:
                self.db.rollback()
                return False
            cfg = self.settings()
            if check_window and task.schedule == "night" and not self.night_open(cfg):
                task.status = State.QUEUED
                self.db.commit()
                return False
            if not task.options.get("additional") and any(
                (
                    task.episode_id in f.episode_ids
                    if task.episode_id
                    else f.episode_id is None
                )
                for f in task.library_item.media_files
            ):
                raise JobConflictError("A version is already present.")
            check_target(task)
            if not task.download_url or not valid_url(task.download_url):
                raise JobConflictError("Missing download URL.")
            if not self.rpc.is_daemon_running() and not self.rpc.start_local_daemon():
                raise ProviderUnavailableError()
            if self.repo.defaults() and not self.rpc.set_speed_limit(cfg.speed_kb):
                raise ProviderUnavailableError()
            self.db.refresh(task, ["status"])
            if task.status != State.RESOLVING:
                self.db.rollback()
                return False
            check_target(task)
            if task.aria2_gid:
                if not self.rpc.unpause(task.aria2_gid):
                    raise ProviderUnavailableError()
            else:
                proposed_gid = secrets.token_hex(8)
                if not self.repo.reserve_gid(task.id, proposed_gid):
                    self.db.rollback()
                    return False
                self.db.commit()
                gid = self.rpc.add_uri(
                    url=task.download_url,
                    destination_dir=task.destination_dir,
                    file_name=task.file_name,
                    gid=task.aria2_gid,
                )
                task.aria2_gid = gid
            task.status = State.ACTIVE
            task.started_at = task.started_at or datetime.now(UTC)
            self.db.commit()
            return True
        except Exception as exc:  # noqa: BLE001
            self.db.rollback()
            task = self.sources.get_task(task_id)
            if task.status != State.RESOLVING:
                return False
            if task.aria2_gid:
                fail(
                    task,
                    "rpc_ambiguous",
                    "Checking existing transfer. Do not resubmit.",
                )
            elif isinstance(exc, ApplicationError) and not isinstance(
                exc, ProviderUnavailableError
            ):
                fail(task, exc.code, exc.message)
            elif isinstance(exc, OSError):
                fail(
                    task,
                    "destination_unavailable",
                    "Check download folder and free space.",
                )
            else:
                fail(
                    task, "provider_unavailable", "Download service unavailable.", True
                )
            self.db.commit()
            return False

    def control(self, task_id: int, action: str) -> DownloadTask:
        task = self.sources.get_task(task_id)
        state = task.status
        if state in (State.COMPLETED, State.REMOVED):
            raise JobConflictError("Transfer has already ended.")
        if state == State.RESOLVING and task.aria2_gid:
            raise JobConflictError("Waiting for Aria2 acknowledgement.")
        if action == "cancel":
            if state == State.RESOLVING and not self.repo.stop_resolution(task_id):
                self.db.rollback()
                raise JobConflictError(
                    "Dispatch started. Check the task and try again."
                )
            if (
                task.aria2_gid
                and task.error_code not in ("partial_file", "missing_transfer")
                and not self.rpc.remove(task.aria2_gid)
            ):
                raise ProviderUnavailableError("Cancellation not confirmed.")
            task.status = State.REMOVED
            task.next_retry_at = None
            task.error_code = task.error_message = None
            release_slot(task)
        elif action == "pause" and state in (
            State.ACTIVE,
            State.QUEUED,
            State.RETRY_WAIT,
        ):
            if task.aria2_gid and not self.rpc.pause(task.aria2_gid):
                raise ProviderUnavailableError("Pause failed.")
            task.status = State.PAUSED
        elif (action == "resume" and state == State.PAUSED) or (
            action == "retry"
            and state in (State.NEEDS_ACTION, State.ERROR, State.RETRY_WAIT)
        ):
            if task.error_code == "rpc_ambiguous" or (
                task.aria2_gid and state != State.PAUSED
            ):
                raise JobConflictError("Check existing transfer before restarting.")
            task.status = State.QUEUED
            task.next_retry_at = None
            task.error_code = task.error_message = None
            if action == "retry":
                task.attempt = 0
                task.options = {
                    **task.options,
                    "refresh": bool(task.options.get("refresh")),
                }
                if task.options["refresh"]:
                    task.release_id = None
            self.db.commit()
            if task.schedule == "now" or self.night_open(self.settings()):
                self.dispatch(task.id, self.settings().max_concurrent)
            return task
        else:
            raise JobConflictError("Invalid operation for transfer state.")
        task.download_speed_bps = 0
        self.db.commit()
        return task
