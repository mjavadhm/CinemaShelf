"""Selection over discovered releases, independent of transfer scheduling."""

from sqlalchemy.orm import Session

from app.adapters.zarfilm.client import (
    ZarfilmBrowserClient,
    ZarfilmReleaseCandidate,
    detect_x265,
)
from app.core.config import get_settings
from app.core.errors import ApplicationError
from app.modules.downloads.schemas import SelectionRequest, SelectionResult
from app.modules.llm.service import LLMService
from app.modules.metadata.repository import MetadataRepository
from app.modules.sources.models import ReleaseProvider, SourceRelease
from app.modules.sources.repository import SourcesRepository


def eligible(release: SourceRelease, request: SelectionRequest) -> bool:
    if release.episode_id != request.episode_id or not release.download_url.strip():
        return False
    if not request.allow_dubbed and release.is_dubbed:
        return False
    if request.require_persian_sub and not release.has_persian_sub:
        return False
    return (request.min_size_bytes is None and request.max_size_bytes is None) or (
        release.size_bytes is not None
        and release.size_bytes >= (request.min_size_bytes or 1)
        and (
            request.max_size_bytes is None
            or release.size_bytes <= request.max_size_bytes
        )
    )


def candidate(release: SourceRelease) -> ZarfilmReleaseCandidate:
    label = release.quality_label or ""
    return ZarfilmReleaseCandidate(
        download_url=release.download_url,
        quality_label=label,
        resolution=release.resolution,
        encoder=release.encoder,
        size_text=release.size_text,
        size_bytes=release.size_bytes,
        is_dubbed=release.is_dubbed,
        has_persian_sub=release.has_persian_sub,
        is_x265=detect_x265(label) or detect_x265(release.download_url.split("?")[0]),
    )


class DownloadsService:
    def __init__(self, session: Session) -> None:
        self.sources = SourcesRepository(session)
        self.metadata = MetadataRepository(session)
        self.llm = LLMService(session)

    def select_release(
        self, request: SelectionRequest, *, fresh_only: bool = False
    ) -> SelectionResult:
        work = self.metadata.get_work_by_id(request.work_id)
        if work is None:
            raise ApplicationError("work_not_found", "Film not found.", 404)
        rows = (
            self.sources.list_releases_for_work(work.id, request.episode_id)
            if request.episode_id
            else self.sources.list_releases_for_work(work.id)
        )
        choices = sorted(
            (
                row
                for row in rows
                if eligible(row, request)
                and (not fresh_only or row.provider == ReleaseProvider.ZARFILM)
            ),
            key=lambda row: (
                row.quality_label or "",
                row.encoder or "",
                row.size_bytes or 0,
                row.id,
            ),
        )
        if not choices:
            raise ApplicationError(
                "no_matching_release", "No release matches these filters.", 409
            )
        ids = [row.id for row in choices]
        options = [candidate(row) for row in choices]
        settings = get_settings()
        if request.mode == "smart":
            # Never include the signed link or scraped HTML in the model input.
            descriptions = [
                {
                    "quality_label": option.quality_label or option.resolution,
                    "encoder": option.encoder,
                    "size_text": option.size_text
                    or (f"{option.size_bytes} bytes" if option.size_bytes else ""),
                    "section_type": "Dubbed" if option.is_dubbed else "Original",
                    "desc_text": f"Persian subtitles: {option.has_persian_sub}, x265: {option.is_x265}",
                }
                for option in options
            ]
            index, reason = self.llm.select_best_quality(
                work.title,
                work.release_year,
                descriptions,
                request.preference.strip()
                or f"{request.preferred_quality}, prefer x265: {request.prefer_x265}",
            )
            if index is not None:
                return SelectionResult(
                    release_id=ids[index],
                    method="smart",
                    fallback=False,
                    reason=reason or "Selected by the model.",
                )

        selected = ZarfilmBrowserClient(settings=settings).pick_best_release(
            options,
            preferred_quality=request.preferred_quality,
            prefer_x265=request.prefer_x265,
        )
        if selected is None:
            raise ApplicationError("no_matching_release", "No suitable release.", 409)
        return SelectionResult(
            release_id=ids[options.index(selected)],
            method="auto",
            fallback=request.mode == "smart",
            reason=f"Ranked by subtitles, audio, {request.preferred_quality} and codec.",
        )
