import { useMemo } from "react";
import type { CatalogueFilm } from "../types/api";
import { useCatalogue } from "./useCatalogue";

import {
  hasWatched,
  matchesCopyFilter,
  type CopyFilter,
} from "../catalogue/availability";
interface LibraryFilters {
  libraryId: number | null;
  search: string;
  genre: string;
  mediaType: string;
  resolution: string;
  copies: CopyFilter;
  watchStatus: string;
  inWatchlist: string;
  sortBy: string;
  sortOrder: "asc" | "desc";
  page: number;
  pageSize: number;
}

function sortValue(film: CatalogueFilm, key: string) {
  switch (key) {
    case "title":
      return film.work.title;
    case "release_year":
      return film.work.release_year;
    case "runtime":
      return film.work.runtime_minutes;
    case "imdb_rating":
      return film.work.imdb_rating;
    case "tmdb_rating":
      return film.work.tmdb_rating;
    case "user_rating":
      return film.personal_record?.user_rating;
    default:
      return film.added_at;
  }
}

const empty: CatalogueFilm[] = [];
export function useLibraryItems(filters: LibraryFilters) {
  const query = useCatalogue();
  const allItems = query.data ?? empty;
  const {
    libraryId,
    search,
    genre,
    mediaType,
    resolution,
    copies,
    watchStatus,
    inWatchlist,
    sortBy,
    sortOrder,
    page,
    pageSize,
  } = filters;
  const allGenres = useMemo(
    () =>
      Array.from(
        new Set(
          allItems.flatMap((film) => film.work.genres.map((g) => g.name)),
        ),
      ).sort(),
    [allItems],
  );
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const rows = allItems.filter((film) => {
      const work = film.work;
      if (mediaType !== "ALL" && mediaType !== work.work_type) return false;
      if (libraryId !== null && !film.library_ids.includes(libraryId))
        return false;
      if (
        term &&
        ![
          work.title,
          work.original_title,
          work.persian_title,
          work.imdb_id,
        ].some((value) => value?.toLowerCase().includes(term))
      )
        return false;
      if (
        genre !== "ALL" &&
        !work.genres.some((g) => g.name === genre || g.persian_name === genre)
      )
        return false;
      if (!matchesCopyFilter(film, copies)) return false;
      if (
        resolution !== "ALL" &&
        !film.media_files.some(
          (file) =>
            file.resolution?.toLowerCase().includes(resolution.toLowerCase()) ||
            (resolution === "4K" &&
              (file.resolution?.includes("2160") ||
                file.source_type?.includes("4K"))),
        )
      )
        return false;
      if (
        watchStatus !== "ALL" &&
        (watchStatus === "WATCHED") !== hasWatched(film)
      )
        return false;
      return (
        inWatchlist === "ALL" ||
        (inWatchlist === "IN_WATCHLIST") ===
          !!film.personal_record?.in_watchlist
      );
    });
    const direction = sortOrder === "asc" ? 1 : -1;
    return rows.sort((a, b) => {
      const left = sortValue(a, sortBy),
        right = sortValue(b, sortBy);
      if (left == null && right != null) return 1;
      if (right == null && left != null) return -1;
      const comparison =
        typeof left === "number" && typeof right === "number"
          ? left - right
          : String(left ?? "").localeCompare(String(right ?? ""));
      return direction * (comparison || a.work.id - b.work.id);
    });
  }, [
    allItems,
    libraryId,
    search,
    genre,
    mediaType,
    resolution,
    copies,
    watchStatus,
    inWatchlist,
    sortBy,
    sortOrder,
  ]);
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const items = filtered.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  );
  return {
    ...query,
    allItems,
    items,
    allGenres,
    currentPage,
    totalCount: filtered.length,
    totalPages,
  };
}
