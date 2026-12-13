import assert from "node:assert/strict";
import test from "node:test";
import { planArtwork, planArchive, processArtwork } from "../src/components/artworkQueue.ts";
import { getTmdbImageUrl } from "../src/types/api.ts";

test("all artwork including placeholders is local", () => {
  for (const source of [null, "/a.jpg", "https://example.com/image.jpg"]) {
    assert.ok(getTmdbImageUrl(source).startsWith("/api/metadata/artwork?"));
  }
  assert.match(getTmdbImageUrl("/a.jpg", "w185"), /thumb=true/);
});

test("plan counts only complete images and caps manual batches", () => {
  const items = Array.from({length: 21}, (_, i) => ({
    kind: i < 20 ? "Poster" : "Portrait", item_id: i, ready: i < 5,
  }));
  const plan = planArtwork(items, "Poster", 10);
  assert.equal(plan.percent, 25);
  assert.equal(plan.queue.length, 10);
  assert.equal(plan.queue[0].item_id, 5);
  assert.equal(planArtwork(items, "Portrait", 10).total, 1);
  assert.equal(planArtwork([], "All", 10).percent, 0);
});

test("pause waits for the current request and leaves the rest for manual resume", async () => {
  const started = [];
  let paused = false;
  const batch = [1, 2, 3];
  const cursor = await processArtwork(batch, () => paused, async item => {
    started.push(item);
    await Promise.resolve();
    paused = true;
  });
  assert.deepEqual(started, [1]);
  assert.equal(cursor, 1);
  await processArtwork(batch, () => false, async item => started.push(item), cursor);
  assert.deepEqual(started, [1, 2, 3]);
});

test("one action covers 7,168 missing images with no duplicates or concurrency", async () => {
  const kinds = ["Portrait", "Backdrop", "Poster", "Season", "Episode"];
  const items = Array.from({ length: 7173 }, (_, item_id) => ({
    kind: kinds[item_id % 5], item_id, title: String(item_id), ready: item_id < 5,
  }));
  const { groups, queue } = planArchive(items);
  assert.equal(groups.length, 5);
  assert.equal(queue.length, 7168);
  assert.equal(queue[0].kind, "Poster");
  assert.equal(planArtwork(items, "All", 1500).queue.length, 1500);
  for (const group of groups) {
    assert.equal(group.ready, 1);
    assert.ok(group.queue.length > 100);
    assert.ok(group.queue.every(item => item.kind === group.kind && !item.ready));
  }
  let active = 0;
  const seen = new Set();
  const process = async item => {
    assert.equal(++active, 1);
    await Promise.resolve();
    seen.add(item.item_id);
    active--;
  };
  const cursor = await processArtwork(queue, () => seen.size === 3001, process);
  assert.equal(cursor, 3001);
  assert.equal(await processArtwork(queue, () => false, process, cursor), 7168);
  assert.equal(seen.size, 7168);
});
