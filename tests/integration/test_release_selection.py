"""Quality selection over stored releases, without a live provider or daemon."""

import json
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.database import get_db_session
from app.main import app
from app.modules.downloads.schemas import SelectionRequest
from app.modules.downloads.service import DownloadsService
from app.modules.llm.models import LLMModel, LLMProvider
from app.modules.llm.service import LLMService
from app.modules.metadata.models import MediaWork, WorkType
from app.modules.sources.models import DownloadTask, ReleaseProvider, SourceRelease


def seed(db: Session) -> tuple[int, int, int]:
    work = MediaWork(title="Fixture", tmdb_id=42, work_type=WorkType.MOVIE)
    db.add(work)
    db.flush()
    releases = [
        SourceRelease(
            work_id=work.id,
            provider=ReleaseProvider.ZARFILM,
            quality_label=label,
            resolution=label,
            size_bytes=size,
            has_persian_sub=True,
            is_dubbed=dub,
            download_url=f"https://example.org/{i}?secret=private",
        )
        for i, (label, size, dub) in enumerate(
            [
                ("1080p", 900, False),
                ("720p", 600, False),
                ("2160p", 2000, False),
                ("480p", None, False),
                ("360p", 400, True),
            ]
        )
    ]
    db.add_all(releases)
    db.commit()
    return work.id, releases[0].id, releases[1].id


def test_preview_api_without_model(db_session: Session) -> None:
    work_id, high, _ = seed(db_session)
    payload = {"work_id": work_id, "max_size_bytes": 1000, "allow_dubbed": False}
    endpoint = "/api/downloads/select-release"
    with (
        patch.dict(app.dependency_overrides, {get_db_session: lambda: db_session}),
        TestClient(app) as client,
    ):
        for mode in ("auto", "smart"):
            result = client.post(endpoint, json={**payload, "mode": mode})
            assert result.status_code == 200
            assert result.json()["release_id"] == high
            assert result.json()["fallback"] == (mode == "smart")
            assert result.json()["method"] == "auto"
            assert "private" not in result.text
        blocked = client.post(
            endpoint, json={**payload, "max_size_bytes": 500, "mode": "smart"}
        )
        assert blocked.status_code == 409
        assert blocked.json()["error"]["code"] == "no_matching_release"
    assert db_session.query(DownloadTask).count() == 0


def test_invalid_choice_then_valid_then_outage(db_session: Session) -> None:
    work_id, high, low = seed(db_session)
    provider = LLMProvider(name="Fake", base_url="https://example.invalid/v1")
    db_session.add(provider)
    db_session.flush()
    for i in range(3):
        db_session.add(
            LLMModel(provider_id=provider.id, model_name=str(i), priority=i + 1)
        )
    db_session.commit()
    indices = iter([True, 7, 1])
    calls = []

    def respond(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        calls.append(body["model"])
        content = json.dumps({"selected_index": next(indices)})
        return httpx.Response(
            200, json={"choices": [{"message": {"content": content}}]}
        )

    selection = SelectionRequest(
        work_id=work_id,
        mode="smart",
        preference="720p please",
        max_size_bytes=1000,
        allow_dubbed=False,
        require_persian_sub=True,
    )
    service = DownloadsService(db_session)
    requests: list[bytes] = []
    with httpx.Client(
        transport=httpx.MockTransport(respond),
        event_hooks={"request": [lambda r: requests.append(r.content)]},
    ) as client:
        service.llm = LLMService(db_session, http_client=client)
        result = service.select_release(selection)
    assert (result.method, result.release_id, result.fallback) == ("smart", low, False)
    assert calls == ["0", "1", "2"]
    for raw in requests:
        assert b"private" not in raw
        prompt = json.loads(json.loads(raw)["messages"][1]["content"])
        assert prompt["user_quality_preference"] == "720p please"
        assert [row["quality"] for row in prompt["available_releases"]] == [
            "1080p",
            "720p",
        ]

    def offline(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("unavailable")

    with httpx.Client(transport=httpx.MockTransport(offline)) as client:
        service.llm = LLMService(db_session, http_client=client)
        result = service.select_release(selection)
    assert (result.method, result.release_id, result.fallback) == ("auto", high, True)
