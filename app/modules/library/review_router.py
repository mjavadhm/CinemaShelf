from typing import Annotated
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from app.core.database import get_db_session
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
