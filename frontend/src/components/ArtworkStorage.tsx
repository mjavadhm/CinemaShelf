import { useMemo, useState } from "react";
import { useArtworkQueue } from "../hooks/useArtworkQueue";
import * as Dialog from "@radix-ui/react-dialog";
import { Download, Film, Image, Images, Layers, Pause, Play, Users, X } from "lucide-react";
import { planArchive, remainingTime, type Artwork } from "./artworkQueue";
import "./artwork.css";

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
  const { stats, job, start, control, concurrency, resize, errors, busy, warning } = useArtworkQueue(open, onReady);
  const [limit, setLimit] = useState("10");
  const [kind, setKind] = useState("All");
  const refetch = stats.refetch;
  const archive = useMemo(() => planArchive(stats.data?.items ?? []), [stats.data]);
  const selected = archive.groups.find(group => group.kind === kind) ?? archive;
  const cap = Number(limit);
  const valid = Number.isSafeInteger(cap) && cap > 0;
  const ready = archive.total - archive.queue.length;
  const verb = stats.data?.online ? "Download" : "Repair";

  return (
    <>
      {!open && job && (
        <button className="art-indicator" onClick={onOpen}>
          <Images size={16} /> {job.phase === "paused" ? "Paused" : "Artwork"} · {format(job.processed)} / {format(job.total)}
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
              Downloads continue on this device after you close the browser.
            </Dialog.Description>
            {warning && <p role="alert">{warning}</p>}
            <label className="art-concurrency">
              Parallel downloads
              <select value={concurrency} disabled={busy} onChange={event => resize(Number(event.target.value))}>
                {Array.from({ length: 16 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
              </select>
            </label>
            {stats.isError && !job && <p role="alert">Could not check the archive. <button onClick={() => void refetch()}>Retry</button></p>}
            {stats.isFetching && <p role="status">Checking files on disk…</p>}
            {job && <section className="art-status">
              <div>
                <strong className="capitalize">{job.phase} · {format(job.processed)} / {format(job.total)} processed</strong>
                <p>{job.active.length} active · limit {job.effective} · {job.retries} retries · {errors.length} failed</p>
                {job.phase === "running" && <p>
                  {(job.bytes_per_second / 1048576).toFixed(2)} MiB/s · {job.images_per_minute.toFixed(1)} images/min · {remainingTime(job.eta_seconds)} left
                </p>}
                {job.cooldown_seconds > 0 && <p>Waiting {job.cooldown_seconds}s before retrying</p>}
              </div>
              {job.phase === "paused" ? <>
                <button disabled={busy} onClick={() => control("resume")}><Play size={15} /> Resume</button>
                <button disabled={busy} onClick={() => control("cancel")}>End queue</button>
              </> : <button disabled={busy || job.phase !== "running"} onClick={() => control("pause")}>
                <Pause size={15} /> Pause
              </button>}
              {job.active.length > 0 && <ul>
                {job.active.map(item => <li key={item.kind + item.item_id}>{item.kind} · {item.title}</li>)}
              </ul>}
            </section>}
            {stats.data && <>
              <section className="art-overview">
                <div>
                  <h3>Entire archive</h3>
                  <p>{(stats.data.bytes_used / 1048576).toFixed(1)} MiB at last check · {format(archive.total - ready)} missing</p>
                </div>
                {!job && <button className="art-primary" disabled={busy || stats.isFetching || !archive.queue.length}
                  onClick={() => start(archive.queue)}>{verb} all ({format(archive.queue.length)})</button>}
                <Progress ready={ready} total={archive.total} label="Entire archive" />
              </section>
              {!stats.data.online && <p>Network disabled. Only local repairs are available.</p>}
              {errors.length > 0 && <div className="art-errors">
                <Preview items={errors} action="Unavailable" />
                {!job && <button disabled={busy || stats.isFetching} onClick={() => start(errors)}>Retry failed</button>}
              </div>}
              <div className="art-groups">
                {archive.groups.map(group => {
                  const Icon = icons[group.kind];
                  const count = group.ready;
                  return <section key={group.kind}>
                    <h3><Icon size={18} /> {group.label}</h3>
                    <Progress ready={count} total={group.total} label={group.label} />
                    {!job && group.queue.length > 0 ?
                      <button disabled={busy || stats.isFetching} onClick={() => start(group.queue)}>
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
                  <button disabled={busy || !valid || stats.isFetching || !selected.queue.length}
                    onClick={() => start(selected.queue.slice(0, cap))}>{verb} {valid ? format(Math.min(cap, selected.queue.length)) : ""}</button>
                </div>
                {selected.queue.length > 0 && !busy && !stats.isFetching && <Preview key={kind} items={selected.queue}
                  action="Browse missing images" choose={item => start([item])} />}
              </section>}
            </>}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
