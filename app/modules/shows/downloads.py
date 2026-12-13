"""Pin episode-specific source choices before handing off to the existing queue."""

from app.modules.downloads.queue import DownloadQueue, fingerprint, valid_url
from app.modules.downloads.schemas import SelectionRequest
from app.modules.downloads.service import DownloadsService
from app.modules.library.review import conflict, digest
from app.modules.sources.schemas import DownloadTaskCreate
from app.modules.sources.service import SourcesService

from .schemas import DownloadBatch
from .service import Shows


def plan(series: Shows, body: DownloadBatch, apply: bool):
    item = series.show.library_item
    if not item:
        conflict("Add the series to a library first")
    inventory = {
        ep["id"]: ep
        for season in series.overview()["seasons"]
        for ep in season["episodes"]
    }
    sources = SourcesService(series.db)
    pinned = []
    choices = []
    seen = set()
    for entry in body.entries:
        eid = entry.episode_id
        ep = inventory.get(eid)
        if (
            eid in seen
            or not ep
            or ep["queued"]
            or ep["upcoming"]
            or ep["availability"] != "absent"
        ):
            conflict("Choose distinct aired episodes without files or active downloads")
        seen.add(eid)
        rid = entry.release_id
        method = "manual"
        if not entry.url and not rid:
            if apply:
                conflict("Confirm the previewed release first")
            selection = DownloadsService(series.db).select_release(
                SelectionRequest(
                    work_id=series.show.id,
                    episode_id=eid,
                    mode=body.mode,
                    preferred_quality=body.quality,
                    preference=body.preference,
                )
            )
            rid = selection.release_id
            method = selection.method
        url = entry.url
        version = None
        if rid:
            release = sources.get_release(rid)
            if url or release.work_id != series.show.id or release.episode_id != eid:
                conflict("Release does not match this episode")
            url = release.download_url
            version = fingerprint(release)
        if not url or not valid_url(url):
            conflict("Provide a valid download URL")
        pinned.append((eid, rid, url, version))
        choices.append(
            {
                "episode_id": eid,
                "release_id": rid,
                "url": entry.url,
                "method": method,
                "quality": release.quality_label if rid else None,
            }
        )
    if len({r[2] for r in pinned}) != len(pinned):
        conflict("Provide a separate URL for each episode")
    token = digest([item.id, body.model_dump(exclude={"entries", "token"}), pinned])
    if not apply:
        return {"token": token, "entries": choices}
    if token != body.token:
        conflict("Download choices changed. Preview again.")
    queue = DownloadQueue(sources)
    tasks = []
    for eid, rid, url, _ in pinned:
        req = DownloadTaskCreate(
            library_item_id=item.id,
            episode_id=eid,
            release_id=rid,
            download_url=None if rid else url,
            schedule=body.schedule,
            selection_mode="manual",
            request_id=digest([token, eid]),
        )
        tasks.append(queue.create(req, None, stage=True).id)
    series.db.commit()
    if body.schedule == "now":
        limit = queue.settings().max_concurrent
        for task_id in tasks:
            queue.dispatch(task_id, limit)
    return {"tasks": tasks}
