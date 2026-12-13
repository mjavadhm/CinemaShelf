"""Queries and atomic capacity reservation for the shared queue."""

from collections.abc import Sequence
from datetime import UTC, datetime

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.modules.downloads.models import DownloadDefaults, DownloadTask
from app.modules.downloads.models import DownloadTaskStatus as Status
from app.modules.metadata.models import MediaEpisode


class DownloadsRepository:
    def __init__(self, session: Session) -> None:
        self.session = session

    def episode_matches(self, episode_id: int, work_id: int) -> bool:
        episode = self.session.get(MediaEpisode, episode_id)
        return bool(episode and episode.work_id == work_id)

    def defaults(self) -> DownloadDefaults | None:
        return self.session.get(DownloadDefaults, 1)

    def save(self, data: dict) -> None:
        self.session.merge(DownloadDefaults(id=1, values=data))

    def by_request(self, key: str) -> DownloadTask | None:
        return self.session.scalar(
            select(DownloadTask).where(DownloadTask.request_id == key)
        )

    def pending(self, night: bool) -> Sequence[int]:
        stmt = select(DownloadTask.id).where(
            (DownloadTask.status == Status.QUEUED)
            | (
                (DownloadTask.status == Status.RETRY_WAIT)
                & (DownloadTask.next_retry_at <= datetime.now(UTC))
            )
        )
        if not night:
            stmt = stmt.where(DownloadTask.schedule == "now")
        return self.session.scalars(
            stmt.order_by(
                (DownloadTask.schedule == "now").desc(),
                DownloadTask.created_at,
                DownloadTask.id,
            )
        ).all()

    def claim(self, task_id: int, limit: int) -> bool:
        busy = (
            select(func.count())
            .select_from(DownloadTask)
            .where(
                DownloadTask.status.in_([Status.RESOLVING, Status.ACTIVE])
                | (DownloadTask.error_code == "rpc_ambiguous")
            )
            .scalar_subquery()
        )
        return (
            self.session.scalar(
                update(DownloadTask)
                .where(
                    DownloadTask.id == task_id,
                    busy < limit,
                    (DownloadTask.status == Status.QUEUED)
                    | (
                        (DownloadTask.status == Status.RETRY_WAIT)
                        & (DownloadTask.next_retry_at <= datetime.now(UTC))
                    ),
                )
                .values(
                    status=Status.RESOLVING,
                    next_retry_at=None,
                    error_message=None,
                    error_code=None,
                )
                .returning(DownloadTask.id)
                .execution_options(synchronize_session=False)
            )
            is not None
        )

    def reserve_gid(self, task_id: int, gid: str) -> bool:
        return (
            self.session.scalar(
                update(DownloadTask)
                .where(
                    DownloadTask.id == task_id,
                    DownloadTask.status == Status.RESOLVING,
                    DownloadTask.aria2_gid.is_(None),
                )
                .values(aria2_gid=gid)
                .returning(DownloadTask.id)
            )
            is not None
        )

    def stop_resolution(self, task_id: int) -> bool:
        return (
            self.session.scalar(
                update(DownloadTask)
                .where(
                    DownloadTask.id == task_id,
                    DownloadTask.status == Status.RESOLVING,
                    DownloadTask.aria2_gid.is_(None),
                )
                .values(status=Status.REMOVED)
                .returning(DownloadTask.id)
            )
            is not None
        )

    def monitoring(self) -> Sequence[int]:
        return self.session.scalars(
            select(DownloadTask.id).where(
                DownloadTask.status.in_(
                    [Status.ACTIVE, Status.PAUSED, Status.RESOLVING]
                )
                | (DownloadTask.import_status == "PENDING")
                | DownloadTask.error_code.in_(["rpc_ambiguous", "missing_transfer"])
            )
        ).all()
