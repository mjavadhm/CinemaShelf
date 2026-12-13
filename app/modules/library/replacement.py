"""Protect downloaded files and retain reversible copies of orphan metadata."""

from datetime import date, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import JobConflictError
from app.modules.library.models import (
    EpisodeAlias,
    LibraryItem,
    LibraryMembership,
    MediaFile,
)
from app.modules.metadata.models import MediaWork, WorkCredit, WorkGenre, WorkType
from app.modules.sources.models import DownloadTask, DownloadTaskStatus


def busy(item: LibraryItem):
    return any(
        t.active_key
        or t.status
        not in {
            DownloadTaskStatus.COMPLETED,
            DownloadTaskStatus.ERROR,
            DownloadTaskStatus.REMOVED,
        }
        for t in item.download_tasks
    )


def linked(file: MediaFile):
    return [
        t
        for t in file.library_item.download_tasks
        if t.status == DownloadTaskStatus.COMPLETED
        and (
            t.media_file_id == file.id
            or (t.media_file_id is None and t.result_path == file.file_path)
        )
    ]


def links(file: MediaFile):
    return sorted(
        [
            t.id,
            t.episode_id,
            t.release_id,
            t.media_file_id,
            t.result_path,
            t.import_status,
            t.downloaded_bytes,
        ]
        for t in linked(file)
    )


def move(db: Session, file: MediaFile, target: LibraryItem, episodes: list[int]):
    for task in linked(file):
        task.library_item = target
        task.episode_id = episodes[0] if len(episodes) == 1 else None
        if task.release and (
            task.release.work_id != target.work_id
            or task.release.episode_id != task.episode_id
        ):
            task.release_id = None


def revert(db: Session, src: LibraryItem, rows: list):
    for task_id, episode_id, release_id, *_ in rows:
        task = db.get(DownloadTask, task_id)
        if not task or task.active_key or task.status != DownloadTaskStatus.COMPLETED:
            raise JobConflictError("Download changed after replacement")
        task.library_item = src
        task.episode_id = episode_id
        task.release_id = release_id


def values(obj):
    out = {}
    for col in obj.__table__.columns:
        value = getattr(obj, col.name)
        out[col.name] = value.isoformat() if isinstance(value, date) else value
    return out


def removable(db: Session, item: LibraryItem, selected: set[int]):
    w = item.work
    if w.work_type != WorkType.MOVIE or any(
        f.id not in selected for f in item.media_files
    ):
        return False
    if (
        w.personal_record
        or w.shelf_items
        or w.external_mappings
        or w.watch_diary_logs
        or w.source_releases
        or w.playback_progresses
        or w.seasons
        or w.episodes
    ):
        return False
    if db.scalar(select(EpisodeAlias.episode_id).filter_by(work_id=w.id)):
        return False
    linked_ids = {t.id for f in item.media_files for t in linked(f)}
    return not any(t.id not in linked_ids for t in item.download_tasks)


def capture(item: LibraryItem):
    work = item.work
    return {
        "work": values(work),
        "item": values(item),
        "credits": [values(c) for c in work.credits],
        "genres": [values(g) for g in work.work_genres],
        "memberships": [values(m) for m in work.library_memberships],
    }


def restore(db: Session, archive: dict):
    def load(model, row):
        data = dict(row)
        for col in model.__table__.columns:
            if data.get(col.name) and col.type.python_type in (date, datetime):
                data[col.name] = col.type.python_type.fromisoformat(data[col.name])
        if model not in (MediaWork, LibraryItem):
            data.pop("id")
        db.add(model(**data))

    if db.get(MediaWork, archive["work"]["id"]) or db.get(
        LibraryItem, archive["item"]["id"]
    ):
        raise JobConflictError(
            "Original identifiers are in use. Restore the verified backup separately."
        )
    load(MediaWork, archive["work"])
    db.flush()
    load(LibraryItem, archive["item"])
    for model, key in [
        (WorkGenre, "genres"),
        (WorkCredit, "credits"),
        (LibraryMembership, "memberships"),
    ]:
        for row in archive[key]:
            load(model, row)
    db.flush()
