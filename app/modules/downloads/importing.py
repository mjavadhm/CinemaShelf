"""Reconcile completed transfers with files, independently of RPC."""

from pathlib import Path

from sqlalchemy.orm import Session

from app.adapters.zarfilm.client import detect_x265, parse_resolution
from app.core.errors import JobConflictError
from app.modules.downloads.models import DownloadTask, DownloadTaskStatus
from app.modules.library.models import LibraryItemStatus
from app.modules.library.schemas import MediaFileCreate
from app.modules.library.service import LibraryService


def import_completed(session: Session, task: DownloadTask) -> DownloadTask:
    if task.status != DownloadTaskStatus.COMPLETED:
        raise JobConflictError("Transfer is not complete.")
    if task.import_status == "IMPORTED":
        return task
    library = LibraryService(session)
    try:
        folder = Path(task.destination_dir).resolve(strict=True)
        if task.options.get("device", folder.stat().st_dev) != folder.stat().st_dev:
            raise OSError("device changed")
        path = Path(task.result_path or folder / (task.file_name or "")).resolve(
            strict=True
        )
        if (
            not path.is_relative_to(folder)
            or not path.is_file()
            or Path(str(path) + ".aria2").exists()
        ):
            raise OSError("invalid file")
        size = path.stat().st_size
        with path.open("rb") as stream:
            if not stream.read(1) or (task.total_bytes and size != task.total_bytes):
                raise OSError("incomplete")
        if task.episode_id:
            from app.modules.library.recognition import parse
            from app.modules.metadata.models import MediaEpisode

            ep = session.get(MediaEpisode, task.episode_id)
            parsed = parse(path)
            if (
                not ep
                or parsed.conflict
                or (
                    parsed.episodes
                    and (
                        parsed.season != ep.season_number
                        or parsed.episodes != (ep.episode_number,)
                    )
                )
            ):
                raise JobConflictError("Check episode numbering before import.")
        media = library.repository.get_media_file_by_path(str(path))
        if media and (
            media.library_item_id != task.library_item_id
            or media.episode_id != task.episode_id
        ):
            raise JobConflictError("Path belongs to another film.")
        if not media:
            version = task.options.get("version", {})
            media = library.attach_media_file(
                task.library_item_id,
                MediaFileCreate(
                    episode_id=task.episode_id,
                    file_path=str(path),
                    file_name=path.name,
                    file_size_bytes=size,
                    resolution=version.get("resolution") or parse_resolution(path.name),
                    video_codec="x265"
                    if detect_x265(path.name) or detect_x265(task.quality_label)
                    else None,
                    has_soft_sub=bool(version.get("has_persian_sub")),
                ),
            )
        task.media_file_id = media.id
        task.library_item.status = LibraryItemStatus.AVAILABLE
        task.import_status = "IMPORTED"
        task.active_key = None
        task.error_message = task.error_code = None
    except Exception:  # noqa: BLE001
        session.rollback()
        task.import_status = "FAILED"
        if task.library_item.status == LibraryItemStatus.DOWNLOADING:
            task.library_item.status = LibraryItemStatus(
                task.options.get("previous", "WANTED")
            )
        task.error_code = "import_failed"
        task.error_message = "Check the file, size and destination, then retry import."
    session.commit()
    return task
