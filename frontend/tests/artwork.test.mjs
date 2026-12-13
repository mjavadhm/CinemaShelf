import assert from "node:assert/strict";
import test from "node:test";
import { planArtwork, processArtwork } from "../src/components/artworkQueue.ts";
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
  let remaining;
  await processArtwork([1, 2, 3], () => paused, async (item, pending) => {
    started.push(item);
    await Promise.resolve();
    paused = true;
    remaining = pending;
  });
  assert.deepEqual(started, [1]);
  assert.deepEqual(remaining, [2, 3]);
  await processArtwork(remaining, () => false, async item => started.push(item));
  assert.deepEqual(started, [1, 2, 3]);
});
