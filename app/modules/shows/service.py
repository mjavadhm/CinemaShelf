"""Local series inventory, season import and manual viewing history."""

from collections import defaultdict
from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.adapters.metadata_providers.client import MetadataProvidersClient
from app.core.errors import ApplicationError
from app.modules.library.episodes import episode_for, season_for
from app.modules.library.models import CatalogChange, EpisodeAlias
from app.modules.library.review import conflict, digest
from app.modules.metadata.models import MediaEpisode, MediaWork, WorkType
from app.modules.personal.models import (
    EpisodePersonal,
    PersonalRecord,
    SeasonPersonal,
    WatchDiaryLog,
)
from app.modules.shows.schemas import PersonalEdit, WatchBatch


def episode_state(db: Session, ep: MediaEpisode, watched: bool):
    state = db.get(EpisodePersonal, ep.id) or EpisodePersonal(episode_id=ep.id)
    state.watched = watched
    db.add(state)
    for progress in ep.work.playback_progresses:
        if progress.episode_id == ep.id:
            progress.is_completed = watched
            progress.progress_percent = 100.0 if watched else 0.0
    return state


class Shows:
    def __init__(self, db: Session, work_id: int):
        self.db = db
        show = db.get(MediaWork, work_id)
        if not show or show.work_type != WorkType.SHOW:
            raise ApplicationError("show_not_found", "Series not found", 404)
        self.show = show

    def episode(self, episode_id: int):
        ep = self.db.get(MediaEpisode, episode_id)
        if not ep or ep.work_id != self.show.id:
            raise ApplicationError(
                "episode_not_found", "Episode does not belong to this series", 422
            )
        return ep

    def overview(self):
        show = self.show
        self.db.flush()
        self.db.expire(
            show,
            ["seasons", "watch_diary_logs", "playback_progresses", "personal_record"],
        )
        item = show.library_item
        versions = defaultdict(list)
        pending = set()
        if item:
            pending = {t.episode_id for t in item.download_tasks if t.active_key}
            for f in item.media_files:
                root = f.root
                status = (
                    "offline"
                    if root and not root.is_online
                    else "available"
                    if f.is_online
                    else "missing"
                    if f.is_missing
                    else "unknown"
                )
                for eid in f.episode_ids:
                    versions[eid].append(
                        {
                            "id": f.id,
                            "name": f.file_name,
                            "quality": f.resolution,
                            "drive": root.label if root else None,
                            "status": status,
                            "shared": len(f.episode_ids) > 1,
                        }
                    )
        watched = {p.episode_id for p in show.playback_progresses if p.is_completed}
        logs = defaultdict(list)
        for event in show.watch_diary_logs:
            if event.episode_id:
                logs[event.episode_id].append(event.watched_date)
        states = {
            s.episode_id: s
            for s in self.db.scalars(
                select(EpisodePersonal)
                .join(MediaEpisode)
                .where(MediaEpisode.work_id == show.id)
            )
        }
        aliases = {
            a.episode_id: a.absolute
            for a in self.db.scalars(select(EpisodeAlias).filter_by(work_id=show.id))
        }
        seasons = []
        regular = []
        complete = bool(show.tmdb_id and show.seasons)
        for season in sorted(
            show.seasons, key=lambda s: (s.season_number == 0, s.season_number)
        ):
            count = season.episode_count
            if season.season_number and (
                count is None or count != len(season.episodes)
            ):
                complete = False
            personal = self.db.get(SeasonPersonal, season.id)
            episodes = []
            for ep in sorted(season.episodes, key=lambda e: e.episode_number):
                state = states.get(ep.id)
                files = versions[ep.id]
                seen = state.watched if state else bool(logs[ep.id] or ep.id in watched)
                future = bool(ep.air_date and ep.air_date > date.today())
                if ep.season_number and not ep.air_date:
                    complete = False
                availability = next(
                    (
                        k
                        for k in ("available", "offline", "unknown", "missing")
                        if any(f["status"] == k for f in files)
                    ),
                    "absent",
                )
                info = {
                    "id": ep.id,
                    "season": ep.season_number,
                    "number": ep.episode_number,
                    "absolute": aliases.get(ep.id),
                    "title": ep.title,
                    "overview": ep.overview,
                    "air_date": ep.air_date,
                    "runtime": ep.runtime_minutes,
                    "still": ep.still_path,
                    "score": ep.tmdb_rating,
                    "files": files,
                    "availability": availability,
                    "queued": ep.id in pending,
                    "upcoming": future,
                    "watched": seen,
                    "history": sorted(logs[ep.id]),
                    "rating": state.rating if state else None,
                    "notes": state.notes if state else None,
                }
                episodes.append(info)
                if ep.season_number and not future:
                    regular.append(info)
            seasons.append(
                {
                    "number": season.season_number,
                    "title": season.title,
                    "expected": count,
                    "poster": season.poster_path,
                    "overview": season.overview,
                    "episodes": episodes,
                    "rating": personal.rating if personal else None,
                    "notes": personal.notes if personal else None,
                }
            )
        record = show.personal_record
        next_ep = next((e for e in regular if not e["watched"]), None)
        return {
            "id": show.id,
            "seasons": seasons,
            "total": len(regular),
            "complete_list": complete,
            "watched": sum(e["watched"] for e in regular),
            "owned": sum(
                e["availability"] in ("available", "offline") for e in regular
            ),
            "next_episode_id": next_ep["id"] if next_ep else None,
            "caught_up": bool(
                regular
                and complete
                and not next_ep
                and show.status not in ("Ended", "Canceled")
            ),
            "status": record.watch_status if record else "UNWATCHED",
            "is_anime": show.is_anime,
            "is_miniseries": show.is_miniseries,
            "numbering": show.numbering,
        }

    async def refresh(self, number: int):
        if self.show.tmdb_id is None:
            conflict("Match this show to TMDB first")
        rows = await MetadataProvidersClient().fetch_season(self.show.tmdb_id, number)
        if (
            not rows
            or len({r.episode_number for r in rows}) != len(rows)
            or len({r.tmdb_episode_id for r in rows}) != len(rows)
        ):
            conflict("Incomplete or ambiguous season")
        season = season_for(self.db, self.show, number)
        if season.episode_count and len(rows) < season.episode_count:
            conflict("Season contains fewer episodes than expected")
        for row in rows:
            if row.season_number != number or not row.tmdb_episode_id:
                conflict("Season mismatch")
            ep = episode_for(self.db, self.show, number, row.episode_number)
            old = self.db.scalar(
                select(MediaEpisode).filter_by(tmdb_episode_id=row.tmdb_episode_id)
            )
            if (old and old.id != ep.id) or ep.tmdb_episode_id not in (
                None,
                row.tmdb_episode_id,
            ):
                conflict("Episode numbering changed. Review before refreshing.")
            for field in (
                "tmdb_episode_id",
                "title",
                "overview",
                "runtime_minutes",
                "air_date",
                "still_path",
                "tmdb_rating",
            ):
                if getattr(row, field) is not None:
                    setattr(ep, field, getattr(row, field))
        season.episode_count = len(rows)
        self.db.commit()
        return {"updated": len(rows)}

    def edit(self, body: PersonalEdit):
        obj: SeasonPersonal | EpisodePersonal | PersonalRecord
        if body.episode_id is not None:
            ep = self.episode(body.episode_id)
            obj = self.db.get(EpisodePersonal, ep.id)
            if not obj:
                seen = any(
                    p.episode_id == ep.id and p.is_completed
                    for p in self.show.playback_progresses
                ) or any(log.episode_id == ep.id for log in self.show.watch_diary_logs)
                obj = EpisodePersonal(episode_id=ep.id, watched=seen)
        elif body.season is not None:
            season = next(
                (s for s in self.show.seasons if s.season_number == body.season), None
            )
            if not season:
                conflict("Unknown season")
            obj = self.db.get(SeasonPersonal, season.id) or SeasonPersonal(
                season_id=season.id
            )
        else:
            obj = self.show.personal_record or PersonalRecord(work_id=self.show.id)
            if body.status:
                obj.watch_status = body.status
            for field in ("is_anime", "is_miniseries", "numbering"):
                if getattr(body, field) is not None:
                    setattr(self.show, field, getattr(body, field))
        if "rating" in body.model_fields_set:
            setattr(
                obj,
                "user_rating" if isinstance(obj, PersonalRecord) else "rating",
                body.rating,
            )
        if "notes" in body.model_fields_set:
            setattr(
                obj,
                "personal_notes" if isinstance(obj, PersonalRecord) else "notes",
                body.notes,
            )
        self.db.add(obj)
        self.db.commit()
        return {"saved": True}

    def watch(self, body: WatchBatch, apply: bool):
        if body.watched_date and body.watched_date > date.today():
            conflict("Watch date is in the future")
        if body.action == "rewatch" and not body.watched_date:
            conflict("Choose a date for a rewatch")
        ids = set(body.ids)
        episodes = [self.episode(i) for i in ids]
        current = {
            e["id"]: e
            for s in self.overview()["seasons"]
            for e in s["episodes"]
            if e["id"] in ids
        }
        if body.action == "rewatch" and any(not e["watched"] for e in current.values()):
            conflict("Only watched episodes can be rewatched")
        if any(e["upcoming"] for e in current.values()):
            conflict("This episode has not aired")
        rows = [
            {
                "id": e.id,
                "watched": current[e.id]["watched"],
                "history": [str(d) for d in current[e.id]["history"]],
            }
            for e in sorted(episodes, key=lambda e: e.id)
            if body.action == "rewatch"
            or current[e.id]["watched"] != (body.action == "watch")
        ]
        token = digest([self.show.id, body.model_dump(exclude={"token"}), rows])
        if not apply:
            return {"token": token, "count": len(rows)}
        if not rows or token != body.token:
            conflict("Watch selection has changed")
        logs = []
        for row in rows:
            ep = self.episode(row["id"])
            episode_state(self.db, ep, body.action != "unwatch")
            if body.action != "unwatch" and body.watched_date:
                log = WatchDiaryLog(
                    work_id=self.show.id,
                    episode_id=ep.id,
                    watched_date=body.watched_date,
                    is_rewatch=row["watched"],
                )
                self.db.add(log)
                logs.append(log)
        self.db.flush()
        saved = CatalogChange(
            action="watch",
            before={"rows": rows},
            after={
                "work_id": self.show.id,
                "logs": [e.id for e in logs],
                "watched": body.action != "unwatch",
            },
        )
        self.db.add(saved)
        self.db.commit()
        return {"change_id": saved.id}

    def undo(self, change_id: int):
        change = self.db.get(CatalogChange, change_id)
        if (
            not change
            or change.undone
            or change.action != "watch"
            or change.after["work_id"] != self.show.id
        ):
            conflict("Watch change is unavailable")
        ids = {r["id"] for r in change.before["rows"]}
        for newer in self.db.scalars(
            select(CatalogChange)
            .filter_by(action="watch", undone=False)
            .where(CatalogChange.id > change_id)
        ):
            if any(row["id"] in ids for row in newer.before["rows"]):
                conflict("Undo later changes first")
        current = {
            e["id"]: e for s in self.overview()["seasons"] for e in s["episodes"]
        }
        for row in change.before["rows"]:
            if current[row["id"]]["watched"] != change.after["watched"]:
                conflict("Watch status changed")
            episode_state(self.db, self.episode(row["id"]), row["watched"])
        for i in change.after["logs"]:
            log = self.db.get(WatchDiaryLog, i)
            if not log or log.episode_id not in ids or log.review_text:
                conflict("Diary changed")
            self.db.delete(log)
        change.undone = True
        self.db.commit()
        return {"undone": True}
