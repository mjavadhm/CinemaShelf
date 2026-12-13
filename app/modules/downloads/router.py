"""FastAPI HTTP endpoints for the downloads module."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.core.database import get_db_session
from app.core.errors import ProviderUnavailableError
from app.modules.downloads.importing import import_completed
from app.modules.downloads.queue import DownloadQueue
from app.modules.downloads.schemas import (
    DownloadSettings,
    SelectionRequest,
    SelectionResult,
)
from app.modules.downloads.service import DownloadsService
from app.modules.sources.models import DownloadTaskStatus
from app.modules.sources.schemas import (
    Aria2StatsResponse,
    DownloadTaskCreate,
    DownloadTaskResponse,
    SpeedLimitRequest,
)
from app.modules.sources.service import SourcesService

router = APIRouter(prefix="/downloads", tags=["downloads"])


def get_sources_service(
    session: Annotated[Session, Depends(get_db_session)],
) -> SourcesService:
    """Dependency injector for SourcesService."""
    return SourcesService(session=session)


@router.post("/select-release", response_model=SelectionResult)
def select_release(
    request: SelectionRequest,
    session: Annotated[Session, Depends(get_db_session)],
) -> SelectionResult:
    """Preview a matching release without submitting a transfer."""
    return DownloadsService(session).select_release(request)


@router.post(
    "",
    response_model=DownloadTaskResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_download_task(
    request: DownloadTaskCreate,
    service: Annotated[SourcesService, Depends(get_sources_service)],
    start_immediately: Annotated[
        bool | None,
        Query(
            description="If false, queues the download for the background night scheduler."
        ),
    ] = None,
) -> DownloadTaskResponse:
    """Queue or start a new download task with Aria2."""
    task = service.create_download_task(request, start_immediately=start_immediately)
    return DownloadTaskResponse.model_validate(task)


@router.get("", response_model=list[DownloadTaskResponse])
def list_download_tasks(
    service: Annotated[SourcesService, Depends(get_sources_service)],
    status: Annotated[
        DownloadTaskStatus | None, Query(description="Filter by status")
    ] = None,
    library_item_id: Annotated[
        int | None, Query(description="Filter by library item")
    ] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[DownloadTaskResponse]:
    """List active and historical download tasks."""
    tasks = service.list_tasks(
        status=status,
        library_item_id=library_item_id,
        limit=limit,
        offset=offset,
    )
    return [DownloadTaskResponse.model_validate(t) for t in tasks]


@router.get("/stats", response_model=Aria2StatsResponse)
def get_aria2_stats(
    service: Annotated[SourcesService, Depends(get_sources_service)],
) -> Aria2StatsResponse:
    """Fetch global download speeds and task counts from Aria2."""
    try:
        stats = service.get_aria2_stats()
        return Aria2StatsResponse(
            is_online=True,
            download_speed=stats.download_speed,
            upload_speed=stats.upload_speed,
            num_active=stats.num_active,
            num_waiting=stats.num_waiting,
            num_stopped=stats.num_stopped,
        )
    except ProviderUnavailableError:
        return Aria2StatsResponse(
            is_online=False,
            download_speed=0,
            upload_speed=0,
            num_active=0,
            num_waiting=0,
            num_stopped=0,
        )


@router.post("/speed-limit", status_code=status.HTTP_204_NO_CONTENT)
def set_speed_limit(
    request: SpeedLimitRequest,
    service: Annotated[SourcesService, Depends(get_sources_service)],
) -> Response:
    """Update global Aria2 download bandwidth limit in KB/s (0 = unlimited)."""
    service.set_speed_limit(request.max_download_limit_kb)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/settings")
def download_settings(
    service: Annotated[SourcesService, Depends(get_sources_service)],
) -> DownloadSettings:
    return DownloadQueue(service).settings()


@router.put("/settings")
def save_settings(
    request: DownloadSettings,
    service: Annotated[SourcesService, Depends(get_sources_service)],
) -> DownloadSettings:
    return DownloadQueue(service).save(request)


@router.post("/{id}/retry")
def retry(
    id: int, service: Annotated[SourcesService, Depends(get_sources_service)]
) -> DownloadTaskResponse:
    return DownloadTaskResponse.model_validate(
        DownloadQueue(service).control(id, "retry")
    )


@router.post("/{id}/retry-import")
def retry_import(
    id: int, service: Annotated[SourcesService, Depends(get_sources_service)]
) -> DownloadTaskResponse:
    return DownloadTaskResponse.model_validate(
        import_completed(service.session, service.get_task(id))
    )


@router.get("/{id}", response_model=DownloadTaskResponse)
def get_download_task(
    id: int,
    service: Annotated[SourcesService, Depends(get_sources_service)],
) -> DownloadTaskResponse:
    """Retrieve status and metadata of a specific download task."""
    task = service.get_task(id)
    return DownloadTaskResponse.model_validate(task)


@router.post("/{id}/pause", response_model=DownloadTaskResponse)
def pause_download_task(
    id: int,
    service: Annotated[SourcesService, Depends(get_sources_service)],
) -> DownloadTaskResponse:
    """Pause an active download in Aria2."""
    task = service.pause_download(id)
    return DownloadTaskResponse.model_validate(task)


@router.post("/{id}/resume", response_model=DownloadTaskResponse)
def resume_download_task(
    id: int,
    service: Annotated[SourcesService, Depends(get_sources_service)],
) -> DownloadTaskResponse:
    """Resume a paused download or start a queued task in Aria2."""
    task = service.resume_download(id)
    return DownloadTaskResponse.model_validate(task)


@router.delete("/{id}", response_model=DownloadTaskResponse)
def cancel_download_task(
    id: int,
    service: Annotated[SourcesService, Depends(get_sources_service)],
) -> DownloadTaskResponse:
    """Cancel and remove a download task."""
    task = service.cancel_download(id)
    return DownloadTaskResponse.model_validate(task)
