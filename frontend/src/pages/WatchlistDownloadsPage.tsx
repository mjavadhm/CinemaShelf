import { DownloadSettingsPanel } from "../components/ReleasePicker";
import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  Download,
  Pause,
  Play,
  Trash2,
  FolderOpen,
  RefreshCw,
  Loader2,
} from "lucide-react";
import {
  useWatchlistWorks,
  usePersonalActions,
} from "../hooks/usePersonalActions";
import { useDownloadQueue } from "../hooks/useDownloadQueue";
import { usePlaybackLaunch } from "../hooks/usePlaybackLaunch";
import { FilmPoster } from "../components/FilmPoster";
import { LetterboxdImportModal } from "../components/LetterboxdImportModal";

export const WatchlistDownloadsPage: React.FC = () => {
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);

  const {
    data: watchlistWorks,
    isLoading: isLoadingWatchlist,
    isError: isWatchlistError,
    error: watchlistError,
    refetch: refetchWatchlist,
  } = useWatchlistWorks();
  const { toggleWatchlist } = usePersonalActions();
  const { openDirectoryPath } = usePlaybackLaunch();

  const {
    tasks, retryTask, controlError,
    speedMbps,
    activeCount,
    queuedCount,
    pauseTask,
    resumeTask,
    cancelTask,
    isPausing,
    isResuming,
    isCancelling,
    isLoading: isLoadingDownloads,
  } = useDownloadQueue();

  const downloadsSection = useRef<HTMLElement>(null);
  const { hash } = useLocation();
  useEffect(() => {
    if (hash === "#downloads" && !isLoadingWatchlist)
      downloadsSection.current?.scrollIntoView();
  }, [hash, isLoadingWatchlist]);

  const handleOpenTaskFolder = async (destDir: string) => {
    try {
      await openDirectoryPath(destDir);
    } catch {
      if (navigator.clipboard) {
        navigator.clipboard.writeText(destDir);
      }
    }
  };

  return (
    <div className="space-y-8">
      {/* Top Section: Compact Watchlist Grid */}
      <section className="space-y-4">
        <div className="catalogue-heading">
          <h1 className="page-title">Watchlist</h1>
          {watchlistWorks && (
            <span className="title-count">{watchlistWorks.length} titles</span>
          )}
          <a className="folder-action" href="#downloads">
            <Download size={15} />
            Downloads
          </a>
          <button
            onClick={() => setIsImportModalOpen(true)}
            className="folder-action !ml-0"
          >
            <RefreshCw size={16} /> Import from Letterboxd
          </button>
        </div>

        {/* Watchlist Loading State */}
        {isLoadingWatchlist && (
          <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-400">
            <Loader2 className="w-6 h-6 animate-spin text-shelf-amber" />
            <span className="text-xs"> Loading watchlist... </span>
          </div>
        )}

        {/* Watchlist Error State */}
        {isWatchlistError && (
          <div className="p-6 bg-red-950/20 border border-red-500/30 rounded-xl text-center space-y-3">
            <p className="text-red-400 font-bold text-xs">
              {" "}
              Unable to load watchlist{" "}
            </p>
            <p className="text-slate-400 text-[11px] font-mono">
              {(watchlistError as any)?.message ||
                "Unable to connect to the server."}
            </p>
            <button
              onClick={() => refetchWatchlist()}
              className="px-3 py-1.5 rounded-lg bg-shelf-card hover:bg-slate-800 text-slate-200 border border-shelf-border text-xs"
            >
              {" "}
              Try again{" "}
            </button>
          </div>
        )}

        {/* Empty Watchlist */}
        {!isLoadingWatchlist &&
          !isWatchlistError &&
          (!watchlistWorks || watchlistWorks.length === 0) && (
            <div className="p-8 text-center bg-shelf-card border border-shelf-border rounded-xl space-y-2">
              <p className="text-slate-300 text-xs font-bold">
                {" "}
                Your watchlist is empty{" "}
              </p>
              <p className="text-slate-500 text-[11px]">
                {" "}
                Search for a film or import your Letterboxd watchlist to get
                started.{" "}
              </p>
            </div>
          )}

        {/* Watchlist Grid */}
        {!isLoadingWatchlist && watchlistWorks && watchlistWorks.length > 0 && (
          <div className="poster-wall">
            {watchlistWorks.map((item) => {
              const workId = item.work_id;
              const displayTitle = item.title;
              const releaseYear = item.release_year;
              const posterPath = item.poster_path;

              return (
                <article key={workId} className="min-w-0">
                  <Link to={`/works/${workId}`} className="block">
                    <FilmPoster
                      id={workId}
                      title={displayTitle}
                      path={posterPath}
                      year={releaseYear}
                    />
                    <h2 className="watch-title pt-2">{displayTitle}</h2>
                  </Link>
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>{releaseYear}</span>
                    <button
                      onClick={() => toggleWatchlist(workId, false)}
                      className="p-2 hover:text-red-300"
                      aria-label={`Remove ${displayTitle} from watchlist`}
                      title="Remove from watchlist"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Bottom Section: Clean 4-Column Aria2 Download Queue */}
      <section ref={downloadsSection} id="downloads" className="space-y-4">
        <div className="catalogue-heading justify-between">
          <div className="flex items-center gap-2.5">
            <Download className="w-5 h-5 text-shelf-amber" />
            <div>
              <h2 className="page-title"> Download queue </h2>
            </div>
          </div>

          <div className="flex items-center gap-3 font-mono text-xs" dir="ltr">
            <span className="px-3 py-1.5 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              DL: {speedMbps} MB/s
            </span>
            <span className="px-3 py-1.5 rounded-lg bg-shelf-bg border border-shelf-border text-slate-300">
              Active: {activeCount} / Queued: {queuedCount}
            </span>
          </div>
        </div>

        <DownloadSettingsPanel />
        {controlError && <p role="alert" className="text-sm text-red-400">Action failed. Check the current task state and Aria2 connection.</p>}

        {/* Downloads Loading */}
        {isLoadingDownloads && (
          <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-400">
            <Loader2 className="w-6 h-6 animate-spin text-shelf-amber" />
            <span className="text-xs"> Loading downloads... </span>
          </div>
        )}

        {/* Empty Downloads */}
        {!isLoadingDownloads && tasks.length === 0 && (
          <div className="p-8 text-center bg-shelf-card border border-shelf-border rounded-xl space-y-2">
            <p className="text-slate-300 text-xs font-bold">
              {" "}
              No downloads in the queue{" "}
            </p>
            <p className="text-slate-500 text-[11px]">
              {" "}
              Open a film in your library, then choose Manual, Auto or Smart.{" "}
            </p>
          </div>
        )}

        {/* Live Tasks List */}
        {!isLoadingDownloads && tasks.length > 0 && (
          <div className="space-y-3">
            {tasks.map((task) => {
              const downloadedGb = (
                (task.downloaded_bytes ?? 0) /
                (1024 * 1024 * 1024)
              ).toFixed(2);
              const totalGb = task.total_bytes
                ? (task.total_bytes / (1024 * 1024 * 1024)).toFixed(2)
                : "—";
              const speedMb = (
                (task.download_speed_bps ?? 0) /
                (1024 * 1024)
              ).toFixed(2);
              const progressPct = (task.progress_percent ?? 0).toFixed(1);

              return (
                <div
                  key={task.id}
                  className="bg-shelf-card border border-shelf-border rounded-xl p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center shadow-md"
                >
                  {/* Col 1: Movie Title & Path (4 cols) */}
                  <div className="lg:col-span-4 space-y-1">
                    <div className="flex items-center gap-2">
                      <span
                        className="font-bold text-sm text-white font-mono truncate"
                        dir="ltr"
                        title={task.file_name || task.title}
                      >
                        {task.title || task.file_name}
                      </span>
                    </div>
                    <div
                      className="flex items-center gap-2 font-mono text-[11px] text-slate-400 truncate"
                      dir="ltr"
                    >
                      <span className="text-shelf-amber font-semibold">
                        {task.status}
                      </span>
                      <span>•</span>
                      <span
                        className="truncate max-w-[240px]"
                        title={task.destination_dir}
                      >
                        {task.destination_dir}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400">
                      {task.schedule} · {task.selection_mode}
                      {task.selection_method && task.selection_method !== task.selection_mode && " → Auto fallback"}
                      {task.quality_label && " · " + task.quality_label}
                      {task.import_status && " · Library " + task.import_status}
                    </p>
                    {task.selection_reason && <p dir="auto" className="text-xs break-words">{task.selection_reason}</p>}
                    {task.next_retry_at && <p className="text-xs">Retry at {new Date(task.next_retry_at + (task.next_retry_at.endsWith("Z") ? "" : "Z")).toLocaleTimeString()}</p>}
                    {task.import_status === "FAILED" && <button className="text-xs text-shelf-amber" onClick={() => retryTask(task.id, true)}>Retry import</button>}
                    {["ERROR","RETRY_WAIT","NEEDS_ACTION"].includes(task.status) && !task.aria2_gid &&
                      <button className="text-xs text-shelf-amber" onClick={() => retryTask(task.id, false)}>Retry transfer</button>}
                    {task.error_message && (
                      <div
                        className="text-[11px] text-red-400 font-mono bg-red-500/10 border border-red-500/20 px-2 py-0.5 rounded truncate"
                        title={task.error_message}
                      >
                        {" "}
                        Error: {task.error_message}
                      </div>
                    )}
                  </div>

                  {/* Col 2: Progress Bar & Size (5 cols) */}
                  <div className="lg:col-span-5 space-y-1.5" dir="ltr">
                    <div className="flex justify-between text-xs font-mono">
                      <span className="text-slate-200 font-semibold">
                        {progressPct}%
                      </span>
                      <span className="text-slate-400">
                        {downloadedGb} GB / {totalGb} GB
                      </span>
                    </div>
                    <div className="w-full h-2 bg-shelf-bg rounded-full overflow-hidden border border-shelf-border">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          task.status === "COMPLETED"
                            ? "bg-emerald-500"
                            : task.status === "PAUSED"
                              ? "bg-amber-500"
                              : task.status === "ERROR"
                                ? "bg-red-500"
                                : "bg-shelf-amber"
                        }`}
                        style={{
                          width: `${Math.min(100, Math.max(0, task.progress_percent ?? 0))}%`,
                        }}
                      />
                    </div>
                  </div>

                  {/* Col 3: Speed & Status (2 cols) */}
                  <div
                    className="lg:col-span-2 text-left font-mono text-xs"
                    dir="ltr"
                  >
                    {task.status === "ACTIVE" ? (
                      <div className="text-emerald-400 font-bold">
                        {speedMb} MB/s
                      </div>
                    ) : (
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                          task.status === "COMPLETED"
                            ? "bg-emerald-500/15 text-emerald-400"
                            : task.status === "PAUSED"
                              ? "bg-amber-500/15 text-amber-400"
                              : task.status === "ERROR"
                                ? "bg-red-500/15 text-red-400"
                                : "bg-slate-800 text-slate-400"
                        }`}
                      >
                        {task.status}
                      </span>
                    )}
                  </div>

                  {/* Col 4: Action Buttons (1 col) */}
                  <div className="lg:col-span-1 flex items-center justify-end gap-1.5">
                    {["ACTIVE","QUEUED","RETRY_WAIT"].includes(task.status) ? (
                      <button
                        onClick={() => pauseTask(task.id)}
                        disabled={isPausing}
                        title="Pause download"
                        className="p-2 rounded-lg bg-shelf-bg hover:bg-slate-800 text-amber-400 border border-shelf-border transition"
                      >
                        <Pause className="w-4 h-4" />
                      </button>
                    ) : task.status === "PAUSED" ? (
                      <button
                        onClick={() => resumeTask(task.id)}
                        disabled={isResuming}
                        title="Resume download"
                        className="p-2 rounded-lg bg-shelf-bg hover:bg-slate-800 text-emerald-400 border border-shelf-border transition"
                      >
                        <Play className="w-4 h-4" />
                      </button>
                    ) : null}

                    {task.destination_dir && (
                      <button
                        onClick={() =>
                          handleOpenTaskFolder(task.destination_dir)
                        }
                        title="Show file location"
                        className="p-2 rounded-lg bg-shelf-bg hover:bg-slate-800 text-shelf-amber border border-shelf-border transition"
                      >
                        <FolderOpen className="w-4 h-4" />
                      </button>
                    )}

                    {task.status !== "COMPLETED" && <button
                      onClick={() => cancelTask(task.id)}
                      disabled={isCancelling}
                      title="Remove from queue"
                      className="p-2 rounded-lg bg-shelf-bg hover:bg-red-950/50 text-red-400 border border-shelf-border transition"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Letterboxd Import Modal */}
      <LetterboxdImportModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
      />
    </div>
  );
};
