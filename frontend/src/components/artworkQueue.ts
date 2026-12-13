export type Artwork = {
  kind: string;
  item_id: number;
  title: string;
  ready: boolean;
};

export function planArtwork(items: Artwork[], kind: string, limit?: number) {
  const selected = items.filter(item => kind === "All" || item.kind === kind);
  const missing = selected.filter(item => !item.ready);
  const ready = selected.length - missing.length;
  return {
    total: selected.length,
    ready,
    percent: selected.length ? Math.floor(100 * ready / selected.length) : 0,
    queue: missing.slice(0, limit),
  };
}

export const categories = [
  ["Poster", "Main posters"],
  ["Backdrop", "Backdrops"],
  ["Portrait", "People"],
  ["Season", "Season posters"],
  ["Episode", "Episode stills"],
] as const;

export function planArchive(items: Artwork[]) {
  const groups = categories.map(([kind, label]) => ({
    ...planArtwork(items, kind), kind, label,
  }));
  return {
    groups,
    total: items.length,
    queue: groups.flatMap(group => group.queue),
  };
}

export type Transfer = Artwork & { path: string };

export function applyReady(items: Artwork[], completed: Transfer[]) {
  const keys = new Set(completed.map(item => item.kind + item.item_id));
  return items.map(item => !item.ready && keys.has(item.kind + item.item_id)
    ? { ...item, ready: true } : item);
}

export function remainingTime(seconds: number | null) {
  if (seconds === null) return "Estimating…";
  if (seconds < 60) return `${seconds}s`;
  return `${Math.floor(seconds / 3600)}h ${Math.floor(seconds / 60) % 60}m`;
}
