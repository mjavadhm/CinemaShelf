"""Non-destructive file identity review with optimistic previews and undo."""

import hashlib
import json
import sqlite3
from pathlib import Path
from uuid import uuid4

from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.core.config import get_settings
from app.core.errors import ApplicationError
from app.modules.library.episodes import cover, episode_for
from app.modules.library.models import (
    CatalogChange,
    EpisodeAlias,
    FileMatch,
    LibraryItem,
    LibraryItemStatus,
    LibraryMembership,
    MediaFile,
)
from app.modules.library.recognition import key, parse
from app.modules.metadata.models import MediaEpisode, MediaWork, WorkType

from . import history_transfer as history


class Assignment(BaseModel):
    file_id: int
    season: int | None = Field(default=None, ge=0, le=999)
    episodes: list[int] = Field(default_factory=list, max_length=100)
    absolute: int | None = Field(default=None, ge=1)


class MatchPlan(BaseModel):
    transfer_history: bool = False
    target_id: int | None = None
    title: str = Field(min_length=1, max_length=500)
    year: int | None = Field(default=None, ge=1800, le=2200)
    work_type: WorkType
    files: list[Assignment] = Field(min_length=1)
    token: str | None = None


def conflict(message: str):
    raise ApplicationError("match_conflict", message, 409)


def backup(db: Session) -> None:
    bind = db.get_bind()
    path = bind.url.database
    if not path or path == ":memory:":
        return
    folder = get_settings().data_dir / "match-backups"
    folder.mkdir(exist_ok=True, parents=True)
    name = folder / f"{uuid4().hex}.sqlite"
    try:
        with (
            sqlite3.connect(
                Path(path).resolve().as_uri() + "?mode=ro", uri=True
            ) as src,
            sqlite3.connect(name) as dest,
        ):
            src.backup(dest)
            if dest.execute("PRAGMA quick_check").fetchone()[0] != "ok":
                conflict("Backup verification failed")
    except (sqlite3.Error, OSError):
        conflict("Unable to create catalog backup")


def digest(value: object) -> str:
    return hashlib.sha256(
        json.dumps(value, sort_keys=True, default=str).encode()
    ).hexdigest()


class Review:
    def __init__(self, db: Session):
        self.db = db

    def audit(self):
        matches = {m.file_id: m for m in self.db.scalars(select(FileMatch))}
        rows = []
        stmt = (
            select(MediaFile)
            .options(joinedload(MediaFile.library_item).joinedload(LibraryItem.work))
            .order_by(MediaFile.id)
        )
        for f in self.db.scalars(stmt):
            work = f.library_item.work
            m = matches.get(f.id)
            parsed = parse(Path(f.file_path), work.work_type == WorkType.SHOW)
            kind = (
                "SHOW" if parsed.series or work.work_type == WorkType.SHOW else "MOVIE"
            )
            suspicious = (
                kind != work.work_type.value
                or key(parsed.title)
                not in (key(work.title), key(work.original_title or ""))
                or bool(parsed.year and work.release_year != parsed.year)
            )
            state = (
                "locked"
                if m and m.locked
                else "suspicious"
                if suspicious
                else "review"
                if parsed.conflict or (kind == "SHOW" and not f.episode_ids)
                else m.state
                if m
                else "unmatched"
                if not work.tmdb_id
                else "verified"
            )
            rows.append(
                {
                    "file_id": f.id,
                    "name": f.file_name,
                    "path": f.relative_path or f.file_name,
                    "work_id": work.id,
                    "current": work.title,
                    "current_year": work.release_year,
                    "title": parsed.title,
                    "year": parsed.year,
                    "work_type": kind,
                    "season": parsed.season,
                    "episodes": list(parsed.episodes),
                    "absolute": parsed.absolute,
                    "state": state,
                    "evidence": m.evidence if m else {},
                }
            )
        targets = [
            {
                "id": w.id,
                "title": w.title,
                "year": w.release_year,
                "work_type": w.work_type.value,
                "tmdb_id": w.tmdb_id,
            }
            for w in self.db.scalars(select(MediaWork).order_by(MediaWork.title))
        ]
        last = self.db.scalar(
            select(CatalogChange)
            .filter_by(action="match", undone=False)
            .order_by(CatalogChange.id.desc())
        )
        return {"files": rows, "targets": targets, "undo_id": last.id if last else None}

    def lock(self, file_id: int, value: bool):
        if not self.db.get(MediaFile, file_id):
            conflict("File no longer exists")
        m = self.db.get(FileMatch, file_id) or FileMatch(
            file_id=file_id, state="review"
        )
        m.locked = value
        self.db.add(m)
        self.db.commit()
        return {"locked": value}

    def snapshot(self, ids: list[int]):
        rows = []
        for i in ids:
            f = self.db.get(MediaFile, i)
            if not f:
                conflict("File changed")
            item = f.library_item
            if any(task.active_key for task in item.download_tasks):
                conflict("Finish active downloads first")
            m = self.db.get(FileMatch, i)
            rows.append(
                {
                    "id": i,
                    "item": item.id,
                    "work": item.work_id,
                    "path": f.file_path,
                    "size": f.file_size_bytes,
                    "episodes": f.episode_ids,
                    "lock": bool(m and m.locked),
                    "state": m.state if m else None,
                    "evidence": m.evidence if m else {},
                    "status": item.status.value,
                    "siblings": sorted(x.id for x in item.media_files),
                }
            )
        return rows

    def preview(self, plan: MatchPlan):
        ids = [a.file_id for a in plan.files]
        if len(set(ids)) != len(ids) or not plan.title.strip():
            conflict("Invalid file selection or title")
        target = self.db.get(MediaWork, plan.target_id) if plan.target_id else None
        if plan.target_id and (
            not target
            or target.work_type != plan.work_type
            or target.title != plan.title
            or target.release_year != plan.year
        ):
            conflict("Target changed. Select again.")
        if (
            target
            and target.library_item
            and any(t.active_key for t in target.library_item.download_tasks)
        ):
            conflict("Target has active downloads")
        for a in plan.files:
            if plan.work_type == WorkType.SHOW:
                if (
                    a.season is None
                    or not a.episodes
                    or any(not 1 <= n <= 9999 for n in a.episodes)
                    or len(set(a.episodes)) != len(a.episodes)
                ):
                    conflict(
                        "Confirm season and episode numbers for every selected file"
                    )
                if a.absolute and len(a.episodes) != 1:
                    conflict("An absolute number must map to one episode")
            elif a.episodes or a.absolute or a.season is not None:
                conflict("A movie cannot contain episode links")
        rows = self.snapshot(ids)
        if any(row["lock"] for row in rows):
            conflict("Unlock the file first")
        warnings = []
        for wid in {r["work"] for r in rows}:
            old = self.db.get(MediaWork, wid)
            if wid != plan.target_id and (
                old.personal_record
                or old.watch_diary_logs
                or old.shelf_items
                or old.external_mappings
            ):
                warnings.append(old.title)
        transfers = {}
        if plan.transfer_history:
            destinations = set()
            for a, row in zip(plan.files, rows, strict=True):
                source = self.db.get(MediaWork, row["work"])
                if not source.personal_record and not source.watch_diary_logs:
                    continue
                history.validate_source(source)
                history.check(plan.work_type == WorkType.SHOW and len(a.episodes) == 1)
                position = (a.season, a.episodes[0])
                history.check(position not in destinations)
                destinations.add(position)
                if target:
                    dest = self.db.scalar(
                        select(MediaEpisode.id).filter_by(
                            work_id=target.id,
                            season_number=a.season,
                            episode_number=a.episodes[0],
                        )
                    )
                    if dest:
                        history.empty_destination(self.db, dest)
                transfers[a.file_id] = history.snapshot(source)
        token = digest(
            [plan.model_dump(exclude={"token"}), rows, sorted(warnings), transfers]
        )
        return {
            "token": token,
            "count": len(ids),
            "personal_stays_on": warnings,
            "transfers": list(transfers),
            "target": plan.title,
        }

    def apply(self, plan: MatchPlan):
        previous = self.db.scalar(
            select(CatalogChange)
            .filter_by(action="match", undone=False)
            .order_by(CatalogChange.id.desc())
        )
        if previous and previous.before["token"] == plan.token:
            return {"change_id": previous.id, "work_id": previous.after["work_id"]}
        if not plan.token or self.preview(plan)["token"] != plan.token:
            conflict("Preview has expired")
        backup(self.db)
        self.db.rollback()
        self.db.connection().exec_driver_sql("BEGIN IMMEDIATE")
        if self.preview(plan)["token"] != plan.token:
            conflict("Preview has expired")
        transfers = self.preview(plan)["transfers"]
        moved = []
        ids = [a.file_id for a in plan.files]
        before = self.snapshot(ids)
        work = (
            self.db.get(MediaWork, plan.target_id)
            if plan.target_id
            else MediaWork(
                title=plan.title.strip(),
                work_type=plan.work_type,
                release_year=plan.year,
            )
        )
        self.db.add(work)
        self.db.flush()
        target = work.library_item or LibraryItem(
            work_id=work.id, status=LibraryItemStatus.ARCHIVED
        )
        old_status = target.status.value
        target.status = LibraryItemStatus.AVAILABLE
        self.db.add(target)
        self.db.flush()
        memberships = []
        aliases = []
        for a in plan.files:
            f = self.db.get(MediaFile, a.file_id)
            mapped = [episode_for(self.db, work, a.season, n).id for n in a.episodes]
            if a.absolute:
                alias = self.db.get(EpisodeAlias, (work.id, a.absolute))
                if alias and alias.episode_id != mapped[0]:
                    conflict("Absolute episode number already assigned")
                if not alias:
                    self.db.add(
                        EpisodeAlias(
                            work_id=work.id, absolute=a.absolute, episode_id=mapped[0]
                        )
                    )
                    aliases.append([work.id, a.absolute])
            if a.file_id in transfers:
                moved.append(history.transfer(self.db, f.library_item.work, mapped[0]))
            cover(f, mapped)
            f.library_item = target
            if f.root_id and not self.db.scalar(
                select(LibraryMembership).filter_by(
                    library_id=f.root.library_id, work_id=work.id
                )
            ):
                entry = LibraryMembership(library_id=f.root.library_id, work_id=work.id)
                self.db.add(entry)
                memberships.append(entry)
            m = self.db.get(FileMatch, f.id) or FileMatch(file_id=f.id)
            m.state = "verified"
            m.locked = True
            m.evidence = {"reason": "Manual confirmation"}
            self.db.add(m)
            self.db.flush()
        self.db.expire_all()
        for row in before:
            src = self.db.get(LibraryItem, row["item"])
            if not src.media_files:
                src.status = LibraryItemStatus.ARCHIVED
        self.db.flush()
        event = CatalogChange(
            action="match",
            before={"rows": before, "token": plan.token, "target_status": old_status},
            after={
                "work_id": work.id,
                "rows": self.snapshot(ids),
                "memberships": [m.id for m in memberships],
                "aliases": aliases,
                "transfers": moved,
            },
        )
        self.db.add(event)
        self.db.commit()
        return {"change_id": event.id, "work_id": work.id}

    def undo(self, change_id: int):
        event = self.db.get(CatalogChange, change_id)
        if not event or event.action != "match" or event.undone:
            conflict("Change no longer available")
        before = event.before["rows"]
        if self.snapshot([r["id"] for r in before]) != event.after["rows"]:
            conflict("The files have changed since confirmation")
        target = self.db.get(MediaWork, event.after["work_id"]).library_item
        target.status = LibraryItemStatus(event.before["target_status"])
        for row in before:
            src = self.db.get(LibraryItem, row["item"])
            if (
                not src
                or src.work_id != row["work"]
                or any(t.active_key for t in src.download_tasks)
            ):
                conflict("Original item changed")
            src.status = LibraryItemStatus(row["status"])
            f = self.db.get(MediaFile, row["id"])
            f.library_item = src
            cover(f, row["episodes"])
            m = self.db.get(FileMatch, row["id"])
            if row["state"]:
                m.state = row["state"]
                m.locked = row["lock"]
                m.evidence = row["evidence"]
            else:
                self.db.delete(m)
        for entry in event.after.get("transfers", []):
            history.restore(self.db, entry)
        for mid in event.after["memberships"]:
            membership = self.db.get(LibraryMembership, mid)
            if membership and membership.work_id == target.work_id:
                self.db.delete(membership)
        for pair in event.after["aliases"]:
            alias = self.db.get(EpisodeAlias, tuple(pair))
            if alias:
                self.db.delete(alias)
        event.undone = True
        self.db.commit()
        return {"undone": True}
