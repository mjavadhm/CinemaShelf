import { SeriesPanel } from "../components/SeriesPanel";
import { useArtworkUrl } from "../hooks/useArtworkUrl";
import React, { useLayoutEffect, useState } from "react";
import { useNavigationType, useParams, Link } from "react-router-dom";
import {
  ArrowLeft,
  Play,
  FolderOpen,
  Copy,
  Check,
  HardDrive,
  Star,
  Users,
  Bookmark,
  Download,
  Loader2,
  ExternalLink,
  Search,
  Globe,
  RefreshCw,
} from "lucide-react";
import { ReleasePicker } from "../components/ReleasePicker";
import { FilmBackdrop } from "../components/FilmBackdrop";
import { RematchModal } from "../components/RematchModal";
import { useWorkDetails } from "../hooks/useWorkDetails";
import { usePosterTheme } from "../hooks/usePosterTheme";
import { usePersonalActions } from "../hooks/usePersonalActions";
import { usePlaybackLaunch } from "../hooks/usePlaybackLaunch";
import {
  useSearchAndAddWork,
  useWorkReleases,
} from "../hooks/useSearchAndAddWork";
import { apiClient } from "../api/client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { rateMovieOnLetterboxd } from "../api/endpoints";

export const MovieDetailsPage: React.FC = () => {
  const artworkUrlFor = useArtworkUrl();
  const { id } = useParams<{ id: string }>();
  const navigationType = useNavigationType();
  useLayoutEffect(() => {
    if (navigationType === "PUSH") window.scrollTo(0, 0);
  }, [id, navigationType]);
  const {
    work,
    personalRecord,
    libraryItem,
    mediaFiles,
    isLoading,
    isError,
    error,
    refetchAll,
  } = useWorkDetails(id);

  const queryClient = useQueryClient();
  const refresh = useMutation({
    mutationFn: (workId: number) => apiClient.post(`/metadata/works/${workId}/refresh`),
    onSuccess: () => queryClient.invalidateQueries(),
  });

  usePosterTheme(work?.poster_path ?? work?.backdrop_path);

  const { rateWork, toggleWatchlist, isRating, isTogglingWatchlist } =
    usePersonalActions(work?.id);
  const {
    openMediaFile,
    openFileLocation,
    isOpening,
    isOpeningLocation,
  } = usePlaybackLaunch();
  const {
    discoverReleases,
    isDiscoveringReleases,
    triggerDownload,
    isTriggeringDownload,
  } = useSearchAndAddWork();
  const { data: discoveredReleases } = useWorkReleases(work?.id);

  const [downloadMessage, setDownloadMessage] = useState("");
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [playbackFeedback, setPlaybackFeedback] = useState<string | null>(null);
  const [downloadSuccessId, setDownloadSuccessId] = useState<number | null>(
    null,
  );
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [isSubmittingToLetterboxd, setIsSubmittingToLetterboxd] =
    useState(false);
  const [letterboxdFeedback, setLetterboxdFeedback] = useState<string | null>(
    null,
  );
  const [isRematchOpen, setIsRematchOpen] = useState(false);

  const handleRateOnLetterboxd = async () => {
    if (!work) return;
    const ratingToSubmit = personalRecord?.user_rating ?? (hoverRating || 10);
    try {
      setIsSubmittingToLetterboxd(true);
      setLetterboxdFeedback(null);
      const res = await rateMovieOnLetterboxd(
        work.id,
        Math.round(ratingToSubmit),
      );
      setLetterboxdFeedback(res.message || "Rating saved to Letterboxd.");
      refetchAll();
      setTimeout(() => setLetterboxdFeedback(null), 4000);
    } catch (err: any) {
      const msg =
        err.response?.data?.error?.message ||
        err.message ||
        "Unable to save the rating to Letterboxd.";
      setLetterboxdFeedback(msg);
      setTimeout(() => setLetterboxdFeedback(null), 6000);
    } finally {
      setIsSubmittingToLetterboxd(false);
    }
  };

  const copyPath = (fileId: number, path: string) => {
    navigator.clipboard.writeText(path);
    setCopiedId(fileId);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const playableFile = mediaFiles.find((file) => file.is_online);
  const handlePlayDirect = async () => {
    if (!playableFile) return;
    try {
      const res = await openMediaFile(playableFile.id);
      setPlaybackFeedback(res.message);
      setTimeout(() => setPlaybackFeedback(null), 3000);
    } catch (err: any) {
      setPlaybackFeedback("Unable to launch the media player.");
      setTimeout(() => setPlaybackFeedback(null), 3000);
    }
  };

  const handleOpenFileLocation = async (fileId: number) => {
    try {
      await openFileLocation(fileId);
    } catch (err) {
      console.error("Failed to open location:", err);
    }
  };

  const handleRate = async (star: number) => {
    if (!work) return;
    const newRating = personalRecord?.user_rating === star ? null : star;
    await rateWork(work.id, newRating);
  };

  const handleToggleWatchlist = async () => {
    if (!work) return;
    await toggleWatchlist(work.id, !personalRecord?.in_watchlist);
  };

  const handleDiscoverZarfilm = async () => {
    if (!work) return;
    try {
      const found = await discoverReleases(work.id);
      setDownloadMessage(found.total_found ? "" : "No releases found.");
      refetchAll();
    } catch (err) {
      setDownloadMessage("Could not find releases. Check the browser and connection.");
    }
  };

  const handleDownloadRelease = async (
    releaseId: number,
    downloadUrl: string,
    now = true,
  ) => {
    if (!libraryItem || (mediaFiles.length && !window.confirm("Download another version?"))) return;
    try {
      const task = await triggerDownload({
        libraryItemId: libraryItem.id,
        releaseId,
        downloadUrl, now, additional: mediaFiles.length > 0,
      });
      setDownloadMessage("#" + task.id + " · " + task.status + " · " + task.schedule);
      setDownloadSuccessId(releaseId);
      setTimeout(() => setDownloadSuccessId(null), 3000);
    } catch (err) {
      setDownloadMessage("Could not queue this version. Check for an existing download or refresh releases.");
    }
  };

  if (isLoading) {
    return (
      <div className="py-24 flex flex-col items-center justify-center gap-3 text-slate-400">
        <Loader2 className="w-8 h-8 animate-spin text-shelf-amber" />
        <span className="text-sm"> Loading film details... </span>
      </div>
    );
  }

  if (isError || !work) {
    return (
      <div className="p-8 text-center bg-shelf-card border border-shelf-border rounded-2xl max-w-md mx-auto space-y-4">
        <p className="text-red-400 font-bold text-sm"> Film not found </p>
        <p className="text-xs text-slate-400">
          {(error as any)?.message ||
            "This film could not be found in your library."}
        </p>
        <Link
          to="/library"
          className="inline-block px-4 py-2 rounded-lg bg-slate-800 text-xs text-slate-200 hover:text-white"
        >
          {" "}
          Back to library{" "}
        </Link>
      </div>
    );
  }

  // Find director from credits
  const directorCredit = (work.credits || []).find(
    (c) =>
      c.credit_type === "CREW" &&
      (c.job === "Director" || c.department === "Directing"),
  );
  const directorName = directorCredit?.person.name || "Unknown";

  // Best resolution available
  const bestResolution = mediaFiles.some(
    (f) => f.resolution?.includes("2160") || f.resolution?.includes("4K"),
  )
    ? "4K UHD"
    : mediaFiles.some((f) => f.resolution?.includes("1080"))
      ? "1080p"
      : mediaFiles.length > 0
        ? "720p"
        : "No local copy";

  const inWatchlist = personalRecord?.in_watchlist ?? false;
  const currentRating = personalRecord?.user_rating;

  return (
    <div className="movie-page max-w-6xl mx-auto">
      {work.backdrop_path ? (
        <FilmBackdrop key={work.backdrop_path} still src={artworkUrlFor(work.backdrop_path, "w1280")} />
      ) : work.poster_path ? (
        <FilmBackdrop key={work.poster_path} src={artworkUrlFor(work.poster_path)} />
      ) : null}
      {/* Top Back Navigation Button */}
      <div className="flex items-center justify-between">
        <Link
          to="/library"
          className="inline-flex items-center gap-2 text-xs font-medium text-slate-300 hover:text-shelf-amber bg-shelf-card border border-shelf-border px-3.5 py-2 rounded-lg transition"
        >
          <ArrowLeft className="w-4 h-4" />
          <span> Back to library </span>
        </Link>

        {playbackFeedback && (
          <span className="text-xs bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 px-3 py-1.5 rounded-lg animate-in fade-in">
            {playbackFeedback}
          </span>
        )}
      </div>

      {/* Hero Section */}
      <div className="detail-lead flex flex-col md:flex-row gap-7">
        <img
          src={artworkUrlFor(work.poster_path, "w500")}
          alt={work.title}
          className="w-48 md:w-56 rounded-xl object-contain shadow-2xl shrink-0 mx-auto md:mx-0 border border-white/10 bg-slate-900"
        />

        <div className="flex-1 flex flex-col justify-between space-y-5">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded bg-shelf-amber/15 text-shelf-amber border border-shelf-amber/30 text-xs font-mono font-bold">
                {bestResolution}
              </span>
              {(work.genres || []).map((g) => (
                <span
                  key={g.id}
                  className="px-2.5 py-0.5 rounded bg-slate-800 text-slate-300 text-xs"
                >
                  {g.name}
                </span>
              ))}
            </div>

            <div>
              <h1 className="detail-title">{work.title}</h1>
              {work.original_title && work.original_title.toLocaleLowerCase() !== work.title.toLocaleLowerCase() &&
                <p className="text-slate-400 mt-1" dir="auto">{work.original_title}</p>}
              <p className="text-sm text-slate-400 mt-1">
                {" "}
                Directed by{" "}
                <strong className="text-slate-200">{directorName}</strong> ·
                Released {work.release_year || "—"}{" "}
                {work.runtime_minutes ? `• ${work.runtime_minutes}min` : ""}
              </p>
            </div>

            {/* Ratings Bar */}
            <div className="grid grid-cols-3 gap-3 max-w-md pt-1">
              {/* Personal Rating */}
              <div className="bg-shelf-bg border border-shelf-border rounded-xl p-3 text-center">
                <div className="text-[11px] text-slate-400"> My rating </div>
                <div className="text-lg font-bold text-shelf-amber font-mono mt-0.5">
                  {currentRating ? `${currentRating}/10` : "—"}
                </div>
              </div>

              {/* TMDB */}
              <div className="bg-shelf-bg border border-shelf-border rounded-xl p-3 text-center">
                <div className="text-[11px] text-slate-400">TMDB</div>
                <div className="text-lg font-bold text-shelf-amber font-mono mt-0.5">
                  ★ {work.tmdb_rating ? work.tmdb_rating.toFixed(1) : "—"}
                </div>
              </div>

              {/* IMDb */}
              <div className="bg-shelf-bg border border-shelf-border rounded-xl p-3 text-center">
                <div className="text-[11px] text-slate-400">IMDb</div>
                <div className="text-lg font-bold text-shelf-amber font-mono mt-0.5">
                  ★ {work.imdb_rating ? work.imdb_rating.toFixed(1) : "—"}
                </div>
              </div>
            </div>

            {/* Interactive User Rating Row */}
            <div className="bg-shelf-bg/60 border border-shelf-border/80 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 max-w-lg">
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-300 font-medium">
                  {" "}
                  Your rating:{" "}
                </span>
                <div className="flex items-center gap-1" dir="ltr">
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((star) => {
                    const active =
                      (hoverRating !== null && star <= hoverRating) ||
                      (hoverRating === null &&
                        currentRating != null &&
                        star <= Math.round(currentRating));
                    return (
                      <button
                        key={star}
                        onClick={() => handleRate(star)}
                        onMouseEnter={() => setHoverRating(star)}
                        onMouseLeave={() => setHoverRating(null)}
                        disabled={isRating}
                        className="p-0.5 text-slate-600 hover:scale-125 transition-transform"
                        title={`${star}/ 10`}
                      >
                        <Star
                          className={`w-3.5 h-3.5 ${
                            active
                              ? "text-shelf-amber fill-shelf-amber"
                              : "text-slate-600"
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Letterboxd Rate Trigger Button */}
              {work.work_type === "MOVIE" && <button
                type="button"
                onClick={handleRateOnLetterboxd}
                disabled={isSubmittingToLetterboxd || !currentRating}
                title={
                  currentRating
                    ? `Save rating${Math.round(currentRating)}/ 10 to Letterboxd using the browser`
                    : "Choose a rating before saving to Letterboxd"
                }
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-shelf-amber text-[11px] font-medium flex items-center gap-1.5 transition disabled:opacity-40"
              >
                {isSubmittingToLetterboxd ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Globe className="w-3 h-3" />
                )}
                <span> Save to Letterboxd </span>
              </button>}
            </div>

            {letterboxdFeedback && (
              <div className="text-xs px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 inline-block">
                {letterboxdFeedback}
              </div>
            )}

            {work.overview && (
              <p className="text-sm text-slate-300 leading-relaxed pt-2 line-clamp-4">
                {work.overview}
              </p>
            )}
          </div>

          {/* Primary Action Buttons */}
          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-shelf-border">
            {work.work_type === "MOVIE" && playableFile ? (
              <button
                onClick={handlePlayDirect}
                disabled={isOpening}
                className="px-5 py-2.5 rounded-xl bg-shelf-amber hover:bg-shelf-amberHover text-black font-bold text-sm flex items-center gap-2 shadow-lg shadow-shelf-amber/20 transition"
              >
                {isOpening ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Play className="w-4 h-4 fill-current" />
                )}
                <span>Play film{playableFile.resolution ? ` (${playableFile.resolution})` : ""}</span>
              </button>
            ) : null}

            {/* Toggle Watchlist Button */}
            <button
              onClick={handleToggleWatchlist}
              disabled={isTogglingWatchlist}
              className={`px-4 py-2.5 rounded-xl border text-xs font-medium flex items-center gap-2 transition ${
                inWatchlist
                  ? "bg-shelf-amber/20 text-shelf-amber border-shelf-amber/40"
                  : "bg-shelf-bg hover:bg-slate-800 text-slate-200 border-shelf-border"
              }`}
            >
              <Bookmark className="w-4 h-4" />
              <span>
                {inWatchlist ? "In your watchlist" : "Add to watchlist"}
              </span>
            </button>

            {work.work_type === "MOVIE" && (libraryItem || inWatchlist || currentRating != null) && (
              <Link to={`/works/${work.id}/similar`} className="similar-detail-link">
                Similar films
              </Link>
            )}

            <button
              type="button"
              disabled={!work.tmdb_id || refresh.isPending}
              onClick={() => refresh.mutate(work.id)}
              className="px-4 py-2.5 rounded-xl border border-shelf-border text-xs flex items-center gap-2 disabled:opacity-50"
            >
              <RefreshCw size={16} className={refresh.isPending ? "animate-spin" : ""} />
              {refresh.isPending ? "Refreshing…" : "Refresh metadata"}
            </button>
            {refresh.variables === work.id && refresh.isError && <span role="alert">Refresh failed. Try again online.</span>}
            {refresh.variables === work.id && refresh.isSuccess && <span role="status">Metadata refreshed.</span>}
            {work.work_type === "MOVIE" ? <>
            <button
              onClick={handleDiscoverZarfilm}
              disabled={isDiscoveringReleases}
              className="px-4 py-2.5 rounded-xl bg-shelf-bg hover:bg-slate-800 text-shelf-amber border border-shelf-border text-xs font-medium flex items-center gap-2 transition"
            >
              {isDiscoveringReleases ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Search className="w-4 h-4" />
              )}
              <span> Find releases on Zarfilm </span>
            </button>

            {/* Rematch Button */}
            {libraryItem && (
              <button
                onClick={() => setIsRematchOpen(true)}
                className="px-4 py-2.5 rounded-xl bg-shelf-bg hover:bg-slate-800 text-shelf-amber hover:text-white border border-shelf-border text-xs font-medium flex items-center gap-2 transition"
                title="Choose the correct title from TMDB if this media was matched incorrectly"
              >
                <RefreshCw className="w-4 h-4" />
                <span> Correct movie match </span>
              </button>
            )}
            </> : <Link to="/matching">Review series match</Link>}
          </div>
        </div>
      </div>

      {work.work_type === "SHOW" && <SeriesPanel key={work.id} workId={work.id} onlineMetadata={!!work.tmdb_id} />}
      {libraryItem && work.work_type === "MOVIE" && (
        <ReleasePicker key={work.id} workId={work.id} releases={discoveredReleases ?? []}
          itemId={libraryItem.id} hasFiles={mediaFiles.length > 0} />
      )}
      {downloadMessage && <p role="status" className="text-sm text-shelf-amber">{downloadMessage}</p>}

      {/* Discovered Zarfilm Releases (if any) */}
      {discoveredReleases && discoveredReleases.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <Download className="w-5 h-5 text-shelf-amber" />
              <span>
                {" "}
                Available releases from Zarfilm ( {
                  discoveredReleases.length
                }{" "}
                versions){" "}
              </span>
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {discoveredReleases.map((rel) => (
              <div
                key={rel.id}
                id={"release-" + rel.id}
                tabIndex={-1}
                className="focus:ring-2 focus:ring-shelf-amber p-4 rounded-xl bg-shelf-card border border-shelf-border flex flex-col justify-between space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-shelf-amber/15 text-shelf-amber border border-shelf-amber/30 text-xs font-mono font-bold">
                        {rel.resolution || rel.quality_label || "Release"}
                      </span>
                      {rel.encoder && (
                        <span className="text-xs text-slate-300 font-mono">
                          {rel.encoder}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-400 font-mono">
                      {" "}
                      Size:{" "}
                      {rel.size_text ||
                        `${rel.size_bytes ? (rel.size_bytes / (1024 * 1024 * 1024)).toFixed(2) : "—"} GB`}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 text-[10px]">
                    {rel.has_persian_sub && (
                      <span className="px-2 py-0.5 rounded bg-blue-500/15 text-blue-400 border border-blue-500/30">
                        {" "}
                        Persian subtitles{" "}
                      </span>
                    )}
                    {rel.is_dubbed && (
                      <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-400 border border-amber-500/30">
                        {" "}
                        Dubbed{" "}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-shelf-border/60">
                  <button className="text-xs text-shelf-amber disabled:opacity-50"
                    disabled={!libraryItem || isTriggeringDownload || downloadSuccessId === rel.id}
                    onClick={() => handleDownloadRelease(rel.id, rel.download_url, false)}>
                    Tonight
                  </button>
                  <button
                    onClick={() =>
                      handleDownloadRelease(rel.id, rel.download_url)
                    }
                    title={libraryItem ? undefined : "Add this film to a library to queue a download."}
                    disabled={
                      !libraryItem || isTriggeringDownload || downloadSuccessId === rel.id
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${
                      downloadSuccessId === rel.id
                        ? "bg-emerald-500 text-black"
                        : "bg-shelf-amber hover:bg-shelf-amberHover text-black"
                    }`}
                  >
                    {downloadSuccessId === rel.id ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span> Submitted </span>
                      </>
                    ) : (
                      <>
                        <Download className="w-3.5 h-3.5" />
                        <span> Download now </span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Multi-File & Archive Versions Section */}
      {work.work_type === "MOVIE" && <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <HardDrive className="w-5 h-5 text-shelf-amber" />
            <span>
              {" "}
              Media files & versions ( {mediaFiles.length} versions){" "}
            </span>
          </h2>
          {libraryItem && (
            <button
              onClick={() => setIsRematchOpen(true)}
              className="px-3 py-1.5 rounded-lg bg-shelf-card hover:bg-slate-800 text-shelf-amber border border-shelf-border text-xs flex items-center gap-1.5 transition"
              title="Relink these media files to a different title from TMDB"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span> Correct match </span>
            </button>
          )}
        </div>

        {mediaFiles.length === 0 ? (
          <div className="p-8 text-center bg-shelf-card border border-shelf-border rounded-xl text-slate-400 text-xs space-y-2">
            <p> No media files linked to this film yet. </p>
          </div>
        ) : (
          <div className="space-y-4">
            {mediaFiles.map((file) => (
              <div
                key={file.id}
                className={`rounded-xl border p-5 space-y-4 ${
                  file.is_online
                    ? "bg-shelf-card border-emerald-500/30"
                    : "bg-shelf-card/60 border-red-500/30 opacity-85"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`w-2.5 h-2.5 rounded-full ${
                        file.is_online ? "bg-emerald-400" : "bg-red-400"
                      }`}
                    />
                    <span className="font-bold text-sm text-white">
                      {file.is_online
                        ? "Available — ready to play"
                        : "Offline archive — reconnect the drive to play"}
                    </span>
                  </div>

                  <div
                    className="flex items-center gap-2 font-mono text-xs"
                    dir="ltr"
                  >
                    {file.resolution && (
                      <span className="px-2.5 py-1 rounded bg-shelf-bg border border-shelf-border text-shelf-amber font-bold">
                        {file.resolution}
                      </span>
                    )}
                    {file.video_codec && (
                      <span className="px-2.5 py-1 rounded bg-shelf-bg border border-shelf-border text-slate-300">
                        {file.video_codec}
                      </span>
                    )}
                    {file.file_size_bytes && (
                      <span className="px-2.5 py-1 rounded bg-shelf-bg border border-shelf-border text-slate-300">
                        {(file.file_size_bytes / (1024 * 1024 * 1024)).toFixed(
                          2,
                        )}{" "}
                        GB
                      </span>
                    )}
                  </div>
                </div>

                {/* Clean LTR Monospace Path Box */}
                <div
                  dir="ltr"
                  className="flex items-center justify-between gap-3 bg-shelf-bg border border-shelf-border rounded-lg px-3.5 py-2 font-mono text-xs text-slate-300"
                >
                  <span className="truncate">{file.file_path}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => handleOpenFileLocation(file.id)}
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center gap-1.5 text-[11px] transition"
                      title="Show in file manager"
                    >
                      <FolderOpen className="w-3.5 h-3.5 text-shelf-amber" />
                      <span>Open Folder</span>
                    </button>
                    <button
                      onClick={() => copyPath(file.id, file.file_path)}
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center gap-1.5 text-[11px] transition"
                    >
                      {copiedId === file.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Path</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>}

      {/* Cast & Crew Section (Clickable linking to /people/:id) */}
      {(work.credits || []).length > 0 && (
        <section className="space-y-4">
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Users className="w-5 h-5 text-shelf-amber" />
            <span> Cast & crew </span>
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4">
            {(work.credits || []).map((credit) => (
              <Link
                to={`/people/${credit.person.id}`}
                key={credit.id}
                className="group bg-shelf-card border border-shelf-border rounded-xl overflow-hidden flex flex-col hover:border-shelf-amber/60 transition shadow-md"
              >
                <img
                  src={artworkUrlFor(credit.person.profile_path, "w300")}
                  alt={credit.person.name}
                  className="w-full h-44 object-cover bg-slate-900 group-hover:scale-105 transition-transform duration-300"
                />
                <div className="p-3 space-y-1">
                  <div className="font-bold text-xs text-white group-hover:text-shelf-amber transition">
                    {credit.person.name}
                  </div>
                  <div
                    className="text-[11px] text-slate-400 font-mono truncate"
                    dir="ltr"
                  >
                    {credit.person.name}
                  </div>
                  <div className="text-[11px] text-shelf-amber pt-1 truncate">
                    {credit.credit_type === "CREW"
                      ? credit.job || credit.department
                      : credit.character_name || "Actor"}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Rematch Modal */}
      <RematchModal
        isOpen={isRematchOpen}
        onClose={() => setIsRematchOpen(false)}
        workId={work.id}
        libraryItemId={libraryItem?.id}
        currentTitle={work.title}
        currentYear={work.release_year}
        mediaFilesCount={mediaFiles.length}
      />
    </div>
  );
};
