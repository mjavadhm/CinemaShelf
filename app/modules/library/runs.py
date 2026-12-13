"""Resumable, user-driven analysis. Only evidence is updated by a step."""

from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.orm import Session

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
    return {"id": run.id, "total": len(run.before["ids"]), **run.after} if run else None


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
        path = Path(file.file_path)
        work = file.library_item.work
        parsed = parse(path, work.work_type == WorkType.SHOW)
        kind = WorkType.SHOW if parsed.series else work.work_type
        last = db.scalar(select(func.max(LLMUsageLog.id))) or 0
        _, evidence = await matcher.recommend(parsed, path, kind, [])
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
    match = db.get(FileMatch, fid)
    file = db.get(MediaFile, fid)
    if evidence and file and not (match and match.locked):
        match = match or FileMatch(file_id=fid, state="review")
        match.evidence = evidence
        if evidence.get(
            "suggestion"
        ) != file.library_item.work.tmdb_id or not evidence.get("suggestion"):
            match.state = "review"
        db.add(match)
    run.after = {
        "position": position + 1,
        "status": "done" if position + 1 == len(run.before["ids"]) else "running",
        "cost": cost,
        "calls": matcher.calls,
    }
    db.commit()
    return info(run)
