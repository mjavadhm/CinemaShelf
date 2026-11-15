# English interface and collection refresh walkthrough

## Result
The complete frontend now uses English interface text, English date/number formatting, and left-to-right document layout. The application shell, movie/person details, watchlist/downloads, error states, and all existing dialogs were reviewed for translatable literals. Existing catalog records, personal ratings, notes, filesystem paths, and user-defined library names are preserved.

## Visual and interaction changes
- Responsive left navigation with a mobile drawer, simpler collection search, existing library/tools actions, and storage cards.
- Dark cinema palette with a warm accent, quieter borders, consistent typography, visible focus styles, and reduced-motion support.
- Collection heading and poster cards, with explicit `YOU`, `IMDb`, and `TMDB` rating labels so a public score is never confused with a personal score.
- A dedicated filter panel with labeled library, genre, resolution, watchlist, and connected-drive controls; watched/unwatched segmented buttons; active filter count and removable chips; reset; sort field and direction; page-size selection.
- Selected values remain visible when a filter has no matches. Previous query results remain visible while new results load, with an Updating results indicator. Filtered empty results use the no-match state instead of the empty-library onboarding state.
- Generated storage labels are displayed in English; source film and person names take priority over Persian display aliases. Other catalog content retains its stored language.

## Sorting and contracts
`LibraryPage` and the `useLibraryItems` fallback both default to `user_rating` descending. Reset restores that default. Sorting by title initially uses ascending order. The sort direction label reflects title, date, or numeric ordering. The existing backend already implements nulls-last and a stable ID tie-breaker.

The request remains `GET /api/library/items` with the existing parameters. No backend code, endpoint, database schema, or stored data was changed. Genre/watch status/watchlist/library filters and sorting apply server-side before pagination. Resolution and connected-drive filtering retain their existing page-local semantics, now explicitly labeled `/ page` in the controls.

## Verification
- `npm run build`: TypeScript and Vite production build passed after the final changes.
- Translation audit of TypeScript/JSX literals: only two Persian strings remain, used as lookup keys to translate existing generated storage labels; no Persian interface copy remains.
- `git diff --check`: passed.
- Real browser: checked 1440×1100 desktop and 390×844 mobile layouts, mobile navigation, English watchlist, Letterboxd file/browser tabs, genre plus watch-status filtering, sort reversal, and reset restoring My rating / Highest first.
- Read-only API verification against the local SQLite-backed app: all 330 titles sorted with personal scores descending and unrated titles last; genre-filtered response also passed the ordering check.
- Real backend startup and local requests were used for browser verification. Existing backend processes had stopped during development and were restarted with `SCHEDULER_ENABLED=false`, port 18080, and no access-log noise.
- No scraping, scanning, player launch, downloads, or personal-data mutation was triggered as part of verification.

The running Vite frontend picks up these changes at http://127.0.0.1:5173/. Browser preview: /tmp/cinemashelf-english-desktop.jpg.
