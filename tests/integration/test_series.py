from pathlib import Path

import pytest
from sqlalchemy import select

from app.core.config import get_settings
from app.modules.library.models import (
    Library,
    LibraryContentType,
    LibraryRoot,
    MediaFile,
    ScanJob,
)
from app.modules.library.recognition import parse
from app.modules.library.scanner import LibraryScanner
from app.modules.metadata.models import MediaWork, WorkType
from app.modules.metadata.repository import MetadataRepository


@pytest.mark.parametrize(
    "filename,title,year",
    [
        ("Blade.Runner.2049.2017.1080p.mkv", "Blade Runner 2049", 2017),
        ("1917.2019.mkv", "1917", 2019),
        ("2012.2009.mkv", "2012", 2009),
        ("2001.A.Space.Odyssey.1968.mkv", "2001 A Space Odyssey", 1968),
        ("Blade.Runner.2049.mkv", "Blade Runner 2049", None),
        ("1917.mkv", "1917", None),
    ],
)
def test_numeric_titles(filename, title, year):
    result = parse(Path(filename))
    assert (result.title, result.year) == (title, year)


@pytest.mark.parametrize(
    "filename,title,season,episodes",
    [
        ("Dark.S02E04.2019.mkv", "Dark", 2, (4,)),
        ("Dark.2x05.mkv", "Dark", 2, (5,)),
        ("Dark/Season 02/E05.mkv", "Dark", 2, (5,)),
        ("Dark/Season 01/۰۳.mkv", "Dark", 1, (3,)),
        ("Dark.S00E01.mkv", "Dark", 0, (1,)),
        ("Dark.S01E01E02.mkv", "Dark", 1, (1, 2)),
        ("Dark.S01E01-E03.mkv", "Dark", 1, (1, 2, 3)),
    ],
)
def test_episode_names(filename, title, season, episodes):
    result = parse(Path(filename))
    assert (result.title, result.season, result.episodes) == (title, season, episodes)
    assert not result.conflict


def test_identical_tmdb_ids(db_session):
    db_session.add_all(
        [MediaWork(title="A", work_type=t, tmdb_id=42) for t in WorkType]
    )
    db_session.commit()
    repo = MetadataRepository(db_session)
    assert (
        repo.get_work_by_tmdb_id(42).id
        != repo.get_work_by_tmdb_id(42, WorkType.SHOW).id
    )


async def scan(db, tmp_path, monkeypatch):
    monkeypatch.setattr(get_settings(), "library_search_online", False)
    lib = Library(name="TV", content_type=LibraryContentType.SHOW)
    root = LibraryRoot(library=lib, label="TV", mount_path=str(tmp_path))
    db.add(root)
    db.commit()
    for name in (
        "Dark.S01E01E02.1080p.mkv",
        "Dark.S01E01.720p.mkv",
        "Dark.S02E01.mkv",
        "Dark.S00E01.mkv",
    ):
        (tmp_path / name).write_bytes(b"fixture")
    for _ in range(2):
        job = ScanJob(library_id=lib.id, root_id=root.id)
        db.add(job)
        db.commit()
        await LibraryScanner(db).scan_root(root, job)
        assert job.files_imported == 4
    return db.scalars(select(MediaWork)).one()


@pytest.mark.asyncio
async def test_series_coverage(db_session, tmp_path, monkeypatch):
    show = await scan(db_session, tmp_path, monkeypatch)
    assert show.work_type == WorkType.SHOW
    assert len(show.episodes) == 4
    assert len(show.seasons) == 3
    assert len(show.library_item.media_files) == 4
    assert sum(len(f.episode_ids) for f in db_session.scalars(select(MediaFile))) == 5


def test_review_and_undo(db_session):
    from app.modules.library.models import LibraryItem
    from app.modules.library.review import MatchPlan, Review
    from app.modules.personal.models import PersonalRecord

    db = db_session
    work = MediaWork(title="Incorrect", work_type=WorkType.MOVIE)
    item = LibraryItem(work=work)
    file = MediaFile(
        library_item=item, file_name="Example.S01E02.mkv", file_path="/a.mkv"
    )
    db.add_all([file, PersonalRecord(work=work, user_rating=8)])
    db.commit()
    review = Review(db)
    assert review.audit()["files"][0]["state"] == "suspicious"
    plan = MatchPlan.model_validate(
        {
            "title": "Example",
            "work_type": "SHOW",
            "files": [{"file_id": file.id, "season": 1, "episodes": [2]}],
        }
    )
    preview = review.preview(plan)
    assert preview["personal_stays_on"] == ["Incorrect"]
    plan.token = preview["token"]
    result = review.apply(plan)
    assert file.library_item.work.title == "Example" and file.episode_ids
    assert work.personal_record.user_rating == 8
    assert review.apply(plan) == result
    review.undo(result["change_id"])
    assert file.library_item == item and not file.episode_ids


@pytest.mark.asyncio
async def test_series_progress(db_session, tmp_path, monkeypatch):
    from datetime import date

    from app.core.errors import ApplicationError
    from app.modules.library.episodes import episode_for
    from app.modules.shows.downloads import plan
    from app.modules.shows.schemas import DownloadBatch, PersonalEdit, WatchBatch
    from app.modules.shows.service import Shows

    show = await scan(db_session, tmp_path, monkeypatch)
    service = Shows(db_session, show.id)
    assert len(show.seasons) == 3, [(s.id, s.season_number) for s in show.seasons]
    data = service.overview()
    assert [s["number"] for s in data["seasons"]] == [1, 2, 0]
    assert data["total"] == 3 and data["owned"] == 3
    assert not data["complete_list"]
    eid = data["next_episode_id"]
    body = WatchBatch(ids=[eid, eid], watched_date=date.today())
    body.token = service.watch(body, False)["token"]
    result = service.watch(body, True)
    with pytest.raises(ApplicationError):
        service.watch(body, True)
    service.edit(PersonalEdit(episode_id=eid, rating=8, notes="test"))
    assert service.overview()["watched"] == 1
    service.undo(result["change_id"])
    info = service.overview()["seasons"][0]["episodes"][0]
    assert info["rating"] == 8 and not info["watched"] and not info["history"]
    ep = episode_for(db_session, show, 1, 3)
    db_session.commit()
    batch = DownloadBatch.model_validate(
        {"entries": [{"episode_id": ep.id, "url": "https://example.org/e3.mkv"}]}
    )
    assert plan(service, batch, False)["token"]
    batch.entries[0].episode_id = eid
    with pytest.raises(ApplicationError):
        plan(service, batch, False)


@pytest.mark.asyncio
async def test_resumable_review(db_session, tmp_path, monkeypatch):
    from app.modules.library import runs
    from app.modules.library.review import Review

    show = await scan(db_session, tmp_path, monkeypatch)
    Review(db_session).lock(show.library_item.media_files[0].id, True)
    audit = runs.start(db_session)
    assert audit["total"] == 3
    rid = audit["id"]
    runs.control(db_session, rid, "pause")
    assert (await runs.step(db_session, rid, 0))["position"] == 0
    runs.control(db_session, rid, "resume")
    for pos in range(3):
        audit = await runs.step(db_session, rid, pos)
    assert audit["status"] == "done"
    assert len(show.library_item.media_files) == 4
    assert len(db_session.scalars(select(MediaWork)).all()) == 1


@pytest.mark.asyncio
async def test_ambiguous_titles_and_invalid_ai(db_session, tmp_path, monkeypatch):
    from types import SimpleNamespace

    from app.modules.library.matching import Matcher
    from app.modules.llm.service import LLMService
    from app.modules.metadata.service import MetadataService

    monkeypatch.setattr(get_settings(), "library_search_online", True)
    monkeypatch.setattr(get_settings(), "library_match_mode", "smart")

    async def lookup(*args):
        return [
            SimpleNamespace(
                work_type="MOVIE",
                tmdb_id=n,
                title="Dune",
                original_title=None,
                release_year=y,
            )
            for n, y in enumerate([1984, 2021], 1)
        ]

    metadata = MetadataService(db_session)
    monkeypatch.setattr(metadata, "search_external", lookup)
    monkeypatch.setattr(
        LLMService,
        "call_with_failover",
        lambda *a, **kw: (
            {"selected_index": 4, "confidence": 99, "reason_fa": "x"},
            None,
        ),
    )
    matcher = Matcher(db_session, metadata)
    path = tmp_path / "Dune.mkv"
    work, evidence = await matcher.resolve(parse(path), path, WorkType.MOVIE, "test")
    assert work.tmdb_id is None and not evidence.get("suggestion")
    assert len(evidence["candidates"]) == 2 and matcher.calls == 1


@pytest.mark.asyncio
async def test_series_api_and_drive_states(db_session, tmp_path, monkeypatch):
    from datetime import date, timedelta

    import httpx

    from app.adapters.metadata_providers.client import (
        ExternalEpisode,
        MetadataProvidersClient,
    )
    from app.core.database import get_db_session
    from app.core.errors import ApplicationError
    from app.main import create_app
    from app.modules.shows.service import Shows

    db = db_session
    show = await scan(db, tmp_path, monkeypatch)
    show.tmdb_id = 77
    second = tmp_path / "second"
    second.mkdir()
    original = show.library_item.media_files[0].root
    new = LibraryRoot(
        library_id=original.library_id, label="second", mount_path=str(second)
    )
    db.add(new)
    db.commit()
    (second / "Dark.S01E01.2160p.mkv").write_bytes(b"fixture")
    job = ScanJob(library_id=new.library_id, root_id=new.id)
    db.add(job)
    db.commit()
    original.is_online = False
    show.release_year = 2017
    db.commit()
    await LibraryScanner(db).scan_root(new, job)
    db.expire_all()
    show.tmdb_id = 77
    db.commit()
    rows = [
        ExternalEpisode(
            season_number=1,
            episode_number=n,
            tmdb_episode_id=100 + n,
            air_date=date.today() + timedelta(days=n - 3),
        )
        for n in range(1, 5)
    ]

    async def fetch(*args):
        return rows

    monkeypatch.setattr(MetadataProvidersClient, "fetch_season", fetch)
    app = create_app()
    app.dependency_overrides[get_db_session] = lambda: db
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as client:
        base = f"/api/shows/{show.id}"
        assert (await client.post(base + "/seasons/1/refresh")).json() == {"updated": 4}
        overview = (await client.get(base + "/overview")).json()
        first = overview["seasons"][0]["episodes"]
        assert (
            first[0]["availability"] == "available"
            and first[1]["availability"] == "offline"
        )
        assert first[3]["upcoming"] and overview["total"] == 4
        assert len((await client.get("/api/library/catalogue")).json()) == 1
        assert (
            await client.patch(base + "/personal", json={"season": 1, "rating": 8})
        ).is_success
        assert (
            await client.post(base + "/watch/preview", json={"ids": [first[3]["id"]]})
        ).status_code == 409
        body = {
            "entries": [
                {
                    "episode_id": first[2]["id"],
                    "url": "https://example.org/Dark.S01E03.mkv",
                }
            ],
            "schedule": "night",
        }
        preview = (await client.post(base + "/downloads/preview", json=body)).json()
        body["token"] = preview["token"]
        response = await client.post(base + "/downloads/apply", json=body)
        assert response.is_success, response.text
        assert len(response.json()["tasks"]) == 1
        assert (
            await client.post(base + "/downloads/apply", json=body)
        ).status_code == 409
    rows[0].tmdb_episode_id = 999
    with pytest.raises(ApplicationError):
        await Shows(db, show.id).refresh(1)


def test_episode_history_transfer_and_undo(db_session):
    from datetime import date

    from app.modules.library.models import LibraryItem
    from app.modules.library.review import MatchPlan, Review
    from app.modules.personal.models import (
        EpisodePersonal,
        PersonalRecord,
        WatchDiaryLog,
    )

    db = db_session
    old = MediaWork(title="Episode 2", work_type=WorkType.MOVIE)
    file = MediaFile(
        library_item=LibraryItem(work=old),
        file_name="Dark.S01E02.mkv",
        file_path="/Dark.S01E02.mkv",
    )
    log = WatchDiaryLog(work=old, watched_date=date.today(), review_text="old review")
    db.add_all(
        [file, log, PersonalRecord(work=old, user_rating=9, personal_notes="my note")]
    )
    db.commit()
    review = Review(db)
    plan = MatchPlan.model_validate(
        {
            "title": "Dark",
            "work_type": "SHOW",
            "transfer_history": True,
            "files": [{"file_id": file.id, "season": 1, "episodes": [2]}],
        }
    )
    plan.token = review.preview(plan)["token"]
    result = review.apply(plan)
    eid = log.episode_id
    state = db.get(EpisodePersonal, eid)
    assert (
        log.work_id == result["work_id"]
        and state.watched
        and state.rating == 9
        and state.notes == "my note"
    )
    review.undo(result["change_id"])
    assert (
        log.work_id == old.id
        and log.episode_id is None
        and log.review_text == "old review"
    )
    assert db.get(EpisodePersonal, eid) is None


@pytest.mark.parametrize("shared", [False, True])
def test_replace_wrong_metadata_preserves_downloads(db_session, tmp_path, shared):
    from datetime import date

    from app.core.errors import ApplicationError
    from app.modules.library.models import LibraryItem
    from app.modules.library.review import MatchPlan, Review
    from app.modules.metadata.models import CreditType, Person, WorkCredit
    from app.modules.sources.models import DownloadTask, DownloadTaskStatus

    db = db_session
    path = tmp_path / "Blade.Runner.2049.2017.mkv"
    path.write_bytes(b"finished file")
    poster = tmp_path / "poster.jpg"
    poster.write_bytes(b"cached")
    old = MediaWork(
        title="Blade Runner",
        release_date=date(1982, 1, 1),
        work_type=WorkType.MOVIE,
        tmdb_id=1,
        poster_path="/old.jpg",
        overview="Wrong synopsis",
    )
    person = Person(tmdb_person_id=4, name="Actor")
    old.credits.append(
        WorkCredit(
            person=person, job="Actor", department="Acting", credit_type=CreditType.CAST
        )
    )
    new = MediaWork(
        title="Blade Runner 2049",
        work_type=WorkType.MOVIE,
        tmdb_id=2,
        release_year=2017,
        poster_path="/new.jpg",
        overview="Correct synopsis",
    )
    item = LibraryItem(work=old)
    file = MediaFile(library_item=item, file_name=path.name, file_path=str(path))
    if shared:
        db.add(
            MediaFile(library_item=item, file_name="Other.mkv", file_path="/other.mkv")
        )
    dest = LibraryItem(work=new)
    db.add_all([file, dest])
    db.flush()
    task = DownloadTask(
        library_item=item,
        status=DownloadTaskStatus.COMPLETED,
        media_file_id=file.id,
        result_path=str(path),
        destination_dir=str(tmp_path),
        import_status="IMPORTED",
        downloaded_bytes=13,
    )
    db.add(task)
    db.commit()
    old_id = old.id
    review = Review(db)
    plan = MatchPlan.model_validate(
        {
            "title": new.title,
            "year": 2017,
            "work_type": "MOVIE",
            "target_id": new.id,
            "files": [{"file_id": file.id}],
            "remove_unused": True,
        }
    )
    preview = review.preview(plan)
    assert (
        next(f for f in review.audit()["files"] if f["file_id"] == file.id)["downloads"]
        == 1
    )
    assert preview["artwork"]["missing"] == [{"kind": "Poster", "item_id": new.id}]
    assert bool(preview["cleanup"]) != shared and preview["downloads"] == 1
    plan.token = preview["token"]
    task.status = DownloadTaskStatus.PAUSED
    db.commit()
    with pytest.raises(ApplicationError):
        review.apply(plan)
    task.status = DownloadTaskStatus.COMPLETED
    db.commit()
    result = review.apply(plan)
    assert (
        file.library_item.work.overview == "Correct synopsis"
        and file.library_item.work.poster_path == "/new.jpg"
    )
    assert (db.get(MediaWork, old_id) is not None) == shared
    assert (
        task.library_item_id == dest.id
        and task.media_file_id == file.id
        and task.downloaded_bytes == 13
    )
    assert path.read_bytes() == b"finished file" and poster.read_bytes() == b"cached"
    assert db.get(Person, person.id)
    review.undo(result["change_id"])
    restored = db.get(MediaWork, old_id)
    assert (
        restored.overview == "Wrong synopsis"
        and restored.credits[0].person_id == person.id
    )
    assert task.library_item.work_id == old_id and file.library_item.work_id == old_id


@pytest.mark.asyncio
@pytest.mark.parametrize("scenario", ["adjacent", "exact", "tie", "outage", "empty"])
async def test_year_search_and_progress(db_session, monkeypatch, scenario):
    from types import SimpleNamespace

    from app.modules.library import runs
    from app.modules.library.models import LibraryItem
    from app.modules.library.review import Review
    from app.modules.metadata.service import MetadataService

    db = db_session
    monkeypatch.setattr(get_settings(), "library_match_mode", "automatic")
    monkeypatch.setattr(get_settings(), "library_search_online", True)
    work = MediaWork(
        title="The Witch", release_year=2016, tmdb_id=310131, work_type=WorkType.MOVIE
    )
    file = MediaFile(
        library_item=LibraryItem(work=work),
        file_path="/The.Witch.2015.mkv",
        file_name="The.Witch.2015.mkv",
    )
    db.add(file)
    db.commit()
    queries = []

    def movie(year, identity):
        return SimpleNamespace(
            work_type="MOVIE",
            tmdb_id=identity,
            title="The Witch",
            original_title=None,
            release_year=year,
        )

    async def lookup(self, title, year, kind):
        queries.append((title, year))
        if scenario == "outage":
            raise OSError()
        if scenario == "exact":
            return [movie(2015, 999)]
        if year or scenario == "empty":
            return []
        return [movie(2016, 310131)] + ([movie(2014, 777)] if scenario == "tie" else [])

    monkeypatch.setattr(MetadataService, "search_external", lookup)
    assert Review(db).audit()["files"][0]["state"] == "suspicious"
    evidence = await runs.check(db, file.id)
    assert queries[0] == ("The Witch", 2015)
    assert evidence["confirmed"] == (scenario == "adjacent")
    if scenario == "adjacent":
        assert ("The Witch", None) in queries
        assert evidence["suggestion"] == 310131
    if scenario == "exact":
        assert evidence["suggestion"] == 999
    run = runs.start(db)
    assert run["current"] == {
        "title": "The Witch",
        "year": 2016,
        "file": file.file_name,
    }
    done = await runs.step(db, run["id"], 0)
    assert done["current"] is None and done["status"] == "done"
    expected = (
        "verified"
        if scenario == "adjacent"
        else "unavailable"
        if scenario == "outage"
        else "review"
    )
    assert done["counts"] == {expected: 1}
    assert done["previous"]["file"] == file.file_name
    assert (Review(db).audit()["files"][0]["state"] == "verified") == (
        scenario == "adjacent"
    )
    assert file.library_item.work.tmdb_id == 310131
