# CinemaShelf user services

These units are configured for the existing checkout at `/home/javad/Projects/CinemaShelf`. They run as the desktop user, using the existing Python virtual environment, Node installation, SQLite database, `.env`, and Chrome profile. The frontend remains the Vite development server so source changes continue to update immediately.

Installed copies live in `~/.config/systemd/user/`. None are enabled. Do not use `enable` or `enable --now` when following this setup.

```bash
systemctl --user start cinemashelf-frontend.service
systemctl --user status cinemashelf-backend.service cinemashelf-frontend.service cinemashelf-browser.service
journalctl --user -u cinemashelf-backend.service -f -o cat
```

For a presentation showing only new Letterboxd events:

```bash
journalctl --user -u cinemashelf-backend.service -f -n 0 -o cat | rg --line-buffered 'letterboxd\.'
```

Manage the running group through the backend:

```bash
systemctl --user restart cinemashelf-backend.service
systemctl --user stop cinemashelf-backend.service
```

Frontend and browser participate in backend stop/restart through `PartOf`; starting the frontend brings up the backend and its browser dependency. If the group is stopped, start `cinemashelf-frontend.service` to bring up everything. Units restart on failure while running, but are not configured to start at boot/login. No lingering setting was changed.

- UI: http://127.0.0.1:5173/
- API: http://127.0.0.1:18080/
- Chrome CDP: loopback port 9222; browser starts at `about:blank`, and scraping requires the existing explicit UI action.
- Database: `data/cinemashelf.db`, resolved relative to the existing checkout.
- API keys remain in the existing `.env`; they are not copied into unit definitions.
- Download scheduler stays disabled, matching the previous terminal invocation.
- User-manager graphical session environment is inherited for Chrome and player launches. These services target the current graphical desktop, not a headless host.

To update installed unit copies after editing source units:

```bash
install -m 644 ops/systemd/cinemashelf-*.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user restart cinemashelf-backend.service
```

Unit paths are machine-specific. Update project/Node/Chrome paths if the checkout or Node version moves. A service restart re-reads `.env`. Existing rolling file logs under `data/logs/` are retained alongside the system journal.
