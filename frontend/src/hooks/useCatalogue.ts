import { useQuery } from "@tanstack/react-query";
import { apiClient } from "../api/client";
import type { CatalogueFilm } from "../types/api";

export function useCatalogue() {
  return useQuery({
    // Mutations already invalidate the library-items family after scans, imports and rating changes.
    queryKey: ["library-items", "personal-catalogue"],
    queryFn: async () =>
      (await apiClient.get<CatalogueFilm[]>("/library/catalogue")).data,
    staleTime: 15_000,
    refetchInterval: 60_000,
  });
}
