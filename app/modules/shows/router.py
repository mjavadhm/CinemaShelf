from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db_session

from .downloads import plan
from .schemas import DownloadBatch, PersonalEdit, WatchBatch
from .service import Shows

router = APIRouter(prefix="/shows/{work_id}", tags=["shows"])


def series(work_id: int, db: Annotated[Session, Depends(get_db_session)]):
    return Shows(db, work_id)


Show = Annotated[Shows, Depends(series)]


@router.get("/overview")
def overview(show: Show):
    return show.overview()


@router.post("/seasons/{number}/refresh")
async def refresh(number: int, show: Show):
    return await show.refresh(number)


@router.patch("/personal")
def edit(body: PersonalEdit, show: Show):
    return show.edit(body)


@router.post("/watch/preview")
def preview(body: WatchBatch, show: Show):
    return show.watch(body, False)


@router.post("/watch/apply")
def apply(body: WatchBatch, show: Show):
    return show.watch(body, True)


@router.post("/watch/{change_id}/undo")
def undo(change_id: int, show: Show):
    return show.undo(change_id)


@router.post("/downloads/preview")
def preview_download(body: DownloadBatch, show: Show):
    return plan(show, body, False)


@router.post("/downloads/apply")
def download(body: DownloadBatch, show: Show):
    return plan(show, body, True)
