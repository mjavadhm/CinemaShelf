"""Contracts for release selection before starting a transfer."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class Quality(BaseModel):
    model_config = ConfigDict(extra="forbid")
    preferred_quality: str = Field(default="1080p", min_length=1, max_length=32)
    prefer_x265: bool = True
    min_size_bytes: int | None = Field(default=None, gt=0)
    preference: str = Field(default="", max_length=1500)
    allow_dubbed: bool = True
    require_persian_sub: bool = False
    max_size_bytes: int | None = Field(default=None, gt=0)

    @model_validator(mode="after")
    def check_range(self) -> "Quality":
        if (
            self.min_size_bytes
            and self.max_size_bytes
            and self.min_size_bytes > self.max_size_bytes
        ):
            raise ValueError("Minimum size exceeds maximum")
        return self


class DownloadSettings(Quality):
    mode: Literal["manual", "auto", "smart"] = "manual"
    destination_dir: str = Field(min_length=1, max_length=1000)
    max_concurrent: int = Field(default=2, ge=1, le=16)
    speed_kb: int = Field(default=0, ge=0, le=10000000)
    night_enabled: bool = True
    start_hour: int = Field(default=2, ge=0, le=23)
    end_hour: int = Field(default=7, ge=0, le=23)


class SelectionRequest(Quality):
    episode_id: int | None = Field(default=None, gt=0)
    work_id: int = Field(gt=0)
    mode: Literal["smart", "auto"]


class SelectionResult(BaseModel):
    release_id: int
    method: Literal["smart", "auto"]
    fallback: bool
    reason: str
