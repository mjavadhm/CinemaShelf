"""Persistent download preferences and transfer models."""

from sqlalchemy import JSON
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.modules.sources.models import DownloadTask, DownloadTaskStatus

__all__ = ["DownloadDefaults", "DownloadTask", "DownloadTaskStatus"]


class DownloadDefaults(Base):
    __tablename__ = "download_defaults"
    id: Mapped[int] = mapped_column(primary_key=True)
    values: Mapped[dict] = mapped_column(JSON)
