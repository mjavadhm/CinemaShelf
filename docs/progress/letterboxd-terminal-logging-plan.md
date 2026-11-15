# Letterboxd terminal logging plan

## Scope
Make browser synchronization readable during a live presentation using console/file logs. No frontend log panel or log API. No media-drive scans or file changes.

## Components and flow
- Central logging: time, severity, stable event name, readable message; suppress routine HTTP client request logging, which can expose provider query credentials.
- Letterboxd adapter: log browser preparation, navigation **before** the request, HTML availability, extraction counts, pagination, empty pages, and page-limit warnings.
- Integrations service: log synchronization start/failure, matching progress, and committed import summary, including unchanged and failed counts. Browser I/O runs in a worker thread; database operations remain in the service thread.
- Existing browser-sync endpoint and request/response contracts remain unchanged. No schema migration.

## Verification
Offline tests check navigation/log ordering and failure reporting without blocking the event loop. Run existing scraper and service tests; verify real local migrations and application restart, then health check. Do not rescrape the user's account or touch media drives merely to generate presentation output.
