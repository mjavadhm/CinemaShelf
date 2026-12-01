import { useLayoutEffect, useMemo } from "react";
import { Link, useLocation, useNavigationType, useParams } from "react-router-dom";
import { ChevronLeft } from "lucide-react";
import { relatedFilms } from "../catalogue/recommendations";
import { FilmPoster } from "../components/FilmPoster";
import { useCatalogue } from "../hooks/useCatalogue";

export function SimilarFilmsPage() {
  const { id } = useParams();
  const { data, isLoading, isError, refetch } = useCatalogue();
  const { state } = useLocation();
  const navigationType = useNavigationType();
  const seed = data?.find(film => film.work.id === Number(id));
  const matches = useMemo(() => seed && data ? relatedFilms(data, seed) : [], [data, seed]);
  useLayoutEffect(() => {
    if (navigationType !== "POP") window.scrollTo(0, 0);
  }, [id, navigationType]);

  if (isLoading) return <p className="home-message" role="status">Finding similar films…</p>;
  if (isError) return <div className="home-message" role="alert">Your collection could not be loaded. <button onClick={() => refetch()}>Try again</button></div>;
  if (!seed) return <div className="home-message"><h1>Film unavailable</h1><Link to="/library">Browse library</Link></div>;
  return (
    <div className="similar-page">
      <Link className="similar-back" to={state?.fromCarousel ? `/?liked=${seed.work.id}#favourites` : `/works/${seed.work.id}`}>
        <ChevronLeft size={16} /> {state?.fromCarousel ? "Back to favourites" : "Film details"}
      </Link>
      <header className="similar-heading">
        <FilmPoster id={seed.work.id} path={seed.work.poster_path} title={seed.work.title} year={seed.work.release_year} />
        <div>
          <h1><span>Films like</span>{seed.work.title}</h1>
          <p>{matches.length} unwatched {matches.length === 1 ? "match" : "matches"} in your collection</p>
        </div>
      </header>
      {matches.length ? (
        <ul className="similar-grid">
          {matches.map(({ film, reason }) => (
            <li key={film.work.id}>
              <Link to={`/works/${film.work.id}`}>
                <FilmPoster id={film.work.id} title={film.work.title} year={film.work.release_year} path={film.work.poster_path} />
                <h2>{film.work.title}</h2>
                <p>{reason}</p>
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className="home-note">No unwatched films in your collection share a director or genre with this film yet.</p>}
    </div>
  );
}
