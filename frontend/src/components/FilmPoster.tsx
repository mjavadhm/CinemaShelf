import { useArtworkUrl } from "../hooks/useArtworkUrl";
import { useState } from "react";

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
  const artworkUrlFor = useArtworkUrl();
  const [failed, setFailed] = useState<string>();
  return (
    <div className={`film-poster sleeve-${id % 4}`} aria-hidden="true">
      <div className="sleeve-print">
        <small>{year}</small>
        <b>{title}</b>
      </div>
      {path && path !== failed && (
        <img
          src={artworkUrlFor(path)}
          alt=""
          loading="lazy"
          onError={() => setFailed(path)}
        />
      )}
    </div>
  );
}
