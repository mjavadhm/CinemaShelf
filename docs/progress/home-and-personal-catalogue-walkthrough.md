# Personal catalogue and Home

The Library service exposes `GET /api/library/catalogue`. Each result represents one work with an archive entry, a personal rating or a watchlist flag. It includes a metadata summary, directors, personal record, library memberships, Letterboxd mapping flag and a compact list of registered copies. The existing archive endpoints continue to operate on actual library entries. Reading the catalogue requires no migration, import or job.

Library applies search, filters and sorting to this collection before pagination. A registered file counts as a copy even when its drive is unplugged. The Letterboxd filter requires a linked work, a current personal score and zero registered files. CinemaShelf stores a shared personal score, so a later manual edit of that score is reflected here too.

Home at `/` and Library at `/library` share the catalogue query. Tonight ranks unseen films within availability and watchlist groups using personal ratings for directors and genres. Scores above six add affinity and scores below six reduce it. A positive match cites a rated title, and sparse profiles fall back to a watchlist or collection explanation. Playback is available when a copy is online. The favourites selector compares shared directors and genres. Recently added files uses the newest file registration per work.

## Verification

- The local API and Library displayed 447 works and 118 Letterboxd-linked rated works without a registered copy. The latter included 117 works without a previous archive entry.
- The browser showed Digger linked to a 10/10 rating for 21 Grams. Another pick advanced to 2001: A Space Odyssey and the runtime control selected a 90-minute film. The Library filter showed the personal ratings for Babel and The Dark Knight.
- The catalogue integration test covers fileless personal records, offline copies and duplicate prevention. Four frontend tests exercise ranking, filtering and recent copies. The focused backend suite passed all 14 tests, the frontend suite passed all seven tests and the production build succeeded.
