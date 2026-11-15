# Letterboxd terminal logging walkthrough

## Delivered behavior
Console and rotating-file logs use `time | level | event | message`. Letterboxd events narrate browser preparation, navigation before requests, received pages, extracted film/rating counts, next-page discovery, matching, and the committed import summary. Empty extraction and page-limit truncation are warnings. A failed navigation does not produce a page-received message. Repeated imports report unchanged records separately from updated records.

Routine HTTP client INFO logs are suppressed to avoid clutter and provider query credentials. No UI panel or new endpoint is introduced. The existing browser synchronization HTTP contract remains unchanged. Browser I/O runs off the web event loop; SQLAlchemy work remains on the application thread.

## Presenting
The current deployment runs directly on localhost port 18080, with Uvicorn access logging disabled. Docker was inspected; CinemaShelf has no running container. The user selected terminal presentation without Docker.

From the repository root, run:

```bash
clear
tail -n 0 -F data/logs/cinemashelf.log | rg --line-buffered 'letterboxd\.'
```

Then trigger browser sync from the existing web interface. Only subsequent real Letterboxd events appear. Ctrl+C stops the log viewer without stopping the application. Existing logs are retained; nothing is truncated. Logs are emitted as each operation actually executes, with no simulated stage delays. Progress messages are in English for terminal presentation. Film titles retain their source language.

## Verification
- Relevant scraper/service/activity suite: 11 passing tests, using fake browsers and isolated SQLite.
- Ruff checks passed for changed Python files; diff whitespace checks passed.
- `alembic upgrade head` succeeded against the real local database; no migration needed.
- Real application shutdown/startup completed; `/health` and `/api/library/items` returned HTTP 200 after restart.
- No account rescrape, media scan, file movement, or file deletion was performed for verification.

## Limits
Events describe navigation and parsed HTML, not browser Network-level HTTP status codes. A page with no extracted cards produces a warning and cannot establish that an account has no films. The sync summary still uses the existing import outcome rules; the page-limit warning signals incomplete retrieval separately.
