import type { CatalogueFilm } from "../types/api";
import { hasWatched } from "./availability.ts";

export function unseenFilms(films: CatalogueFilm[]) {
  return films.filter(
    (film) =>
      film.work.work_type === "MOVIE" &&
      !hasWatched(film) &&
      !["DROPPED", "ON_HOLD"].includes(
        film.personal_record?.watch_status ?? "",
      ),
  );
}

interface Signal {
  total: number;
  count: number;
  favourite: CatalogueFilm;
}

function record(
  map: Map<string, Signal>,
  name: string,
  film: CatalogueFilm,
  rating: number,
) {
  const prior = map.get(name);
  // A six is neutral on the ten-point personal scale. Low ratings contribute negative evidence.
  const favourite =
    prior && (prior.favourite.personal_record?.user_rating ?? 0) >= rating
      ? prior.favourite
      : film;
  map.set(name, {
    total: (prior?.total ?? 0) + (rating - 6),
    count: (prior?.count ?? 0) + 1,
    favourite,
  });
}

export function tonightPicks(
  films: CatalogueFilm[],
  shortOnly: boolean,
  watchlistOnly: boolean,
) {
  const directors = new Map<string, Signal>();
  const genres = new Map<string, Signal>();
  for (const film of films) {
    const rating = film.personal_record?.user_rating;
    if (rating == null || film.work.work_type !== "MOVIE") continue;
    for (const name of film.directors) record(directors, name, film, rating);
    for (const genre of film.work.genres)
      record(genres, genre.name, film, rating);
  }

  return unseenFilms(films)
    .filter(
      (film) =>
        (!watchlistOnly || film.personal_record?.in_watchlist) &&
        (!shortOnly ||
          (film.work.runtime_minutes != null &&
            film.work.runtime_minutes > 0 &&
            film.work.runtime_minutes < 100)),
    )
    .map((film) => {
      const watchlisted = !!film.personal_record?.in_watchlist;
      const file = film.media_files.find((file) => file.is_online);
      const tier = (file ? 0 : 2) + (watchlisted ? 0 : 1);
      let score = 0;
      let best = 0;
      let reason = watchlisted
        ? "From your watchlist."
        : "An unwatched title in your collection.";
      function weigh(
        signal: Signal | undefined,
        weight: number,
        connection: string,
      ) {
        if (!signal) return;
        const affinity = (weight * signal.total) / (signal.count + 2);
        score += affinity;
        const source = signal.favourite;
        const rating = source.personal_record?.user_rating ?? 0;
        if (affinity > best && rating >= 7) {
          best = affinity;
          reason = `${connection} You rated ${source.work.title} ${rating}/10.`;
        }
      }
      for (const director of film.directors)
        weigh(directors.get(director), 5, `Also directed by ${director}.`);
      const genreWeight = 1 / Math.sqrt(Math.max(film.work.genres.length, 1));
      for (const genre of film.work.genres)
        weigh(
          genres.get(genre.name),
          genreWeight,
          `Another ${genre.name.toLowerCase()} film.`,
        );
      return { film, file, tier, score, reason };
    })
    .sort(
      (a, b) =>
        a.tier - b.tier ||
        b.score - a.score ||
        (b.film.work.tmdb_rating ?? 0) - (a.film.work.tmdb_rating ?? 0) ||
        a.film.work.id - b.film.work.id,
    );
}

export function relatedFilms(films: CatalogueFilm[], seed: CatalogueFilm) {
  const genres = new Set(seed.work.genres.map((genre) => genre.name));
  return unseenFilms(films)
    .filter((film) => film.work.id !== seed.work.id)
    .map((film) => {
      const directors = film.directors.filter((name) =>
        seed.directors.includes(name),
      );
      const shared = film.work.genres
        .filter((genre) => genres.has(genre.name))
        .map((genre) => genre.name);
      const unionSize = genres.size + film.work.genres.length - shared.length;
      return {
        film,
        score: directors.length * 3 + shared.length / Math.max(unionSize, 1),
        reason: directors.length
          ? `Director: ${directors.join(", ")}`
          : shared.join(", "),
      };
    })
    .filter((item) => item.score > 0)
    .sort(
      (a, b) =>
        b.score - a.score ||
        Number(!!b.film.personal_record?.in_watchlist) -
          Number(!!a.film.personal_record?.in_watchlist) ||
        a.film.work.id - b.film.work.id,
    );
}

export function favouriteSlides(films: CatalogueFilm[]) {
  const favourites = films
    .filter(film => film.work.work_type === "MOVIE" && (film.personal_record?.user_rating ?? 0) >= 7)
    .sort((a, b) =>
      (b.personal_record?.user_rating ?? 0) - (a.personal_record?.user_rating ?? 0) ||
      a.work.title.localeCompare(b.work.title) || a.work.id - b.work.id
    );
  const slides = [];
  const previews = new Set<string>();
  for (const seed of favourites) {
    const matches = relatedFilms(films, seed);
    const preview = matches.slice(0, 4);
    const signature = preview.map(({ film }) => film.work.id).sort((a, b) => a - b).join(",");
    if (!preview.length || previews.has(signature)) continue;
    slides.push({ seed, preview, total: matches.length });
    previews.add(signature);
    if (slides.length === 5) break;
  }
  return slides;
}

export function recentCopies(films: CatalogueFilm[]) {
  return films
    .filter((film) => film.media_files.length > 0)
    .map((film) => ({
      film,
      date: film.media_files.reduce(
        (latest, file) => (file.created_at > latest ? file.created_at : latest),
        "",
      ),
    }))
    .sort(
      (a, b) => b.date.localeCompare(a.date) || b.film.work.id - a.film.work.id,
    )
    .slice(0, 4);
}
