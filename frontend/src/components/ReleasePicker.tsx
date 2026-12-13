import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import {
  createDownloadTask, fetchDownloadPolicy, saveDownloadPolicy, qualityFields,
  selectRelease, type DownloadPolicy,
} from "../api/endpoints";
import type { SourceRelease } from "../types/api";

const field = "block mt-1 rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 w-full text-white";
const button = "rounded-lg bg-shelf-amber px-3 py-2 font-semibold text-black disabled:opacity-50";
const settingsKey = ["download-settings"];

function message(error: unknown) {
  return isAxiosError(error) && error.response?.data?.error?.message ||
    "Could not complete the request. Check the settings and try again.";
}

function PolicyFields({ value, update, full }: {
  value: DownloadPolicy;
  update: (next: DownloadPolicy) => void;
  full: boolean;
}) {
  const change = (patch: Partial<DownloadPolicy>) => update({ ...value, ...patch });
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label>Selection
          <select className={field} value={value.mode}
            onChange={e => change({ mode: e.target.value as DownloadPolicy["mode"] })}>
            <option value="manual">Manual</option>
            <option value="auto">Auto</option>
            <option value="smart">Smart</option>
          </select>
        </label>
        {(full || value.mode !== "manual") && <>
          <label>Preferred resolution
            <select className={field} value={value.preferred_quality}
              onChange={e => change({ preferred_quality: e.target.value })}>
              {["480p", "720p", "1080p", "2160p"].map(q => <option key={q}>{q}</option>)}
            </select>
          </label>
          {(["min_size_bytes", "max_size_bytes"] as const).map(key =>
            <label key={key}>{key === "min_size_bytes" ? "Minimum" : "Maximum"} GiB
              <input type="number" step="any" min="0.000000001" placeholder="Any"
                className={field} value={value[key] ? value[key] / 1073741824 : ""}
                onChange={e => change({ [key]: e.target.value ? Math.round(+e.target.value * 1073741824) : null })} />
            </label>)}
        </>}
      </div>
      {(full || value.mode !== "manual") && (
        <div className="flex flex-wrap gap-4">
          <label><input type="checkbox" checked={value.prefer_x265}
            onChange={e => change({ prefer_x265: e.target.checked })} /> Prefer x265</label>
          <label><input type="checkbox" checked={!value.allow_dubbed}
            onChange={e => change({ allow_dubbed: !e.target.checked })} /> Exclude dubbed</label>
          <label><input type="checkbox" checked={value.require_persian_sub}
            onChange={e => change({ require_persian_sub: e.target.checked })} /> Persian subtitles</label>
        </div>
      )}
      {(full || value.mode === "smart") && <label className="block">Smart preferences
        <textarea className={field} rows={2} maxLength={1500} dir="auto" value={value.preference}
          placeholder="Prefer 1080p x265, then 720p."
          onChange={e => change({ preference: e.target.value })} />
        <span className="text-xs text-slate-400">Shared with the configured model. Auto fallback only uses structured settings.</span>
      </label>}
      {full && <>
        <label className="block">Existing download directory
          <input required className={field} value={value.destination_dir}
            onChange={e => change({ destination_dir: e.target.value })} />
        </label>
        <label><input type="checkbox" checked={value.night_enabled}
          onChange={e => change({ night_enabled: e.target.checked })} /> Enable nightly starts</label>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {([
            ["max_concurrent", "Concurrent transfers", 1, 16],
            ["speed_kb", "Limit KB/s · 0 unlimited", 0, 10000000],
            ["start_hour", "Start hour (local)", 0, 23],
            ["end_hour", "End hour (local)", 0, 23],
          ] as const).map(([key, title, min, max]) =>
            <label key={key}>{title}
              <input required className={field} type="number" min={min} max={max}
                defaultValue={value[key]} onChange={e => change({ [key]: +e.target.value })} />
            </label>)}
        </div>
        <p className="text-xs text-slate-400">Equal hours allow starts all day. Running transfers continue after the window closes. The speed limit applies to the whole Aria2 instance.</p>
      </>}
    </div>
  );
}

export function DownloadSettingsPanel() {
  const cache = useQueryClient();
  const settings = useQuery({ queryKey: settingsKey, queryFn: fetchDownloadPolicy });
  const [draft, setDraft] = useState<DownloadPolicy>();
  const save = useMutation({
    mutationFn: saveDownloadPolicy,
    onSuccess: data => { cache.setQueryData(settingsKey, data); setDraft(undefined); },
  });
  const value = draft ?? settings.data;
  return <details className="rounded-xl border border-shelf-border bg-shelf-card p-4 text-sm text-slate-300">
    <summary className="cursor-pointer font-semibold text-white">Download settings</summary>
    {value ? <form className="mt-4 space-y-4" onSubmit={e => { e.preventDefault(); save.mutate(value); }}>
      <fieldset disabled={save.isPending}>
        <PolicyFields full value={value} update={setDraft} />
      </fieldset>
      <button className={button} disabled={save.isPending}>Save defaults</button>
      {save.isSuccess && !draft && <span role="status" className="ml-3 text-emerald-400">Saved</span>}
      {save.isError && <p role="alert">{message(save.error)}</p>}
    </form> : <p>{settings.isError ? "Settings unavailable." : "Loading…"}</p>}
  </details>;
}

export function ReleasePicker({ workId, releases, itemId, hasFiles }: {
  workId: number; releases: SourceRelease[]; itemId: number; hasFiles: boolean;
}) {
  const cache = useQueryClient();
  const settings = useQuery({ queryKey: settingsKey, queryFn: fetchDownloadPolicy });
  const [draft, setDraft] = useState<DownloadPolicy>();
  const value = draft ?? settings.data;
  const preview = useMutation({ mutationFn: selectRelease, retry: false });
  const send = useMutation({
    mutationFn: (now: boolean) => createDownloadTask({
      library_item_id: itemId, selection_mode: value!.mode,
      constraints: qualityFields(value!), request_id: crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-"),
      allow_additional: hasFiles,
    }, now),
    onSuccess: () => cache.invalidateQueries({ queryKey: ["downloads-queue"] }),
  });
  if (!value) return <p>{settings.isError ? "Download settings unavailable." : "Loading…"}</p>;
  const selected = releases.find(r => r.id === preview.data?.release_id);
  const queue = (now: boolean) => {
    if (!hasFiles || window.confirm("Download another version of this film?")) send.mutate(now);
  };
  return <section className="space-y-3 rounded-xl border border-shelf-border bg-shelf-card p-4 text-sm text-slate-300">
    <h2 className="font-semibold text-white">Download this film</h2>
    <fieldset className="space-y-3" disabled={send.isPending || preview.isPending}>
      <PolicyFields full={false} value={value} update={next => {
        setDraft(next); preview.reset(); send.reset();
      }} />
      {value.mode === "manual" ? <p>Find releases on Zarfilm and choose a version below.</p> :
        <div className="flex flex-wrap gap-2">
          <button className={button} disabled={send.isSuccess} onClick={() => queue(true)}>Download now</button>
          <button className={button} disabled={send.isSuccess || !value.night_enabled}
            onClick={() => queue(false)}>Download tonight</button>
          {!!releases.length && <button className="px-3 text-shelf-amber"
            onClick={() => preview.mutate({work_id: workId, mode: value.mode === "auto" ? "auto" : "smart", ...qualityFields(value)})}>
            Preview selection
          </button>}
        </div>}
    </fieldset>
    {preview.data && selected && <button className="block text-left" onClick={() =>
      document.getElementById("release-" + selected.id)?.focus()}>
      {preview.data.fallback ? "Auto fallback" : preview.data.method} · {selected.quality_label} · {preview.data.reason}
    </button>}
    {send.data && <p role="status">#{send.data.id} · {send.data.schedule} · {send.data.status}</p>}
    {(send.error || preview.error) && <p role="alert">{message(send.error || preview.error)}</p>}
  </section>;
}
