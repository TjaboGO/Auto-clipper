// The two moving transitions at the cuts, "Svep" and "Glitch", worked out
// once for the render (ffmpeg filters) and the preview (canvas), so they
// look the same. Everything is a share of the frame's size. Plain
// functions, no Node.

/** Svep: the picture slides out to the left just before a cut, and the new one in from the right. */
export const SWIPE = { before: 0.1, after: 0.16, blur: 30 };

/** Glitch: colour channels split apart, and two bands jump sideways. */
export const GLITCH = {
  before: 0.04,
  after: 0.12,
  /** Red goes this far right and blue this far left. */
  shift: 0.02,
  bands: [
    { y: 0.3, h: 0.07, dx: 0.045 },
    { y: 0.62, h: 0.05, dx: -0.05 },
  ],
};

const r = (v: number) => String(Math.round(v * 1000) / 1000);

/**
 * Where the picture sits during a swipe: a share of the frame's width, from
 * -1 (out to the left) to 1 (still out to the right), 0 when no swipe.
 */
export function swipeOffset(cuts: number[], t: number): number {
  let offset = 0;
  for (const c of cuts) {
    if (t >= c - SWIPE.before && t < c) offset -= ((t - (c - SWIPE.before)) / SWIPE.before) ** 2;
    else if (t >= c && t < c + SWIPE.after) offset += (1 - (t - c) / SWIPE.after) ** 2;
  }
  return Math.max(-1, Math.min(1, offset));
}

export function glitchActive(cuts: number[], t: number): boolean {
  return cuts.some((c) => t >= c - GLITCH.before && t <= c + GLITCH.after);
}

/** The times when something is on, as an ffmpeg enable expression. */
function windows(cuts: number[], before: number, after: number): string {
  return cuts.map((c) => `between(t,${r(Math.max(0, c - before))},${r(c + after)})`).join('+');
}

/**
 * The swipe as ffmpeg filters on a `w` x `h` picture: the picture on a
 * black strip three widths wide, cut out where it should be, with a
 * sideways blur while it moves.
 */
export function swipeFilter(cuts: number[], w: number, h: number): string {
  const offset = cuts
    .map((c) => {
      const out = r(Math.max(0, c - SWIPE.before));
      return (
        `-gte(t,${out})*lt(t,${r(c)})*pow((t-${out})/${r(SWIPE.before)},2)` +
        `+gte(t,${r(c)})*lt(t,${r(c + SWIPE.after)})*pow(1-(t-${r(c)})/${r(SWIPE.after)},2)`
      );
    })
    .join('+');
  return (
    `pad=w=${w * 3}:h=${h}:x=${w}:y=0:color=black,` +
    `crop=w=${w}:h=${h}:x='${w}*(1-max(-1,min(1,${offset})))':y=0,` +
    `avgblur=sizeX=${SWIPE.blur}:sizeY=1:enable='${windows(cuts, SWIPE.before * 0.6, SWIPE.after * 0.5)}'`
  );
}

const even = (v: number) => Math.max(2, Math.floor(v / 2) * 2);

/** The glitch as ffmpeg filters (continues the current chain, leaves it open). */
export function glitchChain(cuts: number[], w: number, h: number): string {
  const enable = windows(cuts, GLITCH.before, GLITCH.after);
  const shift = Math.round(GLITCH.shift * w);
  const names = GLITCH.bands.map((_, i) => `[gl${i}]`);
  let graph = `rgbashift=rh=${shift}:bh=${-shift}:enable='${enable}',split=${GLITCH.bands.length + 1}[glbase]${names.join('')}`;
  GLITCH.bands.forEach((band, i) => {
    graph += `;[gl${i}]crop=${w}:${even(h * band.h)}:0:${even(h * band.y)}[gls${i}]`;
  });
  let current = 'glbase';
  GLITCH.bands.forEach((band, i) => {
    const next = `gla${i}`;
    graph +=
      `;[${current}][gls${i}]overlay=x=${Math.round(band.dx * w)}:y=${even(h * band.y)}:enable='${enable}'` +
      (i < GLITCH.bands.length - 1 ? `[${next}]` : '');
    current = next;
  });
  return graph;
}

/** The glitch on RGBA pixels, like the ffmpeg filters: channel split, then the bands. */
export function glitchPixels(data: Uint8ClampedArray, width: number, height: number): void {
  const shift = Math.round(GLITCH.shift * width);
  const source = data.slice();
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const i = (row + x) * 4;
      data[i] = source[(row + Math.max(0, x - shift)) * 4];
      data[i + 2] = source[(row + Math.min(width - 1, x + shift)) * 4 + 2];
    }
  }
  const shifted = data.slice();
  for (const band of GLITCH.bands) {
    const dx = Math.round(band.dx * width);
    const top = even(height * band.y);
    const bottom = Math.min(height, top + even(height * band.h));
    for (let y = top; y < bottom; y++) {
      for (let x = Math.max(0, dx); x < Math.min(width, width + dx); x++) {
        const to = (y * width + x) * 4;
        const from = (y * width + x - dx) * 4;
        data[to] = shifted[from];
        data[to + 1] = shifted[from + 1];
        data[to + 2] = shifted[from + 2];
      }
    }
  }
}
