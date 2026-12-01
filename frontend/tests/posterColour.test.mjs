import assert from "node:assert/strict";
import test from "node:test";
import { dominantPosterColour } from "../src/theme/posterColour.ts";

function colourOf(...swatches) {
  const values = [];
  for (const [count, r, g, b, alpha = 255] of swatches) {
    for (let i = 0; i < count; i++) values.push(r, g, b, alpha);
  }
  return dominantPosterColour(Uint8ClampedArray.from(values));
}

test("a blue poster keeps its hue through black margins and white lettering", () => {
  const colour = colourOf([60, 16, 57, 178], [30, 0, 0, 0], [10, 255, 255, 255]);
  assert.equal(colour.hue, 225);
  assert.equal(colour.strength, 1);
});

test("small coloured marks do not tint a monochrome poster", () => {
  assert.deepEqual(colourOf([99, 85, 85, 85], [1, 200, 15, 15]), { hue: 0, strength: 0 });
  assert.equal(colourOf([50, 0, 0, 255, 0]).strength, 0);
});

test("nearby reds on both sides of the hue boundary form one family", () => {
  const colour = colourOf([40, 220, 4, 38], [40, 220, 30, 4], [20, 33, 155, 44]);
  assert.equal(colour.hue, 0);
});
