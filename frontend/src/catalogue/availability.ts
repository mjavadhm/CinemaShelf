import type { CatalogueFilm } from "../types/api";

export type CopyFilter =
  | "ALL"
  | "WITH_FILE"
  | "NO_FILE"
  | "LETTERBOXD_NO_FILE"
  | "PLAYABLE";

export function hasWatched(film: CatalogueFilm) {
  const personal = film.personal_record;
  return (
    !!personal &&
    (personal.user_rating != null ||
      (personal.watch_count ?? 0) > 0 ||
      ["COMPLETED", "WATCHING", "WATCHED"].includes(
        personal.watch_status || "",
      ))
  );
}

export function matchesCopyFilter(film: CatalogueFilm, copies: CopyFilter) {
  switch (copies) {
    case "WITH_FILE":
      return film.media_files.length > 0;
    case "NO_FILE":
      return !film.media_files.length;
    case "LETTERBOXD_NO_FILE":
      return (
        !film.media_files.length &&
        film.letterboxd_linked &&
        film.personal_record?.user_rating != null
      );
    case "PLAYABLE":
      return film.media_files.some((file) => file.is_online);
    default:
      return true;
  }
}
