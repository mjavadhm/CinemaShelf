"""Single-process, restartable archive queue independent of film downloads."""

import logging
from collections import deque
from email.utils import parsedate_to_datetime
from math import ceil
from pathlib import Path
from tempfile import NamedTemporaryFile
from threading import Condition, Thread
from time import monotonic, time
from uuid import uuid4

import httpx
from pydantic import BaseModel, Field

from app.adapters.metadata_providers.artwork import ArtworkCache
from app.core.errors import ApplicationError
from app.modules.metadata.schemas import ArtworkControl, ArtworkStatus, ArtworkTask

log = logging.getLogger(__name__)


class Snapshot(BaseModel):
    job_id: str = ""
    phase: str = "idle"
    items: list[ArtworkTask] = []
    remaining: list[int] = []
    failures: list[int] = []
    attempts: dict[int, int] = {}
    retries: int = 0
    concurrency: int = Field(default=4, ge=1, le=16)
    effective: int = Field(default=4, ge=1, le=16)
    cooldown: float = 0


def retry_delay(response: httpx.Response) -> float:
    value = response.headers.get("Retry-After", "")
    try:
        if value.isdigit():
            return max(1, float(int(value)))
        return max(1, parsedate_to_datetime(value).timestamp() - time())
    except (TypeError, ValueError, OverflowError, OSError):
        return 5


class ArtworkQueue:
    def __init__(
        self, cache: ArtworkCache, directory: Path, client: httpx.Client | None = None
    ):
        self.cache = cache
        self.file = directory / "artwork-queue-v1.json"
        self.lock = Condition()
        self.state = Snapshot()
        self.pending: deque[int] = deque()
        self.active: set[int] = set()
        self.recent: deque[ArtworkTask] = deque(maxlen=128)
        self.samples: deque[tuple[float, int, bool]] = deque()
        self.started = monotonic()
        self.closing = False
        self.error: str | None = None
        self.streak = 0
        self.client = client or httpx.Client(
            limits=httpx.Limits(max_connections=16, max_keepalive_connections=16)
        )
        self.threads: list[Thread] = []
        if self.file.exists():
            try:
                state = Snapshot.model_validate_json(self.file.read_bytes())
                if any(
                    i < 0 or i >= len(state.items)
                    for i in state.remaining + state.failures
                ):
                    raise ValueError("Invalid archive checkpoint")
                self.state = state
                self.pending.extend(state.remaining)
            except (ValueError, OSError):
                self.error = "Unable to restore the previous queue. Check the archive and start again."
        if self.state.phase == "running":
            with self.lock:
                self._workers()

    def _workers(self) -> None:
        while len(self.threads) < self.state.concurrency:
            thread = Thread(target=self._worker, name="artwork-worker", daemon=True)
            self.threads.append(thread)
            thread.start()
        self.lock.notify_all()

    def _save(self) -> None:
        self.state.remaining = [*self.active, *self.pending]
        self.file.parent.mkdir(parents=True, exist_ok=True)
        with NamedTemporaryFile(dir=self.file.parent, delete=False) as tmp:
            path = Path(tmp.name)
            try:
                tmp.write(self.state.model_dump_json().encode())
                tmp.close()
                path.replace(self.file)
            finally:
                path.unlink(missing_ok=True)

    def _checkpoint(self) -> None:
        try:
            self._save()
            self.error = None
        except OSError:
            self.state.phase = "paused"
            self.error = "Could not save queue. Check disk space and permissions."
            log.exception("Artwork checkpoint failed")

    def start(self, items: list[ArtworkTask], concurrency: int) -> ArtworkStatus:
        with self.lock:
            if self.closing or self.state.phase in ("paused", "running") or self.active:
                raise ApplicationError(
                    "artwork_busy", "An artwork queue is already active", 409
                )
            self.state = Snapshot(
                job_id=uuid4().hex,
                phase="running",
                items=items,
                concurrency=concurrency,
                effective=concurrency,
            )
            self.pending = deque(range(len(items)))
            self.recent.clear()
            self.samples.clear()
            self.streak = 0
            self.started = monotonic()
            self._checkpoint()
            self._workers()
            return self.status()

    def control(self, request: ArtworkControl) -> ArtworkStatus:
        with self.lock:
            state = self.state
            if request.job_id != state.job_id or state.phase not in (
                "running",
                "paused",
            ):
                raise ApplicationError(
                    "artwork_conflict", "Queue changed. Refresh its status.", 409
                )
            if request.action == "pause":
                state.phase = "paused"
            elif request.action == "resume":
                state.phase = "running"
                self.samples.clear()
                self.started = monotonic()
            elif request.action == "cancel":
                state.phase = "cancelled"

            elif request.concurrency is not None:
                if state.effective == state.concurrency:
                    state.effective = request.concurrency
                state.concurrency = request.concurrency
                state.effective = min(state.effective, state.concurrency)
            else:
                raise ApplicationError(
                    "missing_concurrency", "Specify concurrency", 422
                )
            self._checkpoint()
            self._workers()
            return self.status()

    def _worker(self) -> None:
        while True:
            with self.lock:
                while True:
                    if self.closing:
                        return
                    state = self.state
                    wait = state.cooldown - time()
                    if (
                        state.phase == "running"
                        and self.pending
                        and len(self.active) < state.effective
                    ):
                        if wait <= 0:
                            break
                        self.lock.wait(min(60, wait))
                    else:
                        self.lock.wait()
                index = self.pending.popleft()
                self.active.add(index)
            ok, size, retry, delay = False, 0, False, 0.0
            try:
                ok, size = self.cache.transfer(state.items[index].path, self.client)
            except httpx.HTTPStatusError as exc:
                code = exc.response.status_code
                retry = code in (408, 429) or 500 <= code < 600
                if code in (429, 503):
                    delay = retry_delay(exc.response)
            except httpx.TransportError:
                retry = True
            except Exception:
                log.exception("Unexpected artwork transfer failure")
            with self.lock:
                self.active.remove(index)
                if state.phase == "cancelled":
                    retry = False
                attempt = state.attempts.get(index, 0)
                if delay:
                    if state.cooldown <= time():
                        state.effective = max(1, state.effective // 2)
                    self.streak = 0
                    state.cooldown = max(state.cooldown, time() + delay)
                if retry and attempt < 2:
                    state.attempts[index] = attempt + 1
                    state.retries += 1
                    self.pending.appendleft(index)
                    state.cooldown = max(state.cooldown, time() + 2**attempt)
                else:
                    state.attempts.pop(index, None)
                    self.samples.append((monotonic(), size, ok))
                    if ok:
                        self.recent.append(state.items[index])
                        self.streak += 1
                        if self.streak >= 20 and state.cooldown <= time():
                            state.effective = min(
                                state.concurrency, state.effective + 1
                            )
                            self.streak = 0
                    else:
                        state.failures.append(index)
                if not self.pending and not self.active and state.phase != "cancelled":
                    state.phase = "completed"
                if (
                    (not self.active and state.phase != "running")
                    or delay
                    or (len(self.pending) + len(self.active)) % 50 == 0
                ):
                    self._checkpoint()
                self.lock.notify_all()

    def status(self) -> ArtworkStatus:
        with self.lock:
            state = self.state
            now = monotonic()
            while self.samples and self.samples[0][0] < now - 30:
                self.samples.popleft()
            elapsed = max(1, min(30, now - self.started))
            remaining = len(self.pending) + len(self.active)
            processed = len(state.items) - remaining
            phase = state.phase
            if self.active and phase in ("paused", "cancelled"):
                phase = "pausing" if phase == "paused" else "cancelling"
            running = phase == "running"
            rate = sum(int(ok) for _, _, ok in self.samples) / elapsed if running else 0
            return ArtworkStatus(
                job_id=state.job_id,
                phase=phase,
                total=len(state.items),
                processed=processed,
                successes=processed - len(state.failures),
                active=[state.items[i] for i in self.active],
                failed=[state.items[i] for i in state.failures],
                recent=list(self.recent),
                concurrency=state.concurrency,
                effective=state.effective,
                retries=state.retries,
                cooldown_seconds=max(0, ceil(state.cooldown - time()))
                if running
                else 0,
                bytes_per_second=sum(size for _, size, _ in self.samples) / elapsed
                if running
                else 0,
                images_per_minute=rate * 60,
                eta_seconds=ceil(remaining / rate) if rate else None,
                error=self.error,
            )

    def close(self) -> None:
        with self.lock:
            self.closing = True
            self.lock.notify_all()
        for thread in self.threads:
            thread.join()
        self.client.close()
        if self.state.job_id:
            self._checkpoint()
