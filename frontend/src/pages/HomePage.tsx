import { useArtworkUrl } from "../hooks/useArtworkUrl";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  Bookmark,
  ChevronRight,
  Clock3,
  Film,
  HardDrive,
  Play,
  RotateCw,
} from "lucide-react";
import { useCatalogue } from "../hooks/useCatalogue";
import { usePlaybackLaunch } from "../hooks/usePlaybackLaunch";
import { type CatalogueFilm } from "../types/api";
import {
  recentCopies,
  tonightPicks,
} from "../catalogue/recommendations";
import { FilmPoster } from "../components/FilmPoster";
import { FavouriteCarousel } from "../components/FavouriteCarousel";

function TonightArtwork({ film }: { film: CatalogueFilm }) {
  const artworkUrlFor = useArtworkUrl();
  const [failed, setFailed] = useState<string[]>([]);
  const path = [film.backdrop_path, film.work.poster_path].find(
    (path): path is string => !!path && !failed.includes(path),
  );
  return (
    <Link
      to={`/works/${film.work.id}`}
      className="tonight-art"
      aria-label={`Open ${film.work.title}`}
    >
      {path ? (
        <img
          src={artworkUrlFor(
            path,
            path === film.backdrop_path ? "w780" : "w500",
          )}
          alt=""
          onError={() => setFailed((paths) => [...paths, path])}
        />
      ) : (
        <Film size={70} />
      )}
    </Link>
  );
}

const empty: CatalogueFilm[] = [];
export function HomePage() {
  const { data, isLoading, isError, refetch } = useCatalogue();
  const films = data ?? empty;
  const [shortOnly, setShort] = useState(false);
  const [watchlistOnly, setWatchlist] = useState(false);
  const [pickIndex, setPickIndex] = useState(0);
  const [playResult, setPlayResult] = useState<{
    id: number;
    message: string;
  }>();
  const { openMediaFile, isOpening } = usePlaybackLaunch();
  const picks = useMemo(
    () => tonightPicks(films, shortOnly, watchlistOnly),
    [films, shortOnly, watchlistOnly],
  );
  const pick = picks[pickIndex % (picks.length || 1)];
  const recent = useMemo(() => recentCopies(films), [films]);

  async function play() {
    if (!pick?.file) return;
    try {
      const result = await openMediaFile(pick.file.id);
      setPlayResult({
        id: pick.film.work.id,
        message: result.success
          ? "Opened in your player."
          : "The player could not open this file.",
      });
    } catch {
      setPlayResult({
        id: pick.film.work.id,
        message: "Could not open this copy. Check that the drive is connected.",
      });
      void refetch();
    }
  }

  if (isLoading)
    return (
      <p className="home-message" role="status">
        Finding your next film…
      </p>
    );
  if (isError)
    return (
      <div className="home-message" role="alert">
        Your collection could not be loaded.{" "}
        <button onClick={() => refetch()}>Try again</button>
      </div>
    );

  return (
    <div className="home-page">
      <div className="tonight-heading">
        <h1 className="page-title">Tonight</h1>
        <div
          className="tonight-options"
          role="group"
          aria-label="Tonight’s preferences"
        >
          <button
            aria-pressed={shortOnly}
            onClick={() => {
              setShort(!shortOnly);
              setPickIndex(0);
            }}
          >
            <Clock3 size={15} />
            Under 100 min
          </button>
          <button
            aria-pressed={watchlistOnly}
            onClick={() => {
              setWatchlist(!watchlistOnly);
              setPickIndex(0);
            }}
          >
            <Bookmark size={15} />
            My watchlist only
          </button>
        </div>
      </div>
      {pick ? (
        <section
          className="tonight-feature"
          aria-label="Tonight’s recommendation"
        >
          <div className="tonight-copy">
            <div className="tonight-facts">
              {[
                pick.film.work.release_year,
                pick.film.work.runtime_minutes &&
                  `${pick.film.work.runtime_minutes} min`,
                pick.film.work.genres[0]?.name,
              ]
                .filter(Boolean)
                .join(" / ")}
            </div>
            <h2>
              <Link to={`/works/${pick.film.work.id}`}>
                {pick.film.work.title}
              </Link>
            </h2>
            <p className="pick-reason">{pick.reason}</p>
            <p className="pick-availability">
              <HardDrive size={14} />
              {pick.file
                ? "Ready to play"
                : pick.film.media_files.length
                  ? "Local copy offline"
                  : "No local copy"}
            </p>
            <div className="tonight-actions">
              {pick.file && pick.film.work.work_type !== "SHOW" ? (
                <button
                  className="button-primary"
                  disabled={isOpening}
                  onClick={play}
                >
                  <Play size={15} />
                  {isOpening ? "Opening…" : "Play film"}
                </button>
              ) : (
                <Link
                  className="button-primary"
                  to={`/works/${pick.film.work.id}`}
                >
                  {pick.film.work.work_type === "SHOW" ? "Choose episode" : "Film details"} <ArrowUpRight size={15} />
                </Link>
              )}
              {picks.length > 1 && (
                <button
                  className="next-pick"
                  onClick={() => {
                    setPickIndex((pickIndex + 1) % picks.length);
                    setPlayResult(undefined);
                  }}
                >
                  <RotateCw size={15} />
                  Another pick
                </button>
              )}
            </div>
            {playResult?.id === pick.film.work.id && (
              <p role="status">{playResult.message}</p>
            )}
          </div>
          <TonightArtwork key={pick.film.work.id} film={pick.film} />
        </section>
      ) : (
        <section className="home-message">
          <h2>
            {films.length
              ? "No unwatched films match tonight."
              : "Your first film starts here."}
          </h2>
          {shortOnly || watchlistOnly ? (
            <button
              onClick={() => {
                setShort(false);
                setWatchlist(false);
                setPickIndex(0);
              }}
            >
              Clear preferences
            </button>
          ) : (
            <Link to="/watchlist">
              Open watchlist and Letterboxd import <ChevronRight size={15} />
            </Link>
          )}
        </section>
      )}

      <FavouriteCarousel films={films} />

      {recent.length > 0 && (
        <section className="home-section">
          <div className="home-section-title">
            <h2>Recently added files</h2>
            <Link className="home-link" to="/library">
              Library <ChevronRight size={15} />
            </Link>
          </div>
          <div className="recent-row">
            {recent.map(({ film }) => (
              <Link
                className="recent-film"
                key={film.work.id}
                to={`/works/${film.work.id}`}
              >
                <FilmPoster
                  id={film.work.id}
                  title={film.work.title}
                  path={film.work.poster_path}
                  year={film.work.release_year}
                />
                <span>
                  <strong>{film.work.title}</strong>
                  <small>
                    {film.media_files.some((f) => f.is_online)
                      ? "Ready to play"
                      : "Copy offline"}
                  </small>
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
