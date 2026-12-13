"""Run from the repo root with python -m ops.smoke_downloads [--live]."""

import argparse
import hashlib
import os
import secrets
import shutil
import socket
import subprocess
import threading
import time
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from pathlib import Path
from tempfile import TemporaryDirectory, TemporaryFile
from typing import Any
from unittest.mock import patch

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient


def wait_for(check: Callable[[], bool], label: str, seconds: int = 15) -> None:
    deadline = time.monotonic() + seconds
    while not check():
        if time.monotonic() >= deadline:
            raise TimeoutError(label)
        time.sleep(0.1)


def configure(root: Path, port: int) -> None:
    # Must run before importing app modules, which bind the session factory.
    os.environ.update(
        APP_ENV="smoke",
        DATABASE_URL=f"sqlite:///{root}/smoke.db",
        DATA_DIR=str(root),
        DOWNLOAD_DIR=str(root / "downloads"),
        POSTER_CACHE_DIR=str(root / "posters"),
        LOG_DIR=str(root / "logs"),
        ZARFILM_PROFILE_DIR=str(root / "zarfilm"),
        LETTERBOXD_PROFILE_DIR=str(root / "letterboxd"),
        ARIA2_RPC_URL=f"http://127.0.0.1:{port}/jsonrpc",
        ARIA2_RPC_SECRET=secrets.token_hex(24),
        SCHEDULER_ENABLED="true",
        RUNNER_ENABLED="true",
        SCHEDULER_POLL_INTERVAL_SECONDS="1",
        SCHEDULER_FORCE_RUN="true",
        LLM_ENABLED="false",
    )
    command.upgrade(Config("alembic.ini"), "head")


@contextmanager
def simulated(source: Path) -> Iterator[str]:
    from app.adapters.aria2.client import Aria2Client

    state = "active"
    target = source.parent / "downloads" / source.name

    def rpc(method: str, *params: Any) -> Any:
        nonlocal state
        if method in ("aria2.getVersion", "aria2.getGlobalStat"):
            return {}
        if method == "aria2.addUri":
            state = "active"
            if params[1]["out"] == "cancel.mkv":
                return "1111111111111111"
            assert Path(params[1]["dir"]) / params[1]["out"] == target
            return "0123456789abcdef"
        if method == "aria2.remove":
            state = "removed"
        elif method == "aria2.pause":
            state = "paused"
        elif method == "aria2.unpause":
            shutil.copyfile(source, target)
            state = "complete"
        elif method == "aria2.tellStatus":
            return {
                "gid": params[0],
                "status": state,
                "files": [{"path": str(target)}],
                "totalLength": str(source.stat().st_size),
                "completedLength": str(target.stat().st_size if target.exists() else 0),
            }
        else:
            raise ValueError(method)
        return params[0]

    with patch.object(Aria2Client, "_call", staticmethod(rpc)):
        yield f"http://fixture.invalid/{source.name}"


@contextmanager
def live_transfer(source: Path, port: int) -> Iterator[str]:
    import uvicorn
    from starlette.responses import FileResponse, Response
    from starlette.types import Receive, Scope, Send

    from app.adapters.aria2.client import PRIVATE_CONSOLE_FLAGS, Aria2Client

    async def serve(scope: Scope, receive: Receive, send: Send) -> None:
        if scope["path"] == "/denied":
            await Response(status_code=403)(scope, receive, send)
        else:
            await FileResponse(source)(scope, receive, send)

    # Serve exactly one generated file. FileResponse supports range requests.
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        server = uvicorn.Server(
            uvicorn.Config(
                serve,
                lifespan="off",
                log_level="warning",
                loop="asyncio",
            )
        )
        thread = threading.Thread(
            target=server.run, kwargs={"sockets": [sock]}, daemon=True
        )
        thread.start()
        try:
            wait_for(lambda: server.started, "local HTTP server")
            args = [
                "aria2c",
                *PRIVATE_CONSOLE_FLAGS,
                "--enable-rpc",
                "--rpc-listen-all=false",
                f"--rpc-listen-port={port}",
                "--file-allocation=none",
                "--max-download-limit=512K",
                "--split=1",
                "--no-netrc=true",
                "--rpc-secret=" + os.environ["ARIA2_RPC_SECRET"],
            ]
            env = {
                k: v for k, v in os.environ.items() if not k.lower().endswith("_proxy")
            }
            with (
                TemporaryFile() as output,
                subprocess.Popen(
                    args,
                    cwd=source.parent,
                    env=env,
                    stdout=output,
                    stderr=subprocess.STDOUT,
                ) as proc,
            ):
                try:
                    wait_for(Aria2Client().is_daemon_running, "isolated Aria2 RPC")
                    yield f"http://127.0.0.1:{sock.getsockname()[1]}/{source.name}"
                finally:
                    proc.terminate()
                    try:
                        proc.wait(timeout=5)
                    except subprocess.TimeoutExpired:
                        proc.kill()
                        proc.wait()
                    output.seek(0)
                    assert PRIVACY_MARKER.encode() not in output.read(), (
                        "A18: engine output leaked the URL"
                    )
        finally:
            server.should_exit = True
            thread.join(timeout=5)


def verify(client: TestClient, source: Path, url: str) -> None:
    from app.core.database import SessionLocal
    from app.jobs.runner import get_job_runner
    from app.modules.library.models import LibraryItem, LibraryItemStatus
    from app.modules.metadata.models import MediaWork, WorkType

    assert client.get("/health").json()["environment"] == "smoke"
    assert client.get("/api/downloads/stats").json()["is_online"]
    with SessionLocal() as db:
        work = MediaWork(work_type=WorkType.MOVIE, tmdb_id=1, title="Smoke")
        db.add(work)
        db.flush()
        item = LibraryItem(work_id=work.id, status=LibraryItemStatus.WANTED)
        db.add(item)
        db.commit()
        item_id = item.id
    immediate = client.post(
        "/api/downloads",
        json={
            "library_item_id": item_id,
            "download_url": url,
            "file_name": "cancel.mkv",
        },
    )
    immediate.raise_for_status()
    active = immediate.json()
    assert active["status"] == "ACTIVE"
    assert client.delete(f"/api/downloads/{active['id']}").json()["status"] == "REMOVED"
    wait_for(
        lambda: (
            get_job_runner().aria2.tell_status(active["aria2_gid"]).status == "removed"
        ),
        "cancellation",
    )
    with SessionLocal() as db:
        cancelled = db.get(LibraryItem, item_id)
        assert cancelled and not cancelled.media_files
        assert cancelled.status == LibraryItemStatus.WANTED
    result = client.post(
        "/api/downloads",
        params={"start_immediately": False},
        json={
            "library_item_id": item_id,
            "download_url": url,
            "file_name": source.name,
        },
    )
    result.raise_for_status()
    task = result.json()
    assert task["status"] == "QUEUED"
    path = f"/api/downloads/{task['id']}"
    wait_for(lambda: client.get(path).json()["status"] == "ACTIVE", "queue dispatch")
    assert client.post(path + "/pause").json()["status"] == "PAUSED"
    gid = client.get(path).json()["aria2_gid"]
    wait_for(
        lambda: get_job_runner().aria2.tell_status(gid).status == "paused", "pause"
    )
    assert client.post(path + "/resume").json()["status"] == "ACTIVE"
    wait_for(lambda: client.get(path).json()["status"] == "COMPLETED", "completion", 40)
    target = source.parent / "downloads" / source.name
    assert target.stat().st_size == source.stat().st_size
    assert (
        hashlib.sha256(target.read_bytes()).digest()
        == hashlib.sha256(source.read_bytes()).digest()
    )
    with SessionLocal() as db:
        loaded = db.get(LibraryItem, item_id)
        assert loaded and loaded.status == LibraryItemStatus.AVAILABLE
        assert [f.file_path for f in loaded.media_files] == [str(target)]


PRIVACY_MARKER = "cs7-test-only-private-marker"


def verify_private_failure(client: TestClient, url: str, item_id: int) -> None:
    response = client.post(
        "/api/downloads",
        json={
            "library_item_id": item_id,
            "allow_additional": True,
            "download_url": url.rsplit("/", 1)[0]
            + "/denied?signature="
            + PRIVACY_MARKER,
            "file_name": "denied.mkv",
        },
    )
    response.raise_for_status()
    path = f"/api/downloads/{response.json()['id']}"
    wait_for(
        lambda: client.get(path).json()["status"] == "NEEDS_ACTION", "A18 HTTP 403"
    )
    assert client.get(path).json()["error_code"] == "link_expired"
    assert PRIVACY_MARKER not in client.get("/api/downloads").text


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--live", action="store_true", help="use a private local aria2c process"
    )
    live = parser.parse_args().live
    if not __debug__:
        parser.error("checks require Python assertions")
    port = 1
    if live:
        if not shutil.which("aria2c"):
            parser.error("aria2c not found on PATH")
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
    with TemporaryDirectory(prefix="cinemashelf-check-") as directory:
        root = Path(directory).resolve()
        configure(root, port)
        from app.adapters.aria2.client import Aria2Client
        from app.main import app

        source = root / "fixture.1080p.mkv"
        source.write_bytes(os.urandom(4 * 1024 * 1024))
        transfer = live_transfer(source, port) if live else simulated(source)
        with (
            transfer as url,
            patch.object(Aria2Client, "start_local_daemon", return_value=False),
        ):
            for cycle in range(2):
                with TestClient(app) as client:
                    assert runner_count() == 1
                    if cycle == 0:
                        assert client.get("/api/downloads").json() == []
                        verify(client, source, url)
                    else:
                        tasks = client.get("/api/downloads").json()
                        assert sorted(task["status"] for task in tasks) == [
                            "COMPLETED",
                            "REMOVED",
                        ]
                        if live:
                            verify_private_failure(
                                client, url, tasks[0]["library_item_id"]
                            )
                assert runner_count() == 0
        if live:
            for log in (root / "logs").glob("*.log*"):
                assert PRIVACY_MARKER.encode() not in log.read_bytes(), (
                    "A18: application log leaked the URL"
                )
            print("PASS: A18 controlled HTTP 403, engine output and queue")
        print(
            "PASS:",
            "live aria2c" if live else "simulated RPC",
            "queue, controls, hash, import, restart",
        )


def runner_count() -> int:
    return sum(
        t.name == "CinemaShelf-BackgroundJobRunner" for t in threading.enumerate()
    )


if __name__ == "__main__":
    main()
