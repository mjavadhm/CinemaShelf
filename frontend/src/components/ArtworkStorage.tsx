import { useEffect, useMemo, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { isAxiosError } from "axios";
import { useQuery } from "@tanstack/react-query";
import { Download, Film, Image, Images, Layers, Pause, Play, Users, X } from "lucide-react";
import { apiClient } from "../api/client";
import { planArchive, processArtwork, type Artwork } from "./artworkQueue";
import "./artwork.css";

type Stats = { items: Artwork[]; bytes_used: number; online: boolean };
type Job = {
  batch: Artwork[];
  cursor: number;
  phase: "running" | "pausing" | "paused";
  counts: Record<string, number>;
  failed: Artwork[];
  interrupted?: boolean;
};

const icons = { Poster: Image, Backdrop: Images, Portrait: Users, Season: Layers, Episode: Film };
const format = (n: number) => n.toLocaleString("en-US");

function Progress({ ready, total, label }: { ready: number; total: number; label: string }) {
  const percent = total ? Math.floor(ready * 100 / total) : 0;
  return (
    <div className="art-progress">
      <span>{format(ready)} / {format(total)} ready</span>
      <strong>{percent}%</strong>
      <progress aria-label={label} value={ready} max={total || 1} />
    </div>
  );
}

function Preview({ items, action, choose }: {
  items: Artwork[]; action: string; choose?: (item: Artwork) => void;
}) {
  const [page, setPage] = useState(0);
  const offset = page * 15;
  return (
    <details className="art-preview">
      <summary>{action} ({format(items.length)})</summary>
      {items.slice(offset, offset + 15).map(item => (
        <div key={item.kind + item.item_id}>
          <span>{item.kind} · {item.title}</span>
          {choose && <button onClick={() => choose(item)}>Get one</button>}
        </div>
      ))}
      {items.length > 15 && <div>
        <button disabled={!page} onClick={() => setPage(page - 1)}>Previous</button>
        <button disabled={offset + 15 >= items.length} onClick={() => setPage(page + 1)}>Next</button>
      </div>}
    </details>
  );
}

export function ArtworkStorage({ open, onClose, onOpen, onReady }: {
  open: boolean; onClose: () => void; onOpen: () => void; onReady: (paths: string[]) => void;
}) {
  const [job, setJob] = useState<Job>();
  const [failed, setFailed] = useState<Artwork[]>([]);
  const [limit, setLimit] = useState("10");
  const [kind, setKind] = useState("All");
  const stop = useRef(false);
  const mounted = useRef(true);
  const busy = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; stop.current = true; };
  }, []);

  const stats = useQuery({
    queryKey: ["artwork-stats"],
    queryFn: async () => (await apiClient.get<Stats>("/metadata/artwork/stats", { timeout: 300000 })).data,
    enabled: open && !job,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    staleTime: Infinity,
  });
  const { refetch } = stats;
  const active = Boolean(job);
  useEffect(() => {
    if (open && !active) void refetch();
  }, [open, active, refetch]);

  const archive = useMemo(() => planArchive(stats.data?.items ?? []), [stats.data]);
  const selected = archive.groups.find(group => group.kind === kind) ?? archive;
  const cap = Number(limit);
  const valid = Number.isSafeInteger(cap) && cap > 0;
  const completed = job ? job.cursor - job.failed.length : 0;
  const ready = archive.total - archive.queue.length + completed;
  const current = job?.batch[job.cursor];
  const errors = job?.failed ?? failed;
  const verb = stats.data?.online ? "Download" : "Repair";

  async function run(task: Job) {
    if (busy.current) return;
    busy.current = true;
    stop.current = false;
    const paths: string[] = [];
    const running: Job = { ...task, failed: [...task.failed], phase: "running", interrupted: false };
    setJob({ ...running });
    const cursor = await processArtwork(task.batch, () => stop.current, async (item, index) => {
      running.cursor = index;
      setJob({ ...running });
      try {
        const { data } = await apiClient.post<{ ready: boolean; path: string }>(
          `/metadata/artwork/repair/${item.kind}/${item.item_id}`,
        );
        if (data.ready) {
          running.counts = { ...running.counts, [item.kind]: (running.counts[item.kind] ?? 0) + 1 };
          paths.push(data.path);
          if (paths.length >= 25) onReady(paths.splice(0));
        } else {
          running.failed.push(item);
        }
      } catch (error) {
        running.failed.push(item);
        // A removed catalog entry does not invalidate the rest of the queue.
        if (!isAxiosError(error) || error.response?.status !== 404) {
          running.interrupted = true;
          stop.current = true;
        }
      }
    }, task.cursor);
    if (!mounted.current) return;
    if (paths.length) onReady(paths);
    busy.current = false;
    if (cursor < task.batch.length) {
      setJob({ ...running, cursor, phase: "paused" });
    } else {
      setFailed([...running.failed]);
      setJob(undefined);
    }
  }

  function start(batch: Artwork[]) {
    if (!batch.length || job || stats.isFetching) return;
    setFailed([]);
    void run({ batch, cursor: 0, counts: {}, failed: [], phase: "running" });
  }

  return (
    <>
      {!open && job && (
        <button className="art-indicator" onClick={onOpen}>
          <Images size={16} /> {job.phase === "paused" ? "Paused" : "Artwork"} · {format(job.cursor)} / {format(job.batch.length)}
        </button>
      )}
      <Dialog.Root open={open} onOpenChange={value => { if (!value) onClose(); }}>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay" />
          <Dialog.Content className="art-dialog">
            <header className="tools-heading">
              <Dialog.Title>Offline artwork</Dialog.Title>
              <Dialog.Close className="dialog-close" aria-label="Close artwork manager"><X size={18} /></Dialog.Close>
            </header>
            <Dialog.Description>
              One image at a time. You can close this panel while downloading. Keep this tab open.
            </Dialog.Description>
            {stats.isError && !job && <p role="alert">Could not check the archive. <button onClick={() => void refetch()}>Retry</button></p>}
            {stats.isFetching && <p role="status">Checking files on disk…</p>}
            {stats.data && <>
              <section className="art-overview">
                <div>
                  <h3>Entire archive</h3>
                  <p>{(stats.data.bytes_used / 1048576).toFixed(1)} MiB at last check · {format(archive.total - ready)} missing</p>
                </div>
                {!job && <button className="art-primary" disabled={stats.isFetching || !archive.queue.length}
                  onClick={() => start(archive.queue)}>{verb} all ({format(archive.queue.length)})</button>}
                <Progress ready={ready} total={archive.total} label="Entire archive" />
              </section>
              {!stats.data.online && <p>Network disabled. Only local repairs are available.</p>}
              {job && current && <section className="art-status" role="status">
                <div>
                  <strong>{job.interrupted ? "Request interrupted" : job.phase === "paused" ? "Paused" : job.phase === "pausing" ? "Pausing after this image" : "Processing"} · {format(job.cursor)} / {format(job.batch.length)} processed · {errors.length} failed</strong>
                  <p>{job.phase === "paused" ? "Next · " : ""}{current.kind} · {current.title}</p>
                </div>
                {job.phase === "paused" ? <>
                  <button onClick={() => void run(job)}><Play size={15} /> Resume</button>
                  <button onClick={() => { setFailed([...job.failed]); setJob(undefined); }}>End queue</button>
                </> : <button disabled={job.phase === "pausing"} onClick={() => {
                  stop.current = true;
                  setJob({ ...job, phase: "pausing" });
                }}><Pause size={15} /> Pause</button>}
              </section>}
              {errors.length > 0 && <div className="art-errors">
                <Preview items={errors} action="Unavailable" />
                {!job && <button disabled={stats.isFetching} onClick={() => start(failed)}>Retry failed</button>}
              </div>}
              <div className="art-groups">
                {archive.groups.map(group => {
                  const Icon = icons[group.kind];
                  const count = group.ready + (job?.counts[group.kind] ?? 0);
                  return <section key={group.kind}>
                    <h3><Icon size={18} /> {group.label}</h3>
                    <Progress ready={count} total={group.total} label={group.label} />
                    {!job && group.queue.length > 0 ?
                      <button disabled={stats.isFetching} onClick={() => start(group.queue)}>
                        <Download size={15} /> {verb} {format(group.queue.length)}
                      </button> :
                      <small>{!group.total ? "No images" : count === group.total ? "Complete" : format(group.total - count) + " missing"}</small>}
                  </section>;
                })}
              </div>
              {!job && archive.queue.length > 0 && <section className="art-custom">
                <h3>Custom batch</h3>
                <div>
                  <select aria-label="Artwork type" value={kind} onChange={event => setKind(event.target.value)}>
                    <option value="All">All categories</option>
                    {archive.groups.map(group => <option key={group.kind} value={group.kind}>{group.label}</option>)}
                  </select>
                  <input aria-label="Batch size" type="number" min="1" step="1" value={limit} onChange={event => setLimit(event.target.value)} />
                  <button disabled={!valid || stats.isFetching || !selected.queue.length}
                    onClick={() => start(selected.queue.slice(0, cap))}>{verb} {valid ? format(Math.min(cap, selected.queue.length)) : ""}</button>
                </div>
                {selected.queue.length > 0 && !stats.isFetching && <Preview key={kind} items={selected.queue}
                  action="Browse missing images" choose={item => start([item])} />}
              </section>}
            </>}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
