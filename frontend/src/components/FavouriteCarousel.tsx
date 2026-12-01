import { useLayoutEffect, useMemo, useRef } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { ArrowUpRight, ChevronLeft, ChevronRight } from "lucide-react";
import { favouriteSlides } from "../catalogue/recommendations";
import type { CatalogueFilm } from "../types/api";
import { FilmPoster } from "./FilmPoster";

export function FavouriteCarousel({ films }: { films: CatalogueFilm[] }) {
  const slides = useMemo(() => favouriteSlides(films), [films]);
  const [params, setParams] = useSearchParams();
  const { hash } = useLocation();
  const section = useRef<HTMLElement>(null);
  const start = useRef<{ x: number; y: number }>();
  const swiped = useRef(false);
  const index = Math.max(0, slides.findIndex(({ seed }) => String(seed.work.id) === params.get("liked")));
  const slide = slides[index];

  useLayoutEffect(() => {
    if (hash === "#favourites") section.current?.scrollIntoView({ block: "start" });
  }, [hash]);

  if (!slide) return null;
  const { seed, preview, total } = slide;
  function select(index: number) {
    const next = new URLSearchParams(params);
    next.set("liked", String(slides[(index + slides.length) % slides.length].seed.work.id));
    setParams(next, { replace: true, preventScrollReset: true });
  }
  return (
    <section id="favourites" className="home-section favourite-carousel" ref={section}
      aria-label="Because you liked" aria-roledescription="carousel"
      onKeyDown={event => {
        if (slides.length < 2 || event.altKey || event.metaKey || event.ctrlKey) return;
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          select(index + (event.key === "ArrowLeft" ? -1 : 1));
        }
      }}>
      <Link to={`/works/${seed.work.id}/similar`} state={{ fromCarousel: true }}
        className="favourite-slide" aria-label={`See all ${total} films similar to ${seed.work.title}`}
        onTouchStart={event => {
          const point = event.touches[0];
          start.current = event.touches.length === 1 ? { x: point.clientX, y: point.clientY } : undefined;
          swiped.current = false;
        }}
        onTouchCancel={() => { start.current = undefined; }}
        onTouchEnd={event => {
          const origin = start.current;
          start.current = undefined;
          if (!origin || slides.length < 2) return;
          const dx = event.changedTouches[0].clientX - origin.x;
          const dy = event.changedTouches[0].clientY - origin.y;
          if (Math.abs(dx) > 48 && Math.abs(dx) > 1.5 * Math.abs(dy)) {
            swiped.current = true;
            select(index + (dx < 0 ? 1 : -1));
          }
        }}
        onPointerDown={() => { swiped.current = false; }}
        onClick={event => {
          if (swiped.current && event.detail !== 0) event.preventDefault();
          swiped.current = false;
        }}>
        <div className="favourite-intro">
          <h2><span>Because you liked</span>{seed.work.title}</h2>
          <span className="similar-cta">See similar films <ArrowUpRight size={17} /></span>
        </div>
        <div className="favourite-posters" key={seed.work.id}>
          {preview.map(({ film }) => (
            <figure key={film.work.id}>
              <FilmPoster id={film.work.id} title={film.work.title} path={film.work.poster_path} year={film.work.release_year} />
              <figcaption>{film.work.title}</figcaption>
            </figure>
          ))}
        </div>
      </Link>
      {slides.length > 1 && (
        <div className="favourite-controls">
          <button type="button" className="slide-arrow" aria-label="Previous favourite" onClick={() => select(index - 1)}><ChevronLeft size={19} /></button>
          <div className="slide-segments" role="group" aria-label="Choose a favourite">
            {slides.map(({ seed }, i) => <button key={seed.work.id} type="button"
              aria-label={`Show films like ${seed.work.title}`} title={seed.work.title}
              aria-current={i === index ? "true" : undefined} onClick={() => select(i)} />)}
          </div>
          <button type="button" className="slide-arrow" aria-label="Next favourite" onClick={() => select(index + 1)}><ChevronRight size={19} /></button>
          <span className="sr-only" aria-live="polite" aria-atomic="true">{`${index + 1} of ${slides.length}. Because you liked ${seed.work.title}.`}</span>
        </div>
      )}
    </section>
  );
}
