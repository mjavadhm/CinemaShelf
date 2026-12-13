import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "../api/client";
import { planArtwork, processArtwork, type Artwork } from "./artworkQueue";

type Stats = { items: Artwork[]; bytes_used: number; online: boolean };

export function ArtworkStorage({ onReady }: { onReady: (path: string) => void }) {
  const stats = useQuery({
    queryKey: ["artwork-stats"],
    queryFn: async () => (await apiClient.get<Stats>("/metadata/artwork/stats")).data,
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
  });
  const stop = useRef(false);
  const mounted = useRef(true);
  const [kind, setKind] = useState("All");
  const [limit, setLimit] = useState(10);
  const [current, setCurrent] = useState<Artwork>();
  const [remaining, setRemaining] = useState<Artwork[]>([]);
  const [completed, setCompleted] = useState<Set<string>>(new Set());
  const [failed, setFailed] = useState<Artwork[]>([]);
  const [pausing, setPausing] = useState(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; stop.current = true; };
  }, []);

  const items = stats.data?.items ?? [];
  const plan = planArtwork(items.map(item =>
    completed.has(item.kind + item.item_id) ? { ...item, ready: true } : item
  ), kind, limit);
  const running = Boolean(current);

  async function run(batch: Artwork[], resume = false) {
    stop.current = false;
    setPausing(false);
    if (!resume) {
      setCompleted(new Set());
      setFailed([]);
    }
    await processArtwork(batch, () => stop.current, async (item, pending) => {
      setCurrent(item);
      setRemaining(pending);
      let ok = false;
      try {
        const response = await apiClient.post<{ ready: boolean; path: string }>(
          `/metadata/artwork/repair/${item.kind}/${item.item_id}`,
        );
        ok = response.data.ready;
        if (ok) onReady(response.data.path);
      } catch {
        stop.current = true;
      }
      if (!mounted.current) return;
      if (ok) setCompleted(previous => new Set(previous).add(item.kind + item.item_id));
      else setFailed(previous => [...previous, item]);
    });
    if (!mounted.current) return;
    await stats.refetch();
    setCurrent(undefined);
    setPausing(false);
    setCompleted(new Set());
  }

  function reset() {
    setFailed([]);
    setRemaining([]);
  }

  const { ready, percent } = plan;
  const next = remaining.length ? remaining : plan.queue;
  const showPreview = !running && !remaining.length && next.length > 0;
  return (
    <section className="mb-6">
      <h3>Offline artwork</h3>
      {stats.data ? (
        <>
          <div className="flex gap-2 my-3">
            <select className="bg-shelf-bg rounded-lg p-2 text-sm" aria-label="Artwork type"
              disabled={running} value={kind} onChange={event => { reset(); setKind(event.target.value); }}>
              {["All", ...new Set(items.map(item => item.kind))].map(k => <option key={k}>{k}</option>)}
            </select>
            <select className="bg-shelf-bg rounded-lg p-2 text-sm" aria-label="Batch size"
              disabled={running} value={limit} onChange={event => { reset(); setLimit(Number(event.target.value)); }}>
              {[1, 10, 25, 100].map(n => <option key={n} value={n}>Up to {n}</option>)}
            </select>
          </div>
          <div className="flex justify-between text-sm"><span>{ready} / {plan.total} ready</span><strong>{percent}%</strong></div>
          <progress aria-label="Artwork available offline" className="w-full accent-amber-400 h-2" value={ready} max={plan.total || 1} />
          <p>Archive size · {(stats.data.bytes_used / 1048576).toFixed(1)} MiB</p>
          <p>{stats.data.online ? "One at a time from TMDB. Closing pauses after the current image." : "Local repairs only. Network disabled."}</p>
          <div role="status">
            {current ? <p>{pausing ? "Pausing after" : "Processing"} {current.kind} · {current.title}</p>
              : next.length > 0 && <p>Next · {next[0].kind} · {next[0].title}</p>}
          </div>
          {showPreview && (
            <details className="text-sm my-2">
              <summary>Review batch or choose one</summary>
              <div className="max-h-44 overflow-y-auto">
                {next.map(item => (
                  <button
                    className="flex w-full justify-between gap-2 py-2 text-left"
                    key={item.kind + item.item_id}
                    disabled={stats.isFetching}
                    onClick={() => void run([item])}
                  >
                    <span>{item.kind} · {item.title}</span>
                    <span className="text-shelf-amber">{stats.data.online ? "Get" : "Repair"}</span>
                  </button>
                ))}
              </div>
            </details>
          )}
          <div className="flex gap-3 my-3 text-sm text-shelf-amber">
            {running ? <button disabled={pausing} onClick={() => { stop.current = true; setPausing(true); }}>Pause</button>
              : next.length > 0 && <button disabled={stats.isFetching} onClick={() => void run(next, !!remaining.length)}>
                {remaining.length ? "Resume" : stats.data.online ? "Download & repair" : "Repair"} ({next.length})
              </button>}
            {!running && !remaining.length && failed.length > 0 && <button disabled={stats.isFetching} onClick={() => void run(failed)}>Retry failed ({failed.length})</button>}
          </div>
          {failed.length > 0 && <details><summary>{failed.length} unavailable</summary>
            {failed.map(item => <p key={item.kind + item.item_id}>{item.kind} · {item.title}</p>)}
          </details>}
        </>
      ) : <p>{stats.isError ? "Storage unavailable" : "Checking storage…"}</p>}
    </section>
  );
}
