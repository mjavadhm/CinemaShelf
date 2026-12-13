"""Bounded TMDB downloads and atomic local artwork variants."""

import re
from functools import lru_cache
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from tempfile import NamedTemporaryFile
from threading import BoundedSemaphore, Lock
from time import monotonic

import httpx
from PIL import Image

_NAME = re.compile(
    r"(?:https?://image\.tmdb\.org/t/p/(?:original|w\d+|h\d+)/|/?)"
    r"([A-Za-z0-9_-]{1,160}\.(?:jpg|jpeg|png|webp))"
)
_LIMIT = 12 * 1024 * 1024
_encode = BoundedSemaphore(3)
_locks = [Lock() for _ in range(1024)]


def download(name: str, client: httpx.Client | None = None) -> bytes:
    stream = client.stream if client else httpx.stream
    deadline = monotonic() + 15
    data = bytearray()
    with stream(
        "GET",
        f"https://image.tmdb.org/t/p/w1280/{name}",
        timeout=5,
        follow_redirects=False,
    ) as response:
        response.raise_for_status()
        for chunk in response.iter_bytes(65536):
            if monotonic() > deadline:
                raise httpx.ReadTimeout("Artwork transfer timed out")
            if len(data) + len(chunk) > _LIMIT:
                raise ValueError("Artwork too large")
            data.extend(chunk)
    return bytes(data)


def decode(data: bytes, *, cached: bool = False) -> Image.Image:
    formats = ["WEBP"] if cached else ["JPEG", "PNG", "WEBP"]
    image = Image.open(BytesIO(data), formats=formats)
    if image.width * image.height > 8_000_000 or getattr(image, "is_animated", False):
        raise ValueError("Artwork too large")
    image.load()
    return image


def read_valid(path: Path) -> bytes | None:
    try:
        if path.stat().st_size > _LIMIT:
            return None
        data = path.read_bytes()
        decode(data, cached=True)
        return data
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError):
        return None


def write_variant(path: Path, image: Image.Image, width: int) -> bytes:
    image.thumbnail((width, width * 2))
    buffer = BytesIO()
    image.save(buffer, "WEBP", quality=83)
    data = buffer.getvalue()
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
        temp = Path(tmp.name)
        try:
            tmp.write(data)
            tmp.close()
            temp.replace(path)
        finally:
            temp.unlink(missing_ok=True)
    return data


class ArtworkCache:
    def __init__(self, root: Path, online: bool) -> None:
        self.root = root / "artwork-v1"
        self.online = online

    def usage(self) -> int:
        return sum(p.stat().st_size for p in self.root.glob("*/*.webp"))

    def paths(self, source: str) -> tuple[Path, Path] | None:
        match = _NAME.fullmatch(source)
        if not match:
            return None
        key = sha256(match[1].encode()).hexdigest()
        folder = self.root / key[:2]
        return folder / f"{key}.webp", folder / f"{key}-thumb.webp"

    def ready(self, source: str) -> bool:
        paths = self.paths(source)
        if not paths:
            return False
        try:
            return all(
                _valid(path, path.stat().st_mtime_ns, path.stat().st_size)
                for path in paths
            )
        except OSError:
            return False

    def get(self, source: str, *, thumb: bool = False) -> bytes | None:
        """Browsing is strictly disk-only, including on a cache miss."""
        paths = self.paths(source)
        if not paths:
            return None
        full, small = paths
        return (
            (read_valid(small) or read_valid(full))
            if thumb
            else (read_valid(full) or read_valid(small))
        )

    def repair(self, source: str) -> bool:
        try:
            return self.transfer(source)[0]
        except httpx.HTTPError:
            return False

    def transfer(
        self, source: str, client: httpx.Client | None = None
    ) -> tuple[bool, int]:
        """Report network bytes separately from local repairs. HTTP errors reach the scheduler."""
        paths = self.paths(source)
        match = _NAME.fullmatch(source)
        if not paths or not match:
            return False, 0
        full, small = paths
        size = 0
        with _locks[hash(full) % len(_locks)]:
            if self.ready(source):
                return True, 0
            try:
                main = read_valid(full)
                if main:
                    data = main
                elif self.online:
                    data = download(match[1], client) if client else download(match[1])
                    size = len(data)
                else:
                    return False, 0
                with _encode:
                    image = decode(data, cached=bool(main))
                    if not main:
                        write_variant(full, image, 1280)
                    write_variant(small, image, 185)
                    return self.ready(source), size
            except (OSError, ValueError, SyntaxError, Image.DecompressionBombError):
                return False, size


@lru_cache(maxsize=100000)
def _valid(path: Path, modified: int, size: int) -> bool:
    """Reuse validation only while this variant is unchanged."""
    return read_valid(path) is not None
