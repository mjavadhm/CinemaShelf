from collections import Counter
from io import BytesIO
from threading import Event
from time import monotonic, sleep

import httpx
import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy.orm import Session

from app.adapters.metadata_providers.artwork import ArtworkCache
from app.core.config import get_settings
from app.core.database import get_db_session
from app.core.errors import ApplicationError
from app.jobs.artwork import ArtworkQueue
from app.main import create_app
from app.modules.metadata.models import MediaWork, WorkType
from app.modules.metadata.router import get_artwork_queue
from app.modules.metadata.schemas import ArtworkControl, ArtworkTask


def tasks(n: int) -> list[ArtworkTask]:
    return [
        ArtworkTask(kind="Poster", item_id=i, title=str(i), path=f"/p{i}.jpg")
        for i in range(1, n + 1)
    ]


def wait_for(predicate):
    until = monotonic() + 8
    while not predicate():
        if monotonic() > until:
            pytest.fail("Queue did not reach expected state")
        sleep(0.01)


def make_queue(tmp_path, handler):
    return ArtworkQueue(
        ArtworkCache(tmp_path, True),
        tmp_path,
        httpx.Client(transport=httpx.MockTransport(handler)),
    )


@pytest.fixture()
def jpg():
    stream = BytesIO()
    Image.new("RGB", (300, 450), "tan").save(stream, "JPEG")
    return stream.getvalue()


def test_pause_resize_and_recover(tmp_path, jpg):
    gate = Event()
    calls = Counter()

    def handler(request):
        calls[request.url.path] += 1
        assert gate.wait(5)
        return httpx.Response(200, content=jpg)

    queue = make_queue(tmp_path, handler)
    try:
        job = queue.start(tasks(12), 2)
        wait_for(lambda: len(queue.status().active) == 2)
        with pytest.raises(ApplicationError):
            queue.start(tasks(1), 1)
        queue.control(ArtworkControl(job_id=job.job_id, action="resize", concurrency=4))
        wait_for(lambda: len(queue.status().active) == 4)
        assert (
            queue.control(ArtworkControl(job_id=job.job_id, action="pause")).phase
            == "pausing"
        )
        gate.set()
        wait_for(lambda: queue.status().phase == "paused")
        assert queue.status().processed == 4
    finally:
        gate.set()
        queue.close()

    queue = make_queue(tmp_path, handler)
    try:
        assert queue.status().phase == "paused"
        assert queue.status().concurrency == 4
        queue.control(ArtworkControl(job_id=job.job_id, action="resume"))
        wait_for(lambda: queue.status().phase == "completed")
        assert queue.status().successes == 12
        assert len(calls) == 12 and max(calls.values()) == 1
    finally:
        queue.close()


def test_restart_running_and_cancel(tmp_path, jpg):
    gate = Event()

    def handler(request):
        gate.wait(3)
        return httpx.Response(200, content=jpg)

    queue = make_queue(tmp_path, handler)
    job = queue.start(tasks(10), 1)
    wait_for(lambda: len(queue.status().active) == 1)
    from threading import Thread

    closer = Thread(target=queue.close)
    closer.start()
    wait_for(lambda: queue.closing)
    gate.set()
    closer.join(5)
    assert not closer.is_alive()
    gate.clear()
    queue = make_queue(tmp_path, handler)
    try:
        wait_for(lambda: len(queue.status().active) == 1)
        assert queue.status().processed == 1
        assert queue.status().active[0].item_id == 2
        queue.control(ArtworkControl(job_id=job.job_id, action="cancel"))
        gate.set()
        wait_for(lambda: queue.status().phase == "cancelled")
        assert queue.status().processed == 2
    finally:
        gate.set()
        queue.close()


def test_rate_limit_and_permanent_failure(tmp_path, jpg):
    calls = Counter()

    def handler(request):
        name = request.url.path.split("/")[-1]
        calls[name] += 1
        if name == "p1.jpg" and calls[name] == 1:
            return httpx.Response(429, headers={"Retry-After": "1"})
        if name == "p2.jpg":
            return httpx.Response(404)
        return httpx.Response(200, content=jpg)

    queue = make_queue(tmp_path, handler)
    try:
        queue.start(tasks(5), 4)
        wait_for(lambda: queue.status().cooldown_seconds > 0)
        assert queue.status().effective == 2
        wait_for(lambda: queue.status().phase == "completed")
        assert queue.status().retries == 1
        assert queue.status().successes == 4
        assert [x.item_id for x in queue.status().failed] == [2]
        assert calls["p1.jpg"] == 2 and calls["p2.jpg"] == 1
    finally:
        queue.close()


def test_queue_api_validates_catalog_and_bounds(
    tmp_path, db_session: Session, jpg, monkeypatch
):
    monkeypatch.setattr(get_settings(), "poster_cache_dir", tmp_path)
    db_session.add(
        MediaWork(
            tmdb_id=1, title="Sample", work_type=WorkType.MOVIE, poster_path="/abc.jpg"
        )
    )
    db_session.commit()
    queue = make_queue(tmp_path, lambda request: httpx.Response(200, content=jpg))
    app = create_app()
    app.dependency_overrides[get_db_session] = lambda: db_session
    app.dependency_overrides[get_artwork_queue] = lambda: queue
    url = "/api/metadata/artwork/queue"
    try:
        with TestClient(app) as client:
            items = [{"kind": "Poster", "item_id": 1}] * 2
            for value in (0, 17):
                assert (
                    client.post(
                        url, json={"items": items, "concurrency": value}
                    ).status_code
                    == 422
                )
            assert (
                client.post(
                    url, json={"items": [{"kind": "Bad", "item_id": 1}]}
                ).status_code
                == 409
            )
            response = client.post(url, json={"items": items})
            assert response.status_code == 202
            assert response.json()["total"] == 1
            assert response.json()["concurrency"] == 4
            wait_for(lambda: queue.status().phase == "completed")
            assert client.get(url).json()["successes"] == 1
            assert (
                client.post(
                    url + "/control", json={"job_id": "old", "action": "resume"}
                ).status_code
                == 409
            )
    finally:
        queue.close()
