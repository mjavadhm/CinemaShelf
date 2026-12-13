# Downloads Module (`app/modules/downloads`)

## Data Ownership
- **Owned Entities:** `Download`, `LibraryImport`

## Responsibilities
Manages unified immediate/nightly download queue, JIT link resolution, Aria2 reconciliation, and library import.

## Architectural Rules
- Do not call `session.commit()` inside `repository.py`; transaction boundaries belong in `service.py`.
- Never leak ORM models directly from `router.py`; always map to Pydantic schemas in `schemas.py`.
- See `docs/03-architecture.md` and `docs/04-data-model.md` for full specifications.

## Release preview

`POST /api/downloads/select-release` takes a movie's `work_id`, a `mode` of
`smart` or `auto`, and optional `preference`, `allow_dubbed`,
`require_persian_sub` and `max_size_bytes`. It returns `release_id`, `method`,
`fallback` and `reason` for one stored movie release. A missing work returns
404. No eligible release returns 409. Unknown size fails a configured size cap.

The preview never submits a transfer. Smart sends the title, year, preference
and filtered release metadata to configured models. Invalid choices fall
through to the next model, then local ranking. Auto ignores free text.
The existing download action accepts the selected release ID. Test with
`tests/integration/test_release_selection.py`.

## Phase 7 queue

Both API aliases delegate task creation and controls to DownloadQueue via
SourcesService. DownloadDefaults stores a single validated policy. Use
GET and PUT /api/downloads/settings to read or replace it. The destination
must already exist. Capacity, speed (KiB/s) and start window are global.
Each task snapshots the destination and quality fields. The window uses
local time, supports midnight crossings and governs starts only. Equal
hours allow all day. RUNNER_ENABLED disables the whole loop if false.
SCHEDULER_ENABLED supplies the initial night preference before first save.
SCHEDULER_FORCE_RUN overrides the window for testing only.

POST /api/downloads accepts library_item_id, selection_mode (manual, auto,
smart), schedule (now, night), optional request_id, constraints, preference
and allow_additional. Explicit manual choices need a release_id or direct
HTTP(S) URL. The legacy start_immediately parameter remains supported.
When using both schedule and start_immediately, they must agree. Responses
omit the source URL. Use GET /api/downloads/{id} for status and import_status.
POST /api/downloads/{id}/pause, resume, retry and retry-import are separate
controls. DELETE cancels an unfinished transfer without removing files.

The runner claims a slot before discovery. Automatic movie matching requires
a unique exact title and, when known, year. Smart and Auto resolve at dispatch.
A recently discovered immediate manual release can reuse its URL for up to
five minutes. A refreshed manual selection must match the captured version.
A GID is reserved before addUri. Unknown outcomes are polled, never blindly
replayed. Only managed aria2c uses the private data directory session file.
An external daemon needs its own persistence. Treat the session as sensitive.

A completed transfer is committed before file import. On FAILED retry import
only. A file must be readable, inside the expected destination, without a
partial control file and match the actual byte count when known. Historical
completed transfers migrate to REVIEW. No physical files are removed.

Run the [phase 7 acceptance checklist](../../../docs/progress/phase-7-live-checklist.md)
for independent live verification.

CinemaShelf starts managed aria2c with a quiet console and discards both
output streams because errors can include the signed transfer URI. For an
independently managed daemon configure `--quiet=true` at launch and check
its file logging separately. Verify with `python -m ops.smoke_downloads --live`
using a disposable loopback HTTP 403 and a synthetic URL marker.
