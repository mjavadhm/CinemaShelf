import { createContext, useContext } from "react";
import { getTmdbImageUrl } from "../types/api";

export const ArtworkVersions = createContext<ReadonlyMap<string, number>>(new Map());

export function useArtworkUrl(): typeof getTmdbImageUrl {
  const versions = useContext(ArtworkVersions);
  return (path, size) => {
    const url = getTmdbImageUrl(path, size);
    const version = path && versions.get(path);
    return version ? `${url}&v=${version}` : url;
  };
}
