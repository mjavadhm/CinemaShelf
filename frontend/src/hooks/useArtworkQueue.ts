import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../api/client";
import { applyReady, type Artwork, type Transfer } from "../components/artworkQueue";

type Stats = { items: Artwork[]; bytes_used: number; online: boolean };
type Job = {
  job_id: string;
  phase: string;
  total: number;
  processed: number;
  successes: number;
  concurrency: number;
  effective: number;
  active: Transfer[];
  recent: Transfer[];
  failed: Transfer[];
  bytes_per_second: number;
  images_per_minute: number;
  eta_seconds: number | null;
  retries: number;
  cooldown_seconds: number;
  error: string | null;
};

const base = "/metadata/artwork/queue";
const key = ["artwork-queue"];
const statsKey = ["artwork-stats"];
const active = (job?: Job) => job && ["running", "pausing", "paused", "cancelling"].includes(job.phase);

export function useArtworkQueue(open: boolean, onReady: (paths: string[]) => void) {
  const client = useQueryClient();
  const [limit, setLimit] = useState<number>();
  const queue = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) => (await apiClient.get<Job>(base, { signal })).data,
    refetchInterval: query => active(query.state.data) ? 1000 : open ? 5000 : false,
    refetchOnWindowFocus: true,
    retry: false,
  });
  const state = queue.data;
  const job = active(state) ? state : undefined;
  const stats = useQuery({
    queryKey: statsKey,
    queryFn: async () => (await apiClient.get<Stats>("/metadata/artwork/stats", { timeout: 300000 })).data,
    enabled: open,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  const { refetch: refreshQueue } = queue;
  const { refetch: refreshStats } = stats;
  useEffect(() => {
    if (open) {
      void refreshQueue();
      void refreshStats();
    }
  }, [open, refreshQueue, refreshStats]);

  const seen = useRef({ id: "", count: 0, phase: "" });
  useEffect(() => {
    if (!state) return;
    const previous = seen.current;
    const delta = state.successes - (previous.id === state.job_id ? previous.count : 0);
    seen.current = { id: state.job_id, count: state.successes, phase: state.phase };
    if (delta > 0) {
      const updates = state.recent.slice(-delta);
      if (updates.length) {
        onReady(updates.map(item => item.path));
        client.setQueryData<Stats>(statsKey, old =>
          old && { ...old, items: applyReady(old.items, updates) });
      }
    }
    if (open && (delta > state.recent.length || (previous.phase && previous.phase !== state.phase && !job))) {
      void refreshStats();
    }
  }, [state, job, onReady, client, open, refreshStats]);

  const command = useMutation({
    mutationFn: async ({ url, body }: { url: string; body: object }) => {
      await client.cancelQueries({ queryKey: key });
      return (await apiClient.post<Job>(url, body)).data;
    },
    onSuccess: data => {
      client.setQueryData(key, data);
      setLimit(undefined);
    },
    onError: () => { void refreshQueue(); },
  });
  const concurrency = job?.concurrency ?? limit ?? state?.concurrency ?? 4;

  function start(batch: Artwork[]) {
    if (job || command.isPending || stats.isFetching || !batch.length) return;
    const items = batch.map(({ kind, item_id }) => ({ kind, item_id }));
    command.mutate({ url: base, body: { items, concurrency } });
  }
  function control(action: "pause" | "resume" | "cancel" | "resize", value?: number) {
    if (!job || command.isPending) return;
    command.mutate({ url: base + "/control", body: { job_id: job.job_id, action, concurrency: value } });
  }
  return {
    stats, job, start, control, concurrency,
    resize: (value: number) => job ? control("resize", value) : setLimit(value),
    errors: state?.failed ?? [],
    busy: command.isPending || !state || queue.isError,
    warning: queue.isError ? "Cannot reach the artwork queue. Check the backend service."
      : command.isError ? "Request failed. Check queue status and try again." : state?.error,
  };
}
