"""Pure title and episode recognition, independent of external providers."""

import re
import unicodedata
from dataclasses import dataclass
from datetime import date
from pathlib import Path

TECH = re.compile(
    r"\b(?:2160p|1080[pi]|720p|480p|4k|bluray|blu-ray|web[ -]?(?:dl|rip)|hdtv|dvdrip|remux|[xh]26[45]|hevc)\b.*",
    re.IGNORECASE,
)
MARK = re.compile(
    r"(?<!\w)(?:s(\d{1,3})\s*e|(\d{1,2})x)(\d{1,4})((?:\s*e\d{1,4})*|)(?:\s*-\s*e?(\d{1,4})(?!\w))?(?!\w)",
    re.IGNORECASE,
)
SEASON = re.compile(
    r"(?<!\w)(?:season|s|فصل)\s*(\d{1,3})$|(?<!\w)specials$", re.IGNORECASE
)
YEAR = re.compile(r"(?<!\w)(?:18|19|20)\d{2}(?!\w)")


@dataclass(frozen=True)
class Parsed:
    title: str
    year: int | None = None
    season: int | None = None
    episodes: tuple[int, ...] = ()
    absolute: int | None = None
    conflict: bool = False

    @property
    def series(self) -> bool:
        return (
            self.season is not None or self.absolute is not None or bool(self.episodes)
        )


def clean(value: str) -> str:
    return re.sub(
        r"[._\s]+",
        " ",
        "".join(str(unicodedata.decimal(c)) if c.isdecimal() else c for c in value),
    ).strip()


def key(value: str) -> str:
    return re.sub(r"[\W_]+", "", value.casefold())


def title_year(value: str) -> tuple[str, int | None]:
    title = TECH.sub("", value).strip(" .-")
    for match in reversed(list(YEAR.finditer(title))):
        before = title[: match.start()].strip(" -([")
        after = title[match.end() :].strip(" -)]")
        year = int(match[0])
        if (
            before
            and year <= date.today().year + 1
            and (
                not after
                or after.casefold()
                in {"extended", "directors cut", "unrated", "remastered"}
            )
        ):
            return before, year
    return title or value, None


def parse(path: Path, show_hint: bool = False) -> Parsed:
    raw = clean(path.stem)
    name = TECH.sub("", raw).strip(" -")
    parent = clean(path.parent.name)
    folder = SEASON.search(parent)
    season = int(folder[1] or 0) if folder else None
    series_title = (
        (parent[: folder.start()].strip(" -") or clean(path.parent.parent.name))
        if folder
        else parent
    )
    mark = MARK.search(name)
    if mark:
        number = int(mark[1] or mark[2])
        first = int(mark[3])
        episodes = [first, *map(int, re.findall(r"\d+", mark[4]))]
        bad = season is not None and number != season
        if mark[5]:
            end = int(mark[5])
            if not first < end <= first + 99:
                bad = True
            else:
                episodes.extend(range(first + 1, end + 1))
        title = name[: mark.start()].strip(" -") or series_title
        return Parsed(
            *title_year(title or name),
            number,
            tuple(dict.fromkeys(episodes)),
            conflict=bad
            or not title
            or first == 0
            or bool(MARK.search(name[mark.end() :])),
        )
    ep = re.fullmatch(
        r"(?:(.+?)\s+)?(?:e|ep|episode|قسمت)\s*(\d{1,4})(?:\s.*)?", name, re.IGNORECASE
    )
    numeric = re.fullmatch(r"(\d{1,4})(?:\s*-\s*.+)?", name)
    if ep or (numeric and (folder or show_hint)):
        title = (ep and ep[1]) or series_title
        n = int(ep[2] if ep else numeric[1])
        return Parsed(
            *title_year(title or name),
            season,
            (n,),
            conflict=not title or season is None or n == 0,
        )
    absolute = re.fullmatch(r"(.+?)\s+-\s+(\d{1,4})", name)
    if absolute and (show_hint or not YEAR.fullmatch(absolute[2])):
        return Parsed(
            *title_year(absolute[1]), absolute=int(absolute[2]), conflict=True
        )
    if folder:
        return Parsed(*title_year(series_title or name), season, conflict=True)
    return Parsed(
        *title_year(raw), conflict=show_hint or name.isdigit() and len(name) < 4
    )
