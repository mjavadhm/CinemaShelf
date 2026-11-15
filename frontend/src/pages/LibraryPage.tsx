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
  Clock,
  RotateCcw,
  Bookmark,
} from "lucide-react";
import { useLibraryItems } from "../hooks/useLibraryItems";
import { useLibraries } from "../hooks/useLibraries";
import { getTmdbImageUrl, LibraryItem } from "../types/api";
import { AddWorkModal } from "../components/AddWorkModal";
import { ManageLibrariesModal } from "../components/ManageLibrariesModal";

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

function getBestResolution(item: LibraryItem): string {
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

function isItemOnline(item: LibraryItem): boolean {
  const files = item.media_files || [];
  if (files.length === 0) return false;
  return files.some((f) => f.is_online);
}

export const LibraryPage: React.FC<{ searchQuery: string }> = ({
  searchQuery,
}) => {
  const [selectedLibraryId, setSelectedLibraryId] = useState<number | null>(
    null,
  );
  const [resolutionFilter, setResolutionFilter] = useState<string>("ALL");
  const [onlineOnly, setOnlineOnly] = useState<boolean>(false);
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
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isManageLibrariesOpen, setIsManageLibrariesOpen] = useState(false);

  // Reset to page 1 on search, filter, or sort change
  useEffect(() => {
    setPage(1);
  }, [
    searchQuery,
    selectedLibraryId,
    selectedGenre,
    resolutionFilter,
    onlineOnly,
    watchStatus,
    watchlistStatus,
    sortBy,
    sortOrder,
    pageSize,
  ]);

  const { libraries } = useLibraries();

  const {
    items,
    allItems,
    allGenres,
    totalCount,
    totalPages,
    currentPage,
    isLoading,
    isFetching,
    isError,
    error,
  } = useLibraryItems({
    libraryId: selectedLibraryId,
    search: searchQuery,
    genre: selectedGenre,
    resolution: resolutionFilter,
    onlineOnly,
    watchStatus,
    inWatchlist: watchlistStatus,
    sortBy,
    sortOrder,
    page,
    pageSize,
  });

  const hasActiveFilters =
    selectedLibraryId !== null ||
    selectedGenre !== "ALL" ||
    resolutionFilter !== "ALL" ||
    onlineOnly ||
    watchStatus !== "ALL" ||
    watchlistStatus !== "ALL" ||
    sortBy !== "user_rating" ||
    sortOrder !== "desc";

  const handleResetFilters = () => {
    setSelectedLibraryId(null);
    setSelectedGenre("ALL");
    setResolutionFilter("ALL");
    setOnlineOnly(false);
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
    ...(onlineOnly
      ? [
          {
            key: "online",
            label: "Connected drives",
            clear: () => setOnlineOnly(false),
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

  return (
    <div className="space-y-6">
      <div className="collection-heading flex flex-col sm:flex-row sm:items-end justify-between gap-5 pt-2 pb-2">
        <div>
          <p className="text-[10px] font-semibold tracking-[0.24em] uppercase text-shelf-amber mb-3">
            Curated by you
          </p>
          <div className="flex items-center gap-3">
            <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight text-white">
              The collection<span className="text-shelf-amber">.</span>
            </h2>
            <span className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-slate-400 tabular-nums">
              {totalCount}
            </span>
          </div>
          <p className="text-sm text-slate-500 mt-3">
            Your films, your ratings, your next great watch.
          </p>
        </div>
        <button
          onClick={() => setIsManageLibrariesOpen(true)}
          className="button-secondary self-start sm:self-auto"
        >
          <FolderOpen className="w-4 h-4 text-shelf-amber" />
          Folders & scans
        </button>
      </div>

      <section className="filter-panel" aria-label="Collection filters">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg border border-shelf-amber/15 bg-shelf-amber/[0.07] flex items-center justify-center">
              <Filter className="w-4 h-4 text-shelf-amber" />
            </div>
            <h3 className="text-sm font-semibold">Refine your collection</h3>
            {activeFilters.length > 0 && (
              <span className="text-[10px] text-shelf-amber bg-shelf-amber/10 rounded-md px-1.5 py-0.5">
                {activeFilters.length} active
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={handleResetFilters}
            disabled={!hasActiveFilters}
            className="text-xs flex items-center gap-1.5 text-slate-400 hover:text-white disabled:opacity-30 disabled:cursor-default transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
          <label className="filter-field" htmlFor="library-filter">
            <span>Library</span>
            <select
              id="library-filter"
              value={selectedLibraryId ?? "ALL"}
              onChange={(e) =>
                setSelectedLibraryId(
                  e.target.value === "ALL" ? null : Number(e.target.value),
                )
              }
              data-active={selectedLibraryId !== null}
            >
              <option value="ALL">All libraries</option>
              {libraries.map((lib) => (
                <option key={lib.id} value={lib.id}>
                  {lib.name}
                </option>
              ))}
            </select>
          </label>
          <label className="filter-field" htmlFor="genre-filter">
            <span>Genre</span>
            <select
              id="genre-filter"
              value={selectedGenre}
              onChange={(e) => setSelectedGenre(e.target.value)}
              data-active={selectedGenre !== "ALL"}
            >
              <option value="ALL">All genres</option>
              {allGenres.map((genre) => (
                <option key={genre} value={genre}>
                  {genre}
                </option>
              ))}
            </select>
          </label>
          <label className="filter-field" htmlFor="resolution-filter">
            <span>
              Resolution{" "}
              <span className="text-slate-600 font-normal">/ page</span>
            </span>
            <select
              id="resolution-filter"
              value={resolutionFilter}
              onChange={(e) => setResolutionFilter(e.target.value)}
              data-active={resolutionFilter !== "ALL"}
            >
              <option value="ALL">Any resolution</option>
              <option value="4K">4K UHD</option>
              <option value="1080p">1080p Full HD</option>
              <option value="720p">720p HD</option>
            </select>
          </label>
          <label className="filter-field" htmlFor="watchlist-filter">
            <span>Watchlist</span>
            <select
              id="watchlist-filter"
              value={watchlistStatus}
              onChange={(e) =>
                setWatchlistStatus(e.target.value as typeof watchlistStatus)
              }
              data-active={watchlistStatus !== "ALL"}
            >
              <option value="ALL">Any watchlist status</option>
              <option value="IN_WATCHLIST">In my watchlist</option>
              <option value="NOT_IN_WATCHLIST">Not in watchlist</option>
            </select>
          </label>
          <div className="filter-field col-span-2 md:col-span-1">
            <span id="availability-label">
              Availability{" "}
              <span className="text-slate-600 font-normal">/ page</span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={onlineOnly}
              aria-labelledby="availability-label availability-description"
              onClick={() => setOnlineOnly(!onlineOnly)}
              className={`availability-control ${onlineOnly ? "availability-control-active" : ""}`}
            >
              <HardDrive className="w-4 h-4 shrink-0" />
              <span id="availability-description" className="flex-1 text-left">
                Connected only
              </span>
              <span
                className={`switch-track ${onlineOnly ? "switch-track-on" : ""}`}
              >
                <span />
              </span>
            </button>
          </div>
        </div>
        <div className="mt-5 pt-4 border-t border-white/[0.06] flex flex-col xl:flex-row xl:items-center justify-between gap-4">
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
          <div className="flex items-center gap-2 flex-wrap">
            <label
              htmlFor="sort-by"
              className="text-[11px] text-slate-500 mr-1"
            >
              Sort by
            </label>
            <div className="relative">
              <Star className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-shelf-amber pointer-events-none" />
              <select
                id="sort-by"
                className="sort-select"
                value={sortBy}
                onChange={(e) => handleSortChange(e.target.value)}
              >
                <option value="user_rating">My rating</option>
                <option value="added_at">Date added</option>
                <option value="imdb_rating">IMDb rating</option>
                <option value="tmdb_rating">TMDB rating</option>
                <option value="release_year">Release year</option>
                <option value="runtime">Runtime</option>
                <option value="title">Title</option>
              </select>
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
      </section>
      <div className="flex items-center justify-between gap-3 text-xs text-slate-500">
        <span>
          {isLoading ? (
            "Loading your collection..."
          ) : isFetching ? (
            "Updating results..."
          ) : (
            <>
              <strong className="text-slate-300 font-medium">
                {items.length}
              </strong>{" "}
              films on this page <span className="mx-1 text-slate-700">/</span>{" "}
              {totalCount} matching titles
            </>
          )}
        </span>
        <label className="flex items-center gap-2 shrink-0" htmlFor="page-size">
          Per page
          <select
            id="page-size"
            value={pageSize}
            onChange={(e) => setPageSize(Number(e.target.value))}
            className="bg-transparent text-slate-300 border border-white/10 rounded-lg px-2 py-1.5"
          >
            <option value={24}>24</option>
            <option value={48}>48</option>
            <option value={96}>96</option>
          </select>
        </label>
      </div>

      {/* Loading Skeleton */}
      {isLoading && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 gap-4 sm:gap-5">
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
              No films match these filters{" "}
            </p>
            <button
              onClick={handleResetFilters}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 transition"
            >
              {" "}
              Reset filters and show all films{" "}
            </button>
          </div>
        )}

      {/* Movie Cards Grid */}
      {!isLoading && items.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 gap-4 sm:gap-5">
          {items.map((item) => {
            const movie = item.work;
            const bestRes = getBestResolution(item);
            const isOnline = isItemOnline(item);
            const pr = item.personal_record;
            const userRating = pr?.user_rating;
            const isWatched =
              pr?.watch_status === "COMPLETED" ||
              pr?.watch_status === "WATCHING" ||
              (pr?.watch_count || 0) > 0 ||
              userRating != null;
            const inWatchlist = Boolean(pr?.in_watchlist);

            return (
              <Link
                to={`/works/${movie.id}`}
                key={item.id}
                className="movie-card group"
              >
                {/* Poster Container */}
                <div className="relative aspect-[2/3] bg-slate-900 overflow-hidden">
                  <img
                    src={getTmdbImageUrl(movie.poster_path, "w500")}
                    alt={movie.title}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />

                  {/* Top-Right Badges (Resolution & Watchlist) */}
                  <div className="absolute top-2 right-2 flex flex-col items-end gap-1.5 z-10">
                    <span className="px-2 py-0.5 rounded-md bg-black/80 backdrop-blur-md text-shelf-amber font-mono text-[11px] font-bold border border-white/10 shadow-sm">
                      {bestRes}
                    </span>
                    {inWatchlist && (
                      <span
                        className="px-2 py-0.5 rounded-md bg-purple-950/85 backdrop-blur-md text-purple-300 border border-purple-500/40 text-[10px] font-medium flex items-center gap-1 shadow-sm"
                        title="In your watchlist"
                      >
                        <Bookmark className="w-2.5 h-2.5 fill-purple-400" />
                        <span> Watchlist </span>
                      </span>
                    )}
                  </div>

                  {/* Top-Left Badges (Drive status & Watched) */}
                  <div className="absolute top-2 left-2 flex flex-col items-start gap-1.5 z-10">
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-medium backdrop-blur-md flex items-center gap-1 border shadow-sm ${
                        isOnline
                          ? "bg-emerald-950/85 text-emerald-300 border-emerald-500/30"
                          : "bg-slate-950/85 text-slate-400 border-white/10"
                      }`}
                    >
                      <HardDrive className="w-3 h-3" />
                      <span>
                        {isOnline
                          ? "Available"
                          : item.media_files?.length
                            ? "Offline"
                            : "No local file"}
                      </span>
                    </span>

                    {isWatched && (
                      <span
                        className="px-2 py-0.5 rounded-md bg-emerald-950/85 backdrop-blur-md text-emerald-300 border border-emerald-500/40 text-[10px] font-medium flex items-center gap-1 shadow-sm"
                        title="Watched"
                      >
                        <Check className="w-2.5 h-2.5" />
                        <span> Watched </span>
                      </span>
                    )}
                  </div>

                  {/* Gradient Overlay for bottom text legibility */}
                  <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/95 via-black/50 to-transparent pointer-events-none" />

                  {/* Bottom details on poster */}
                  <div className="absolute bottom-2.5 inset-x-2.5 flex items-center justify-between text-xs text-white z-10">
                    <div className="flex items-center gap-1.5 font-mono text-[11px] text-slate-300">
                      <span>{movie.release_year || "—"}</span>
                      {movie.runtime_minutes ? (
                        <>
                          <span className="text-slate-500">•</span>
                          <span className="flex items-center gap-0.5 text-slate-300">
                            <Clock className="w-2.5 h-2.5 text-slate-400" />
                            {movie.runtime_minutes} min{" "}
                          </span>
                        </>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-1.5">
                      {userRating != null ? (
                        <span
                          className="flex items-center gap-1 bg-amber-500/25 border border-amber-400/50 px-1.5 py-0.5 rounded font-mono text-amber-300 text-xs font-bold"
                          title={`My rating: ${userRating} / 10`}
                        >
                          <span className="text-[8px] tracking-wider">YOU</span>
                          <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                          <span>{userRating}</span>
                        </span>
                      ) : movie.imdb_rating ? (
                        <span
                          className="flex items-center gap-1 bg-black/70 border border-white/10 px-1.5 py-0.5 rounded font-mono text-amber-400 text-xs"
                          title="IMDb rating"
                        >
                          <span className="text-[8px]">IMDb</span>
                          <Star className="w-3 h-3 fill-amber-400" />
                          <span>{movie.imdb_rating}</span>
                        </span>
                      ) : movie.tmdb_rating ? (
                        <span
                          className="flex items-center gap-1 bg-black/70 border border-white/10 px-1.5 py-0.5 rounded font-mono text-emerald-400 text-xs"
                          title="TMDB rating"
                        >
                          <span className="text-[8px]">TMDB</span>
                          <Star className="w-3 h-3 fill-emerald-400" />
                          <span>{movie.tmdb_rating.toFixed(1)}</span>
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>

                {/* Card Meta Content */}
                <div className="p-3.5 flex-1 flex flex-col justify-between space-y-2">
                  <div>
                    <h3 className="font-bold text-sm text-white group-hover:text-shelf-amber transition line-clamp-1">
                      {movie.title}
                    </h3>
                    {movie.original_title &&
                      movie.original_title !== movie.title && (
                        <p
                          className="text-xs text-slate-400 font-mono line-clamp-1 mt-0.5"
                          dir="ltr"
                        >
                          {movie.original_title}
                        </p>
                      )}
                  </div>

                  {/* Genres */}
                  <div className="flex flex-wrap gap-1 pt-1">
                    {(movie.genres || []).slice(0, 2).map((g) => (
                      <span
                        key={g.id}
                        className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800/80 text-slate-400"
                      >
                        {g.name}
                      </span>
                    ))}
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
            Page <span className="text-white font-bold">{page}</span> of{" "}
            <span className="text-white font-bold">{totalPages}</span> (showing{" "}
            {(page - 1) * pageSize + 1} to{" "}
            {Math.min(page * pageSize, totalCount)} of {totalCount} titles){" "}
          </div>

          <div className="flex items-center gap-1.5" dir="ltr">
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
