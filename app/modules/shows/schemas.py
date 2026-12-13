from datetime import date
from typing import Literal

from pydantic import BaseModel, Field

from app.modules.personal.models import WatchStatus


class WatchBatch(BaseModel):
    ids: list[int] = Field(min_length=1)
    action: Literal["watch", "unwatch", "rewatch"] = "watch"
    watched_date: date | None = None
    token: str | None = None


class PersonalEdit(BaseModel):
    season: int | None = Field(default=None, ge=0)
    episode_id: int | None = None
    rating: float | None = Field(default=None, ge=0, le=10)
    notes: str | None = Field(default=None, max_length=5000)
    status: WatchStatus | None = None
    is_anime: bool | None = None
    is_miniseries: bool | None = None
    numbering: Literal["season", "absolute"] | None = None


class DownloadEntry(BaseModel):
    episode_id: int
    url: str | None = Field(default=None, max_length=4000)
    release_id: int | None = None


class DownloadBatch(BaseModel):
    entries: list[DownloadEntry] = Field(min_length=1)
    schedule: Literal["now", "night"] = "night"
    mode: Literal["auto", "smart"] = "auto"
    quality: str = Field(default="1080p", min_length=1, max_length=32)
    preference: str = Field(default="", max_length=1500)
    token: str | None = None
