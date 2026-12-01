import { useState } from "react";
import { getTmdbImageUrl } from "../types/api";

export function FilmPoster({
  path,
  title,
  year,
  id,
}: {
  path?: string | null;
  title: string;
  year?: number | null;
  id: number;
}) {
  const [failed, setFailed] = useState<string>();
  return (
    <div className={`film-poster sleeve-${id % 4}`} aria-hidden="true">
      <div className="sleeve-print">
        <small>{year}</small>
        <b>{title}</b>
      </div>
      {path && path !== failed && (
        <img
          src={getTmdbImageUrl(path)}
          alt=""
          loading="lazy"
          onError={() => setFailed(path)}
        />
      )}
    </div>
  );
}
