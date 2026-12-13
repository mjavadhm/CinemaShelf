import { useArtworkUrl } from "../hooks/useArtworkUrl";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, ChevronLeft, ChevronRight, Star } from "lucide-react";
import { FilmBackdrop } from "./FilmBackdrop";
import { getWorkDetails } from "../api/endpoints";
import { type CatalogueFilm } from "../types/api";

export function FilmProgramme({ films }: { films: CatalogueFilm[] }) {
  const artworkUrlFor = useArtworkUrl();
  const [index, setIndex] = useState(0);
  const position = index % films.length;
  const { work, personal_record } = films[position];
  const { data } = useQuery({
    queryKey: ["work-details", work.id],
    queryFn: () => getWorkDetails(work.id),
    staleTime: 300_000,
  });
  const [failedArtwork, setFailedArtwork] = useState<string[]>([]);
  const artwork = [data?.backdrop_path, work.poster_path].find(
    (path): path is string => Boolean(path && !failedArtwork.includes(path)),
  );
  const artworkUrl =
    artwork &&
    artworkUrlFor(artwork, artwork === data?.backdrop_path ? "w780" : "w500");
  return (
    <section className="programme" aria-label="Your top-rated films">
      {artworkUrl && <FilmBackdrop key={artworkUrl} src={artworkUrl} />}
      <div className="programme-copy">
        <p className="programme-source">
          <Star size={15} fill="currentColor" />
          From your top shelf
        </p>
        <Link
          to={`/works/${work.id}`}
          className="programme-title"
          title={work.title}
        >
          {work.title}
        </Link>
        <div className="programme-meta">
          {[
            work.release_year,
            work.genres?.[0]?.name,
            work.runtime_minutes && `${work.runtime_minutes} min`,
          ]
            .filter(Boolean)
            .map((value) => (
              <span key={value}>{value}</span>
            ))}
        </div>
        <div className="programme-actions">
          <Link to={`/works/${work.id}`}>
            Film details <ArrowUpRight size={16} />
          </Link>
          <span>
            My rating <b>{personal_record?.user_rating}</b>/10
          </span>
          {films.length > 1 && (
            <div className="programme-pager">
              <button
                aria-label="Previous featured film"
                onClick={() =>
                  setIndex((position + films.length - 1) % films.length)
                }
              >
                <ChevronLeft size={17} />
              </button>
              <span
                aria-live="polite"
                aria-label={`Featured film ${position + 1} of ${films.length}: ${work.title}`}
              >
                {position + 1} / {films.length}
              </span>
              <button
                aria-label="Next featured film"
                onClick={() => setIndex((position + 1) % films.length)}
              >
                <ChevronRight size={17} />
              </button>
            </div>
          )}
        </div>
      </div>
      <div className="programme-screen">
        {artwork && artworkUrl ? (
          <>
            <img className="programme-matte" src={artworkUrl} alt="" />
            <img
              className="programme-artwork"
              key={artwork}
              src={artworkUrl}
              alt=""
              onError={() =>
                setFailedArtwork((previous) => [...previous, artwork])
              }
            />
          </>
        ) : (
          <span className="programme-monogram" aria-hidden="true">
            {work.title
              .split(/\s+/)
              .slice(0, 2)
              .map((word) => word[0])
              .join("")}
          </span>
        )}
      </div>
    </section>
  );
}
