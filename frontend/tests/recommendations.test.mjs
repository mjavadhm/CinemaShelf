import assert from "node:assert/strict";
import test from "node:test";
import { matchesCopyFilter } from "../src/catalogue/availability.ts";
import { recentCopies, relatedFilms, tonightPicks } from "../src/catalogue/recommendations.ts";

function film(id, { directors = [], genres = [], personal = null, files = [], runtime = null, linked = false } = {}) {
  return {
    work: { id, title: `Film ${id}`, work_type: "MOVIE", genres: genres.map(name => ({ name })), runtime_minutes: runtime },
    directors, media_files: files, personal_record: personal, letterboxd_linked: linked,
  };
}

test("ratings without a copy influence director affinity in both directions", () => {
  const liked = film(1, { directors: ["A"], personal: { user_rating: 10 }, linked: true });
  const disliked = film(2, { directors: ["B"], personal: { user_rating: 2 } });
  const candidates = [film(3, { directors: ["B"] }), film(4), film(5, { directors: ["A"] })];
  const picks = tonightPicks([liked, disliked, ...candidates], false, false);
  assert.deepEqual(picks.map(p => p.film.work.id), [5, 4, 3]);
  assert.match(picks[0].reason, /A.*Film 1 10\/10/);
});

test("tonight prefers playable watchlist copies and filters unknown or long runtimes", () => {
  const personal = { in_watchlist: true };
  const files = [{ id: 8, is_online: true }];
  const rows = [
    film(1, { personal, files: [{ is_online: false }], runtime: 92 }),
    film(2, { files, runtime: 85 }), film(3, { personal, files, runtime: 100 }),
    film(4, { personal }), film(5, { personal: { watch_count: 1 }, files }),
  ];
  assert.deepEqual(tonightPicks(rows, false, false).map(p => p.film.work.id), [3, 2, 1, 4]);
  const [short] = tonightPicks(rows, true, true);
  assert.equal(tonightPicks(rows, true, true).length, 1);
  assert.equal(short.film.work.id, 1);
  assert.equal(short.file, undefined);
  assert.deepEqual(tonightPicks([], false, false), []);
});

test("related films connect a favourite to unseen works with shared credits or genres", () => {
  const seed = film(1, { directors: ["A"], genres: ["Crime"], personal: { user_rating: 9 } });
  const rows = [seed, film(2, { genres: ["Crime"] }), film(3, { directors: ["A"] }),
    film(4), film(5, { directors: ["A"], personal: { watch_status: "COMPLETED" } })];
  assert.deepEqual(relatedFilms(rows, seed).map(p => [p.film.work.id, p.reason]),
    [[3, "Director: A"], [2, "Crime"]]);
});

test("fileless ratings and offline copies have distinct filters and import dates", () => {
  const personal = { user_rating: 8 };
  const fileless = film(1, { personal, linked: true });
  const offline = film(2, { personal, linked: true, files: [{ is_online: false, created_at: "2026-04-04" }] });
  assert.equal(matchesCopyFilter(fileless, "LETTERBOXD_NO_FILE"), true);
  for (const other of [offline, film(3, { personal }), film(4, { linked: true })])
    assert.equal(matchesCopyFilter(other, "LETTERBOXD_NO_FILE"), false);
  assert.equal(matchesCopyFilter(offline, "WITH_FILE"), true);
  assert.equal(matchesCopyFilter(offline, "PLAYABLE"), false);
  const multi = film(5, { files: [{ created_at: "2026-01-01" }, { created_at: "2026-05-01" }] });
  assert.deepEqual(recentCopies([fileless, offline, multi]).map(p => p.film.work.id), [5, 2]);
});
