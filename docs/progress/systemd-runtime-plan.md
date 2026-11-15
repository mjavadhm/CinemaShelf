# User systemd runtime plan

Replace terminal-owned backend, Vite, and the existing Letterboxd Chrome with manually started user services. Do not enable any units. Preserve the current project working directories, `.env`, local SQLite database, browser profile, ports 18080/5173/9222, and disabled download scheduler.

Backend startup wants the browser. Frontend requires the backend. Frontend and browser participate in backend stop/restart through PartOf. Existing files are installed as regular unit copies into ~/.config/systemd/user; source units live under ops/systemd. Journal receives stdout/stderr. Restart on failure applies only after manual start; no boot/login autostart is installed.

Verify unit syntax before replacement, terminate only the identified existing project processes, start manually, verify HTTP/UI/CDP, database location and catalog counts, journal visibility, enabled state, and port ownership. Do not scrape, scan, download, or migrate user data during runtime migration.
