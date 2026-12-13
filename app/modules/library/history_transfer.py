"""Opt-in transfer from one misclassified film card to one unclaimed episode."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import ApplicationError
from app.modules.metadata.models import MediaEpisode, MediaWork, WorkType
from app.modules.personal.models import EpisodePersonal, WatchDiaryLog, WatchStatus


def check(condition: bool):
    if not condition:
        raise ApplicationError(
            "history_conflict",
            "History requires a single source file and an episode with no personal history. Keep the originals to resolve conflicts separately.",
            409,
        )


def snapshot(work: MediaWork):
    p = work.personal_record
    return {
        "record": [p.user_rating, p.personal_notes, p.watch_status.value, p.watch_count]
        if p
        else None,
        "logs": sorted(
            [
                log.id,
                log.episode_id,
                str(log.watched_date),
                log.review_text,
                log.is_rewatch,
                log.rating_at_time,
                log.liked,
            ]
            for log in work.watch_diary_logs
        ),
    }


def validate_source(source: MediaWork):
    check(
        source.work_type == WorkType.MOVIE
        and len(source.library_item.media_files) == 1
        and not any(log.episode_id for log in source.watch_diary_logs)
    )


def empty_destination(db: Session, episode_id: int):
    check(
        not db.get(EpisodePersonal, episode_id)
        and not db.scalar(select(WatchDiaryLog.id).filter_by(episode_id=episode_id))
    )
    ep = db.get(MediaEpisode, episode_id)
    check(not any(p.episode_id == episode_id for p in ep.work.playback_progresses))


def transfer(db: Session, source: MediaWork, episode_id: int):
    empty_destination(db, episode_id)
    episode = db.get(MediaEpisode, episode_id)
    p = source.personal_record
    logs = list(source.watch_diary_logs)
    state = EpisodePersonal(
        episode_id=episode_id,
        watched=bool(
            logs or (p and (p.watch_count or p.watch_status == WatchStatus.COMPLETED))
        ),
        rating=p.user_rating if p else None,
        notes=p.personal_notes if p else None,
    )
    db.add(state)
    for log in logs:
        log.work_id = episode.work_id
        log.episode_id = episode_id
    db.flush()
    return {
        "source": source.id,
        "episode": episode_id,
        "logs": [log.id for log in logs],
        "state": [state.watched, state.rating, state.notes],
        "events": events(db, episode_id),
    }


def events(db: Session, episode_id: int):
    return sorted(
        [
            log.id,
            str(log.watched_date),
            log.rating_at_time,
            log.is_rewatch,
            log.liked,
            log.review_text,
        ]
        for log in db.scalars(select(WatchDiaryLog).filter_by(episode_id=episode_id))
    )


def restore(db: Session, entry: dict):
    eid = entry["episode"]
    state = db.get(EpisodePersonal, eid)
    check(
        bool(
            state
            and [state.watched, state.rating, state.notes] == entry["state"]
            and events(db, eid) == entry["events"]
        )
    )
    for lid in entry["logs"]:
        log = db.get(WatchDiaryLog, lid)
        log.work_id = entry["source"]
        log.episode_id = None
    db.delete(state)
