import { useQuery } from "@tanstack/react-query";
import { getStorageVolumes } from "../api/endpoints";

export function useStorageVolumes() {
  const query = useQuery({
    queryKey: ["storage-volumes"],
    queryFn: () => getStorageVolumes(),
    refetchInterval: 10000,
  });

  const volumes = (query.data || []).map((volume) => ({
    ...volume,
    label: volume.label
      .replace("حافظه داخلی (دانلودها)", "Local downloads")
      .replace("هارد اکسترنال", "External drive"),
  }));
  const disconnectedVolumes = volumes.filter((v) => !v.is_online);

  return {
    ...query,
    volumes,
    disconnectedVolumes,
    hasDisconnectedVolumes: disconnectedVolumes.length > 0,
  };
}
