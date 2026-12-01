export interface PosterColour {
  hue: number;
  strength: number;
}

/** Find the largest family of coloured pixels, weighting stronger inks over shadows. */
export function dominantPosterColour(pixels: Uint8ClampedArray): PosterColour {
  const bins = Array.from({ length: 24 }, () => ({
    weight: 0,
    chroma: 0,
    count: 0,
  }));
  let coloured = 0;
  let opaque = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) continue;
    opaque++;
    const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]];
    const high = Math.max(r, g, b);
    const low = Math.min(r, g, b);
    const chroma = high - low;
    if (high < 28 || low > 232 || chroma < 18) continue;
    const sector =
      high === r
        ? (g - b) / chroma
        : high === g
          ? (b - r) / chroma + 2
          : (r - g) / chroma + 4;
    const index = Math.round(((sector + 6) % 6) * 4) % 24;
    const bin = bins[index];
    bin.weight += Math.sqrt(chroma / 255);
    bin.chroma += chroma;
    bin.count++;
    coloured++;
  }
  if (coloured < opaque * 0.025 || !coloured) return { hue: 0, strength: 0 };

  // Neighbouring bins share votes so that hues across the red boundary stay together.
  const scores = bins.map(
    (bin, i) =>
      bin.weight +
      0.5 * (bins[(i + 23) % 24].weight + bins[(i + 1) % 24].weight),
  );
  const peak = scores.indexOf(Math.max(...scores));
  const family = [bins[(peak + 23) % 24], bins[peak], bins[(peak + 1) % 24]];
  const chroma = family.reduce((sum, bin) => sum + bin.chroma, 0);
  const count = family.reduce((sum, bin) => sum + bin.count, 0);
  const strength =
    Math.min(1, chroma / count / 100) * Math.min(1, coloured / (opaque * 0.18));
  return { hue: peak * 15, strength: Number(strength.toFixed(2)) };
}
