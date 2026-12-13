import { FilmProgramme } from "../components/FilmProgramme";
import { hasWatched, type CopyFilter } from "../catalogue/availability";
import { FilmPoster } from "../components/FilmPoster";
import { SelectField } from "../components/ui/SelectField";
import React, { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import {
  Star,
  HardDrive,
  Filter,
  Plus,
  BookmarkCheck,
  Film,
  Loader2,
  FolderOpen,
  ChevronLeft,
  ChevronRight,
  X,
  ArrowDown,
  ArrowUp,
  Check,
  RotateCcw,
  Bookmark,
} from "lucide-react";
import { useLibraryItems } from "../hooks/useLibraryItems";
import { useLibraries } from "../hooks/useLibraries";
import type { CatalogueFilm } from "../types/api";
import { AddWorkModal } from "../components/AddWorkModal";
import { ManageLibrariesModal } from "../components/ManageLibrariesModal";

const copyLabels: Record<CopyFilter, string> = {
  ALL: "All titles",
  WITH_FILE: "With a local copy",
  NO_FILE: "No local copy",
  LETTERBOXD_NO_FILE: "Letterboxd rated, no copy",
  PLAYABLE: "Playable now",
};

function getPageRange(current: number, total: number): number[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: number[] = [1];
  if (current > 3) pages.push(-1);
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  for (let i = start; i <= end; i++) {
    pages.push(i);
  }
  if (current < total - 2) pages.push(-1);
  pages.push(total);
  return pages;
}

function getBestResolution(item: CatalogueFilm): string {
  const files = item.media_files || [];
  if (
    files.some(
      (f) =>
        f.resolution?.includes("2160") ||
        f.resolution?.toLowerCase().includes("4k"),
    )
  ) {
    return "4K UHD";
  }
  if (files.some((f) => f.resolution?.includes("1080"))) {
    return "1080p";
  }
  if (files.some((f) => f.resolution?.includes("720"))) {
    return "720p";
  }
  if (item.status === "WANTED") {
    return "Wanted";
  }
  return "SD";
}

function isItemOnline(item: CatalogueFilm): boolean {
  const files = item.media_files || [];
  if (files.length === 0) return false;
  return files.some((f) => f.is_online);
}

export const LibraryPage: React.FC<{
  searchQuery: string;
  clearSearch: () => void;
}> = ({ searchQuery, clearSearch }) => {
  const [selectedLibraryId, setSelectedLibraryId] = useState<number | null>(
    null,
  );
  const [resolutionFilter, setResolutionFilter] = useState<string>("ALL");
  const [copies, setCopies] = useState<CopyFilter>("ALL");
  const [mediaType,setMediaType]=useState("ALL");
  const [selectedGenre, setSelectedGenre] = useState<string>("ALL");
  const [watchStatus, setWatchStatus] = useState<
    "ALL" | "WATCHED" | "UNWATCHED"
  >("ALL");
  const [watchlistStatus, setWatchlistStatus] = useState<
    "ALL" | "IN_WATCHLIST" | "NOT_IN_WATCHLIST"
  >("ALL");
  const [sortBy, setSortBy] = useState<string>("user_rating");
  const [sortOrder, setSortOrder] = useState<"desc" | "asc">("desc");
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(48);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isManageLibrariesOpen, setIsManageLibrariesOpen] = useState(false);

  const { libraries } = useLibraries();

  const {
    items,
    allItems,
    allGenres,
    totalCount,
    totalPages,
    isLoading,
    isFetching,
    currentPage,
    isError,
    error,
  } = useLibraryItems({
    libraryId: selectedLibraryId,
    search: searchQuery,
    mediaType,
    genre: selectedGenre,
    resolution: resolutionFilter,
    copies,
    watchStatus,
    inWatchlist: watchlistStatus,
    sortBy,
    sortOrder,
    page,
    pageSize,
  });

  const hasActiveFilters =
    selectedLibraryId !== null ||
    mediaType !== "ALL" ||
    selectedGenre !== "ALL" ||
    resolutionFilter !== "ALL" ||
    copies !== "ALL" ||
    watchStatus !== "ALL" ||
    watchlistStatus !== "ALL" ||
    sortBy !== "user_rating" ||
    sortOrder !== "desc";

  const handleResetFilters = () => {
    setSelectedLibraryId(null);
    setMediaType("ALL");
    setSelectedGenre("ALL");
    setResolutionFilter("ALL");
    setCopies("ALL");
    setWatchStatus("ALL");
    setWatchlistStatus("ALL");
    setSortBy("user_rating");
    setSortOrder("desc");
    setPage(1);
  };

  const handleSortChange = (newSortBy: string) => {
    setSortBy(newSortBy);
    if (newSortBy === "title") {
      setSortOrder("asc");
    } else {
      setSortOrder("desc");
    }
  };

  const toggleSortOrder = () => {
    setSortOrder((prev) => (prev === "desc" ? "asc" : "desc"));
  };

  const activeFilters = [
    ...(selectedLibraryId !== null
      ? [
          {
            key: "library",
            label:
              libraries.find((lib) => lib.id === selectedLibraryId)?.name ||
              "Library",
            clear: () => setSelectedLibraryId(null),
          },
        ]
      : []),
    ...(mediaType !== "ALL" ? [{key:"mediaType",label:mediaType==="SHOW"?"Series":"Movies",clear:()=>setMediaType("ALL")}] : []),
    ...(selectedGenre !== "ALL"
      ? [
          {
            key: "genre",
            label: selectedGenre,
            clear: () => setSelectedGenre("ALL"),
          },
        ]
      : []),
    ...(resolutionFilter !== "ALL"
      ? [
          {
            key: "resolution",
            label: resolutionFilter,
            clear: () => setResolutionFilter("ALL"),
          },
        ]
      : []),
    ...(watchStatus !== "ALL"
      ? [
          {
            key: "watch-status",
            label: watchStatus === "WATCHED" ? "Watched" : "Unwatched",
            clear: () => setWatchStatus("ALL"),
          },
        ]
      : []),
    ...(watchlistStatus !== "ALL"
      ? [
          {
            key: "watchlist",
            label:
              watchlistStatus === "IN_WATCHLIST"
                ? "In watchlist"
                : "Not in watchlist",
            clear: () => setWatchlistStatus("ALL"),
          },
        ]
      : []),
    ...(copies !== "ALL"
      ? [
          {
            key: "online",
            label: copyLabels[copies],
            clear: () => setCopies("ALL"),
          },
        ]
      : []),
  ];
  const sortDirectionLabel =
    sortBy === "title"
      ? sortOrder === "asc"
        ? "A to Z"
        : "Z to A"
      : ["added_at", "release_year"].includes(sortBy)
        ? sortOrder === "desc"
          ? "Newest first"
          : "Oldest first"
        : sortOrder === "desc"
          ? "Highest first"
          : "Lowest first";

  useEffect(() => {
    if (page > currentPage) setPage(currentPage);
  }, [page, currentPage]);

  // Reset to page 1 on search, filter, or sort change
  useEffect(() => {
    setPage(1);
  }, [
    searchQuery,
    selectedLibraryId,
    mediaType,
    selectedGenre,
    resolutionFilter,
    copies,
    watchStatus,
    watchlistStatus,
    sortBy,
    sortOrder,
    pageSize,
  ]);

  const programmeFilms =
    page === 1 && !searchQuery.trim() && !hasActiveFilters
      ? items
          .slice(0, 3)
          .filter((item) => item.personal_record?.user_rating != null)
      : [];
  return (
    <div className="catalogue">
      {programmeFilms.length > 0 && <FilmProgramme films={programmeFilms} />}
      <div className="catalogue-heading">
        <h1 className="page-title">Film library</h1>
        {!isLoading && !isError && (
          <span className="title-count">{totalCount} titles</span>
        )}
        <button
          className="folder-action"
          onClick={() => setIsManageLibrariesOpen(true)}
        >
          <FolderOpen size={16} /> Folders &amp; scans
        </button>
      </div>
      <div className="catalogue-layout">
        <aside className="filter-rail" aria-label="Collection filters">
          <div className="rail-heading">
            <h2>
              <Filter size={16} />
              Filters
            </h2>
            <button
              type="button"
              className="filter-disclosure"
              aria-expanded={filtersOpen}
              aria-controls="filter-fields"
              onClick={() => setFiltersOpen(!filtersOpen)}
            >
              <Filter size={16} />
              Filters{activeFilters.length > 0 && ` (${activeFilters.length})`}
              {filtersOpen ? <X size={15} /> : <Plus size={15} />}
            </button>
            {hasActiveFilters && (
              <button className="reset-filters" onClick={handleResetFilters}>
                <RotateCcw size={12} /> Reset
              </button>
            )}
          </div>
          <div
            id="filter-fields"
            className={`rail-fields ${filtersOpen ? "rail-fields-open" : ""}`}
          >
            <label className="filter-field"><span>Type</span><select value={mediaType} onChange={e=>setMediaType(e.target.value)}><option value="ALL">Movies and series</option><option value="MOVIE">Movies</option><option value="SHOW">Series</option></select></label>
            <label className="filter-field" htmlFor="copies-filter">
              <span>Copies</span>
              <SelectField
                id="copies-filter"
                value={copies}
                onValueChange={(value) => setCopies(value as CopyFilter)}
                active={copies !== "ALL"}
                options={Object.entries(copyLabels).map(([value, label]) => ({
                  value,
                  label,
                }))}
              />
            </label>
            <label className="filter-field" htmlFor="library-filter">
              <span>Library</span>
              <SelectField
                id="library-filter"
                value={
                  selectedLibraryId === null ? "ALL" : String(selectedLibraryId)
                }
                onValueChange={(value) =>
                  setSelectedLibraryId(value === "ALL" ? null : Number(value))
                }
                active={selectedLibraryId !== null}
                options={[
                  { value: "ALL", label: "All libraries" },
                  ...libraries.map((lib) => ({
                    value: String(lib.id),
                    label: lib.name,
                  })),
                ]}
              />
            </label>
            <label className="filter-field" htmlFor="genre-filter">
              <span>Genre</span>
              <SelectField
                id="genre-filter"
                value={selectedGenre}
                onValueChange={setSelectedGenre}
                active={selectedGenre !== "ALL"}
                options={[
                  { value: "ALL", label: "All genres" },
                  ...allGenres.map((genre) => ({ value: genre, label: genre })),
                ]}
              />
            </label>
            <label className="filter-field" htmlFor="resolution-filter">
              <span>Resolution</span>
              <SelectField
                id="resolution-filter"
                value={resolutionFilter}
                onValueChange={setResolutionFilter}
                active={resolutionFilter !== "ALL"}
                options={[
                  { value: "ALL", label: "Any resolution" },
                  { value: "4K", label: "4K UHD" },
                  { value: "1080p", label: "1080p Full HD" },
                  { value: "720p", label: "720p HD" },
                ]}
              />
            </label>
            <label className="filter-field" htmlFor="watchlist-filter">
              <span>Watchlist</span>
              <SelectField
                id="watchlist-filter"
                value={watchlistStatus}
                onValueChange={(value) =>
                  setWatchlistStatus(value as typeof watchlistStatus)
                }
                active={watchlistStatus !== "ALL"}
                options={[
                  { value: "ALL", label: "Any watchlist status" },
                  { value: "IN_WATCHLIST", label: "In my watchlist" },
                  { value: "NOT_IN_WATCHLIST", label: "Not in watchlist" },
                ]}
              />
            </label>

            <div className="flex items-center gap-3 flex-wrap">
              <span className="text-[11px] text-slate-500">Watch status</span>
              <div
                className="segmented-control"
                role="group"
                aria-label="Watch status"
              >
                {(["ALL", "WATCHED", "UNWATCHED"] as const).map((status) => (
                  <button
                    type="button"
                    key={status}
                    aria-pressed={watchStatus === status}
                    onClick={() => setWatchStatus(status)}
                    className={watchStatus === status ? "segment-active" : ""}
                  >
                    {status === "ALL"
                      ? "All films"
                      : status === "WATCHED"
                        ? "Watched"
                        : "Unwatched"}
                  </button>
                ))}
              </div>
            </div>
          </div>
          {activeFilters.length > 0 && (
            <div
              className="flex flex-wrap gap-2 pt-4 mt-4 border-t border-white/[0.06]"
              aria-label="Active filters"
            >
              {activeFilters.map((filter) => (
                <button
                  key={filter.key}
                  type="button"
                  onClick={filter.clear}
                  className="filter-chip"
                  aria-label={`Remove ${filter.label} filter`}
                >
                  {filter.label}
                  <X className="w-3 h-3" />
                </button>
              ))}
            </div>
          )}
        </aside>
        <section className="catalogue-results" aria-label="Film results">
          <div className="results-toolbar">
            <div className="sort-tools">
              <label
                htmlFor="sort-by"
                className="text-[11px] text-slate-500 mr-1"
              >
                Sort by
              </label>
              <div className="relative">
                <SelectField
                  id="sort-by"
                  value={sortBy}
                  onValueChange={handleSortChange}
                  active
                  compact
                  icon={<Star size={14} />}
                  options={[
                    { value: "user_rating", label: "My rating" },
                    { value: "added_at", label: "Date added" },
                    { value: "imdb_rating", label: "IMDb rating" },
                    { value: "tmdb_rating", label: "TMDB rating" },
                    { value: "release_year", label: "Release year" },
                    { value: "runtime", label: "Runtime" },
                    { value: "title", label: "Title" },
                  ]}
                />
              </div>
              <button
                type="button"
                onClick={toggleSortOrder}
                className="sort-direction"
                title="Reverse sort order"
                aria-label={`Sort order: ${sortDirectionLabel}. Reverse sort order.`}
              >
                {sortOrder === "desc" ? (
                  <ArrowDown className="w-3.5 h-3.5" />
                ) : (
                  <ArrowUp className="w-3.5 h-3.5" />
                )}
                <span>{sortDirectionLabel}</span>
              </button>
            </div>

            <span className="result-status" role="status">
              {isLoading
                ? "Loading films…"
                : isFetching
                  ? "Updating…"
                  : `${items.length} on this page`}
            </span>
            <label
              className="flex items-center gap-2 shrink-0 whitespace-nowrap"
              htmlFor="page-size"
            >
              Per page
              <SelectField
                id="page-size"
                className="ui-page-size"
                label="Films per page"
                value={String(pageSize)}
                onValueChange={(value) => setPageSize(Number(value))}
                compact
                options={[24, 48, 96].map((size) => ({
                  value: String(size),
                  label: String(size),
                }))}
              />
            </label>
          </div>

          {/* Loading Skeleton */}
          {isLoading && (
            <div className="poster-wall">
              {Array.from({ length: 10 }).map((_, i) => (
                <div
                  key={i}
                  className="bg-shelf-card border border-shelf-border rounded-xl overflow-hidden animate-pulse flex flex-col"
                >
                  <div className="aspect-[2/3] bg-slate-800" />
                  <div className="p-3.5 space-y-2">
                    <div className="h-4 bg-slate-800 rounded w-3/4" />
                    <div className="h-3 bg-slate-800/60 rounded w-1/2" />
                    <div className="h-3 bg-slate-800/40 rounded w-1/3" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Error State */}
          {isError && (
            <div className="p-8 text-center bg-red-500/10 border border-red-500/30 rounded-2xl space-y-2">
              <p className="text-red-400 text-sm font-bold">
                {" "}
                Unable to load your library{" "}
              </p>
              <p className="text-slate-400 text-xs">
                {(error as any)?.message || "The server is not responding."}
              </p>
            </div>
          )}

          {/* Empty State: Completely Empty Library */}
          {!isLoading &&
            !isError &&
            allItems.length === 0 &&
            !hasActiveFilters &&
            !searchQuery.trim() && (
              <div className="p-12 text-center bg-shelf-card border border-shelf-border rounded-2xl space-y-4 max-w-lg mx-auto">
                <div className="w-16 h-16 rounded-2xl bg-shelf-amber/15 text-shelf-amber mx-auto flex items-center justify-center">
                  <Film className="w-8 h-8" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">
                    {" "}
                    Your collection starts here{" "}
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">
                    {" "}
                    Connect a folder to scan your archive, or find a title on
                    TMDB.{" "}
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-3 pt-2">
                  <button
                    onClick={() => setIsManageLibrariesOpen(true)}
                    className="px-4 py-2 rounded-lg bg-shelf-amber hover:bg-shelf-amberHover text-black font-bold text-xs flex items-center gap-1.5 shadow-md shadow-shelf-amber/10 transition"
                  >
                    <FolderOpen className="w-4 h-4" />
                    <span> Connect a folder </span>
                  </button>
                  <button
                    onClick={() => setIsAddModalOpen(true)}
                    className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-medium text-xs flex items-center gap-1.5 border border-shelf-border transition"
                  >
                    <Plus className="w-4 h-4" />
                    <span> Find a film </span>
                  </button>
                  <Link
                    to="/watchlist"
                    className="px-4 py-2 rounded-lg bg-shelf-bg border border-shelf-border text-slate-300 hover:text-white text-xs flex items-center gap-1.5 transition"
                  >
                    <BookmarkCheck className="w-4 h-4" />
                    <span> Letterboxd & downloads </span>
                  </Link>
                </div>
              </div>
            )}

          {/* Empty State: Filter Matched Nothing */}
          {!isLoading &&
            !isError &&
            (allItems.length > 0 ||
              hasActiveFilters ||
              Boolean(searchQuery.trim())) &&
            items.length === 0 && (
              <div className="p-12 text-center bg-shelf-card border border-shelf-border rounded-2xl space-y-3">
                <p className="text-sm text-slate-300 font-bold">
                  {" "}
                  {searchQuery.trim()
                    ? "No films match your search"
                    : "No films match these filters"}{" "}
                </p>
                <button
                  onClick={() => {
                    handleResetFilters();
                    clearSearch();
                  }}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 transition"
                >
                  {" "}
                  Show all films{" "}
                </button>
              </div>
            )}

          {/* Movie Cards Grid */}
          {!isLoading && items.length > 0 && (
            <div className="poster-wall">
              {items.map((item) => {
                const movie = item.work;
                const bestRes = getBestResolution(item);
                const isOnline = isItemOnline(item);
                const pr = item.personal_record;
                const userRating = pr?.user_rating;
                const isWatched = hasWatched(item);
                const inWatchlist = Boolean(pr?.in_watchlist);

                return (
                  <Link
                    to={`/works/${movie.id}`}
                    key={movie.id}
                    className="movie-card group"
                  >
                    <FilmPoster
                      id={movie.id}
                      title={movie.title}
                      year={movie.release_year}
                      path={movie.poster_path}
                    />
                    <div className="film-caption">
                      <div className="film-byline">
                        <span>
                          {[
                            movie.release_year,
                            movie.runtime_minutes &&
                              `${movie.runtime_minutes} min`,
                          ]
                            .filter(Boolean)
                            .join(" / ")}
                        </span>
                        {userRating != null ? (
                          <span
                            className="my-score"
                            title="My rating out of ten"
                          >
                            <Star size={12} fill="currentColor" /> My rating{" "}
                            {userRating}
                          </span>
                        ) : movie.imdb_rating != null ? (
                          <span>IMDb {movie.imdb_rating}</span>
                        ) : movie.tmdb_rating != null ? (
                          <span>TMDB {movie.tmdb_rating.toFixed(1)}</span>
                        ) : null}
                      </div>
                      <h3>{movie.work_type==="SHOW"?"Series · ":""}{movie.title}</h3>
                      {movie.original_title &&
                        movie.original_title.toLocaleLowerCase() !==
                          movie.title.toLocaleLowerCase() && (
                          <p className="original-title" dir="auto">
                            {movie.original_title}
                          </p>
                        )}
                      <p>
                        {(movie.genres || [])
                          .slice(0, 2)
                          .map((genre) => genre.name)
                          .join(", ")}
                      </p>
                      <div className="file-line">
                        <HardDrive size={12} />
                        <span>
                          {item.media_files?.length
                            ? `${isOnline ? "Available" : "Offline"} / ${bestRes}`
                            : item.letterboxd_linked && userRating != null
                              ? "Letterboxd / No local file"
                              : "No local file"}
                        </span>
                        {isWatched && (
                          <span title="Watched">
                            <Check size={14} />
                            <span className="sr-only">Watched</span>
                          </span>
                        )}
                        {inWatchlist && (
                          <span title="In watchlist">
                            <Bookmark size={13} />
                            <span className="sr-only">In watchlist</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}

          {/* Pagination Bar */}
          {totalPages > 1 && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 bg-shelf-card border border-shelf-border rounded-xl">
              <div className="text-xs text-slate-400">
                {" "}
                Page <span className="text-white font-bold">
                  {page}
                </span> of{" "}
                <span className="text-white font-bold">{totalPages}</span>{" "}
                (showing {(page - 1) * pageSize + 1} to{" "}
                {Math.min(page * pageSize, totalCount)} of {totalCount}{" "}
                titles){" "}
              </div>

              <div
                className="flex flex-wrap justify-center items-center gap-1.5"
                dir="ltr"
              >
                <button
                  onClick={() => {
                    setPage((p) => Math.max(1, p - 1));
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  disabled={page <= 1}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-shelf-border bg-slate-800 text-xs text-slate-300 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-700 transition"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span> Previous </span>
                </button>

                {getPageRange(page, totalPages).map((p, idx) =>
                  p === -1 ? (
                    <span
                      key={`dots-${idx}`}
                      className="px-1.5 text-slate-500 text-xs font-mono"
                    >
                      ...
                    </span>
                  ) : (
                    <button
                      key={p}
                      onClick={() => {
                        setPage(p);
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                      className={`min-w-[32px] h-8 rounded-lg text-xs font-bold transition border ${
                        page === p
                          ? "bg-shelf-amber text-black border-shelf-amber shadow-sm"
                          : "bg-slate-900/60 text-slate-300 border-shelf-border hover:bg-slate-800"
                      }`}
                    >
                      {p}
                    </button>
                  ),
                )}

                <button
                  onClick={() => {
                    setPage((p) => Math.min(totalPages, p + 1));
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  disabled={page >= totalPages}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-shelf-border bg-slate-800 text-xs text-slate-300 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-700 transition"
                >
                  <span> Next </span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Add Work Modal */}
      <AddWorkModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
      />

      {/* Manage Libraries Modal */}
      <ManageLibrariesModal
        isOpen={isManageLibrariesOpen}
        onClose={() => setIsManageLibrariesOpen(false)}
      />
    </div>
  );
};
