"""Resumable, user-driven analysis. Only evidence is updated by a step."""

from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.orm import Session, object_session

from app.modules.llm.models import LLMUsageLog
from app.modules.metadata.models import WorkType
from app.modules.metadata.service import MetadataService

from .matching import Matcher
from .models import CatalogChange, FileMatch, MediaFile
from .recognition import parse
from .review import conflict


def latest(db: Session):
    return db.scalar(
        select(CatalogChange)
        .filter_by(action="audit")
        .order_by(CatalogChange.id.desc())
    )


def start(db: Session):
    prev = latest(db)
    if prev and prev.after["status"] in ("running", "paused"):
        return info(prev)
    locked = select(FileMatch.file_id).where(FileMatch.locked)
    ids = list(
        db.scalars(
            select(MediaFile.id)
            .where(MediaFile.id.not_in(locked))
            .order_by(MediaFile.id)
        )
    )
    run = CatalogChange(
        action="audit",
        before={"ids": ids},
        after={
            "position": 0,
            "calls": 0,
            "cost": 0.0,
            "status": "running" if ids else "done",
        },
    )
    db.add(run)
    db.commit()
    return info(run)


def info(run: CatalogChange | None):
    if not run:
        return None
    ids = run.before["ids"]
    pos = run.after["position"]
    current = None
    db = object_session(run)
    if db and pos < len(ids) and run.after["status"] in ("running", "paused"):
        file = db.get(MediaFile, ids[pos])
        if file:
            work = file.library_item.work
            current = {
                "title": work.title,
                "year": work.release_year,
                "file": file.file_name,
            }
    return {"id": run.id, "total": len(ids), "current": current, **run.after}


def get_run(db: Session, run_id: int):
    run = db.get(CatalogChange, run_id)
    if not run or run.action != "audit":
        conflict("Unknown analysis")
    return run


def control(db: Session, run_id: int, action: str):
    run = get_run(db, run_id)
    if run.after["status"] in ("running", "paused"):
        run.after = {
            **run.after,
            "status": {"pause": "paused", "resume": "running", "cancel": "cancelled"}[
                action
            ],
        }
        db.commit()
    return info(run)


async def inspect_file(file: MediaFile, matcher: Matcher):
    path = Path(file.file_path)
    work = file.library_item.work
    parsed = parse(path, work.work_type == WorkType.SHOW)
    kind = WorkType.SHOW if parsed.series else work.work_type
    selected, evidence = await matcher.recommend(parsed, path, kind, [], current=work)
    verified = bool(
        selected
        and selected.tmdb_id == work.tmdb_id
        and kind == work.work_type
        and not parsed.conflict
        and (kind == WorkType.MOVIE or file.episode_ids)
    )
    evidence.update(
        checked_work=work.id,
        checked_tmdb=work.tmdb_id,
        filename=file.file_name,
        confirmed=verified,
    )
    return evidence


def record(db: Session, file: MediaFile, evidence: dict):
    match = db.get(FileMatch, file.id)
    if (
        (match and match.locked)
        or evidence["checked_work"] != file.library_item.work_id
        or evidence["filename"] != file.file_name
    ):
        return False
    if evidence["search"] != "ok":
        return False
    match = match or FileMatch(file_id=file.id)
    match.evidence = evidence
    match.state = "verified" if evidence["confirmed"] else "review"
    db.add(match)
    return True


async def check(db: Session, file_id: int):
    file = db.get(MediaFile, file_id)
    match = db.get(FileMatch, file_id)
    if not file or (match and match.locked):
        conflict("File missing or locked")
    evidence = await inspect_file(file, Matcher(db, MetadataService(db)))
    db.rollback()
    file = db.get(MediaFile, file_id)
    if not file or (not record(db, file, evidence) and evidence["search"] == "ok"):
        conflict("File changed during search")
    db.commit()
    return evidence


async def step(db: Session, run_id: int, position: int):
    run = get_run(db, run_id)
    state = run.after
    if state["status"] != "running" or state["position"] != position:
        return info(run)
    fid = run.before["ids"][position]
    file = db.get(MediaFile, fid)
    match = db.get(FileMatch, fid)
    matcher = Matcher(db, MetadataService(db))
    matcher.calls = state["calls"]
    cost = state["cost"]
    evidence = None
    if file and not (match and match.locked):
        name = file.file_name
        last = db.scalar(select(func.max(LLMUsageLog.id))) or 0
        evidence = await inspect_file(file, matcher)
        if matcher.calls > state["calls"]:
            cost += (
                db.scalar(
                    select(func.sum(LLMUsageLog.cost_usd)).where(
                        LLMUsageLog.agent_type == "LIBRARY_MATCH", LLMUsageLog.id > last
                    )
                )
                or 0
            )
    db.rollback()
    run = get_run(db, run_id)
    if run.after != state:
        return info(run)
    file = db.get(MediaFile, fid)
    outcome = "skipped"
    if evidence and file:
        if record(db, file, evidence):
            outcome = "verified" if evidence["confirmed"] else "review"
        elif evidence["search"] != "ok":
            outcome = "unavailable"
    counts = dict(state.get("counts", {}))
    counts[outcome] = counts.get(outcome, 0) + 1
    run.after = {
        "counts": counts,
        "previous": {"file": name, "result": outcome, "reason": evidence["reason"]}
        if evidence
        else None,
        "position": position + 1,
        "status": "done" if position + 1 == len(run.before["ids"]) else "running",
        "cost": cost,
        "calls": matcher.calls,
    }
    db.commit()
    return info(run)
