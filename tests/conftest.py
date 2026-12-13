"""Shared pytest fixtures using isolated in-memory or temporary SQLite databases."""

from collections.abc import Generator

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

import app.modules.downloads.models
import app.modules.integrations.models
import app.modules.library.models
import app.modules.llm.models
import app.modules.metadata.models
import app.modules.personal.models
import app.modules.playback.models
import app.modules.sources.models  # noqa: F401
from app.core.config import get_settings
from app.core.database import Base


@pytest.fixture(autouse=True)
def isolate_background_queue(monkeypatch: pytest.MonkeyPatch) -> None:
    """API test lifespans must never dispatch the user’s pending downloads."""
    monkeypatch.setattr(get_settings(), "runner_enabled", False)


@pytest.fixture()
def db_session() -> Generator[Session, None, None]:
    """Provide an isolated in-memory SQLite session for unit/integration tests."""
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    testing_session_local = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    session = testing_session_local()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)
