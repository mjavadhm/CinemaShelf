from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db_session

from . import runs
from .review import MatchPlan, Review

router = APIRouter(prefix="/matching", tags=["matching"])
DB = Annotated[Session, Depends(get_db_session)]


@router.get("/proposals")
def proposals(db: DB):
    return Review(db).audit()


@router.put("/locks/{file_id}")
def lock(file_id: int, locked: bool, db: DB):
    return Review(db).lock(file_id, locked)


@router.post("/preview")
def preview(plan: MatchPlan, db: DB):
    return Review(db).preview(plan)


@router.post("/apply")
def apply(plan: MatchPlan, db: DB):
    return Review(db).apply(plan)


@router.post("/changes/{change_id}/undo")
def undo(change_id: int, db: DB):
    return Review(db).undo(change_id)


@router.post("/runs")
def start(db: DB):
    return runs.start(db)


@router.get("/runs/latest")
def latest(db: DB):
    return runs.info(runs.latest(db))


@router.get("/runs/{run_id}")
def progress(db: DB, run_id: int):
    return runs.info(runs.get_run(db, run_id))


@router.post("/runs/{run_id}/control")
def control(db: DB, run_id: int, action: Literal["pause", "resume", "cancel"]):
    return runs.control(db, run_id, action)


@router.post("/runs/{run_id}/step")
async def step(db: DB, run_id: int, position: int):
    return await runs.step(db, run_id, position)


@router.post("/proposals/{file_id}/check")
async def check(db: DB, file_id: int):
    return await runs.check(db, file_id)
