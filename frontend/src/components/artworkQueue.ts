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

// A cursor keeps pause/resume constant-space, even for large archives.
export async function processArtwork(
  batch: Artwork[],
  stopped: () => boolean,
  process: (item: Artwork, index: number) => Promise<void>,
  start = 0,
) {
  let index = start;
  while (index < batch.length && !stopped()) {
    await process(batch[index], index);
    index++;
  }
  return index;
}
