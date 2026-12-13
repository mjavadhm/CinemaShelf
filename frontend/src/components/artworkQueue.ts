export type Artwork = {
  kind: string;
  item_id: number;
  title: string;
  ready: boolean;
};

export function planArtwork(items: Artwork[], kind: string, limit: number) {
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

export async function processArtwork(
  batch: Artwork[],
  stopped: () => boolean,
  process: (item: Artwork, pending: Artwork[]) => Promise<void>,
) {
  for (const [index, item] of batch.entries()) {
    if (stopped()) break;
    await process(item, batch.slice(index + 1));
  }
}
