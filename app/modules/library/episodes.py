"""Shared episode identity and file coverage operations."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import ApplicationError
from app.modules.library.models import FileEpisode, MediaFile
from app.modules.metadata.models import MediaEpisode, MediaSeason, MediaWork, WorkType


def season_for(db: Session, work: MediaWork, number: int) -> MediaSeason:
    season = db.scalar(
        select(MediaSeason).filter_by(work_id=work.id, season_number=number)
    )
    if not season:
        season = MediaSeason(work_id=work.id, season_number=number)
        db.add(season)
        db.flush()
    return season


def episode_for(db: Session, work: MediaWork, number: int, ep: int) -> MediaEpisode:
    if work.work_type != WorkType.SHOW or number < 0 or ep < 1:
        raise ApplicationError("invalid_episode", "Invalid series or episode", 422)
    season = season_for(db, work, number)
    episode = db.scalar(
        select(MediaEpisode).filter_by(
            work_id=work.id, season_number=number, episode_number=ep
        )
    )
    if not episode:
        episode = MediaEpisode(
            work_id=work.id,
            season_id=season.id,
            season_number=number,
            episode_number=ep,
        )
        db.add(episode)
        db.flush()
    return episode


def cover(file: MediaFile, ids: list[int]) -> None:
    ids = list(dict.fromkeys(ids))
    file.episode_id = ids[0] if len(ids) == 1 else None
    old = {x.episode_id: x for x in file.coverage}
    file.coverage = [
        old.get(i) or FileEpisode(episode_id=i, position=p) for p, i in enumerate(ids)
    ]
    for p, link in enumerate(file.coverage):
        link.position = p
