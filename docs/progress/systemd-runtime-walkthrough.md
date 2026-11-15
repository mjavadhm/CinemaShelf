# User systemd runtime walkthrough

## Installed runtime
Installed three user units from `ops/systemd/` into `~/.config/systemd/user/`, reloaded the user manager, stopped the identified terminal-owned API/Vite/Letterboxd Chrome, and manually started the frontend unit. Dependencies brought up the API and browser. No units were enabled; each reports `UnitFileState=disabled` and `ActiveState=active`.

The API uses the existing virtual environment and checkout working directory. The frontend uses the existing Node binary and local Vite package, with the same API base URL. Chrome uses the same persistent Letterboxd profile and graphical user session, opening a blank page. No scraping or file scans were initiated.

## Data preservation
Verified that the new API process has an open descriptor for the exact existing database `/home/javad/Projects/CinemaShelf/data/cinemashelf.db`. Before and after migration, counts were identical:

- Media works: 462
- Library items: 330
- Personal records: 386

No database was copied, recreated, deleted, or migrated. Existing `.env`, cached posters, and browser profile were reused. Download scheduling remains disabled.

## Verification
- `systemd-analyze --user verify` accepted the three units. An unrelated pre-existing system `spice-vdagent.service` unit emitted a configuration warning during verification.
- All services running; zero automatic restarts at verification.
- API health and SQLite-backed catalog requests: HTTP 200.
- Frontend: HTTP 200; transformed API client confirms port 18080.
- Chrome local CDP version endpoint: HTTP 200.
- Listeners on 127.0.0.1 ports 18080, 5173, and 9222 belong to the new systemd-managed main PIDs.
- Startup logs visible through `journalctl --user -u cinemashelf-backend.service`.
- Unit state disabled for all three; no enable/preset/linger operations performed.

Operational commands and deployment limits are documented in `ops/systemd/README.md`.
