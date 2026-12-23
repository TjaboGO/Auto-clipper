// Colour looks (Färg): warm, cool, vivid, film, matte, black and white.
// Each is one colour matrix with an offset, worked out here once and used
// two ways: as ffmpeg filters for the render, and on the preview's pixels,
// so both show the same colours. Plain functions, no Node.

export type ColorLook = 'none' | 'warm' | 'cool' | 'vivid' | 'film' | 'matte' | 'bw';

export const COLOR_LOOKS: { id: ColorLook; label: string }[] = [
  { id: 'none', label: 'Ingen' },
  { id: 'warm', label: 'Varm' },
  { id: 'cool', label: 'Kall' },
  { id: 'vivid', label: 'Livlig' },
  { id: 'film', label: 'Filmisk' },
  { id: 'matte', label: 'Matt' },
  { id: 'bw', label: 'Svartvit' },
];

/** x -> m x + o, on colours from 0 to 1 (m is 3x3, row by row). */
interface Affine {
  m: number[];
  o: number[];
}

const IDENTITY: Affine = { m: [1, 0, 0, 0, 1, 0, 0, 0, 1], o: [0, 0, 0] };

/** `a`, then `b`. */
function then(a: Affine, b: Affine): Affine {
  const m: number[] = [];
  const o: number[] = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) m.push(b.m[r * 3] * a.m[c] + b.m[r * 3 + 1] * a.m[3 + c] + b.m[r * 3 + 2] * a.m[6 + c]);
    o.push(b.m[r * 3] * a.o[0] + b.m[r * 3 + 1] * a.o[1] + b.m[r * 3 + 2] * a.o[2] + b.o[r]);
  }
  return { m, o };
}

const gains = (r: number, g: number, b: number): Affine => ({ m: [r, 0, 0, 0, g, 0, 0, 0, b], o: [0, 0, 0] });

/** The same matrix as CSS saturate() (0 = grey, 1 = as it is). */
function saturate(s: number): Affine {
  return {
    m: [
      0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s,
      0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s,
      0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s,
    ],
    o: [0, 0, 0],
  };
}

/** The same as CSS contrast(): around the middle grey. */
const contrast = (c: number): Affine => ({ m: [c, 0, 0, 0, c, 0, 0, 0, c], o: [0.5 - 0.5 * c, 0.5 - 0.5 * c, 0.5 - 0.5 * c] });

/** Blacks lifted to `v` (a faded, matte look). */
const lift = (v: number): Affine => ({ m: [1 - v, 0, 0, 0, 1 - v, 0, 0, 0, 1 - v], o: [v, v, v] });

const chain = (...steps: Affine[]): Affine => steps.reduce(then, IDENTITY);

const MATRICES: Record<Exclude<ColorLook, 'none'>, Affine> = {
  warm: chain(gains(1.08, 1.0, 0.86), saturate(1.1), contrast(1.05)),
  cool: chain(gains(0.92, 1.0, 1.1), saturate(0.95), contrast(1.05)),
  vivid: chain(saturate(1.35), contrast(1.08)),
  film: chain(saturate(0.85), gains(1.03, 1.0, 0.94), contrast(1.12), lift(0.03)),
  matte: chain(saturate(0.9), contrast(0.88), lift(0.05)),
  bw: chain(saturate(0), contrast(1.15)),
};

/** How dark the corners get (0 = not at all). Only the film look has a vignette. */
export function colorVignette(look: ColorLook | undefined): number {
  return look === 'film' ? 0.35 : 0;
}

export function colorMatrix(look: ColorLook | undefined): Affine | null {
  return look && look !== 'none' ? MATRICES[look] ?? null : null;
}

const r4 = (v: number) => String(Math.round(v * 10000) / 10000);

/**
 * The look as ffmpeg filters, or null for none. In 16 bits, and at half
 * value through the matrix, so nothing bright is clipped half way: the
 * result is the same as the preview's to within a level.
 */
export function colorFilter(look: ColorLook | undefined): string | null {
  const a = colorMatrix(look);
  if (!a) return null;
  const [rr, rg, rb, gr, gg, gb, br, bg, bb] = a.m.map(r4);
  const off = a.o.map((v) => r4(v * 65535));
  const back = (i: number) => `'clip(val*2+${off[i]},0,65535)'`;
  let filter =
    `format=rgb48le,lutrgb=r=val/2:g=val/2:b=val/2,` +
    `colorchannelmixer=rr=${rr}:rg=${rg}:rb=${rb}:gr=${gr}:gg=${gg}:gb=${gb}:br=${br}:bg=${bg}:bb=${bb},` +
    `lutrgb=r=${back(0)}:g=${back(1)}:b=${back(2)},format=rgb24`;
  // ffmpeg's vignette angle: the preview draws the same falloff.
  if (colorVignette(look) > 0) filter += `,vignette=angle=${r4(VIGNETTE_ANGLE)}`;
  return filter;
}

export const VIGNETTE_ANGLE = Math.PI / 5;

/** How bright the picture is at `t` (0 = middle, 1 = corner) with a vignette: ffmpeg's curve. */
export function vignetteBrightness(t: number): number {
  return Math.cos(VIGNETTE_ANGLE * t) ** 4;
}

/**
 * Colour RGBA pixels in place with the look (the preview's version of the
 * render's filter). Uint8ClampedArray rounds and clamps by itself.
 */
export function gradePixels(data: Uint8ClampedArray, look: ColorLook | undefined): void {
  const a = colorMatrix(look);
  if (!a) return;
  const [rr, rg, rb, gr, gg, gb, br, bg, bb] = a.m;
  const [or, og, ob] = a.o.map((v) => v * 255);
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    data[i] = rr * r + rg * g + rb * b + or;
    data[i + 1] = gr * r + gg * g + gb * b + og;
    data[i + 2] = br * r + bg * g + bb * b + ob;
  }
}

/** Apply the look to one colour (0-255 each), like the render does: for tests and samples. */
export function applyColor(look: ColorLook | undefined, rgb: [number, number, number]): [number, number, number] {
  const a = colorMatrix(look);
  if (!a) return rgb;
  const x = rgb.map((v) => v / 255);
  return [0, 1, 2].map((r) =>
    Math.round(255 * Math.min(1, Math.max(0, a.m[r * 3] * x[0] + a.m[r * 3 + 1] * x[1] + a.m[r * 3 + 2] * x[2] + a.o[r]))),
  ) as [number, number, number];
}
