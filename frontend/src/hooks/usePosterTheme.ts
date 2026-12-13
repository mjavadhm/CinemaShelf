import { useArtworkUrl } from "./useArtworkUrl";
import { useLayoutEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { dominantPosterColour, type PosterColour } from "../theme/posterColour";

async function readPosterColour(url: string): Promise<PosterColour> {
  const cacheKey = `cinemashelf:poster-colour:v2:${url}`;
  try {
    const cached: PosterColour | null = JSON.parse(
      localStorage.getItem(cacheKey) || "null",
    );
    if (
      cached &&
      Number.isFinite(cached.hue) &&
      cached.hue >= 0 &&
      cached.hue < 360 &&
      Number.isFinite(cached.strength) &&
      cached.strength >= 0 &&
      cached.strength <= 1
    )
      return cached;
  } catch {
    /* Storage is optional in private windows. */
  }

  const image = new Image();
  image.crossOrigin = "anonymous";
  const response = await fetch(url);
  if (!response.ok || response.headers.get("content-type") !== "image/webp") {
    throw new Error("No local artwork");
  }
  image.src = URL.createObjectURL(await response.blob());
  try {
    await image.decode();
  } finally {
    URL.revokeObjectURL(image.src);
  }
  const canvas = document.createElement("canvas");
  canvas.width = 48;
  canvas.height = Math.max(
    1,
    Math.min(96, Math.round((48 * image.naturalHeight) / image.naturalWidth)),
  );
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Cannot read poster colours");
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const palette = dominantPosterColour(
    context.getImageData(0, 0, canvas.width, canvas.height).data,
  );
  try {
    localStorage.setItem(cacheKey, JSON.stringify(palette));
  } catch {
    /* Memory caching still works. */
  }
  return palette;
}

export function usePosterTheme(path?: string | null) {
  const artworkUrlFor = useArtworkUrl();
  const url = path ? artworkUrlFor(path, "w92") : "";
  const { data } = useQuery({
    queryKey: ["poster-colour", url],
    queryFn: () => readPosterColour(url),
    enabled: Boolean(url),
    staleTime: Infinity,
    retry: false,
  });

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.filmTheme = "";
    root.style.setProperty("--poster-hue", String(data?.hue ?? 0));
    root.style.setProperty("--poster-strength", String(data?.strength ?? 0));
    return () => {
      delete root.dataset.filmTheme;
      root.style.removeProperty("--poster-hue");
      root.style.removeProperty("--poster-strength");
    };
  }, [data]);
}
