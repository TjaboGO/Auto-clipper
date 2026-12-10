// Sound effects: a whoosh, pop or click at the cuts, a pop when an emoji
// pops up, and a sound when the title comes in. The sounds are the app's
// own (made with ffmpeg by scripts/make_sfx.sh). Plain functions, shared by
// the preview and the render, so both play them at the same moments.
import { cutTimes } from './zoom';
import type { TimeRange } from './types';

export type SfxSound = 'whoosh' | 'pop' | 'click' | 'ding';

export const SFX_SOUNDS: { id: SfxSound; label: string; file: string; lead: number }[] = [
  // `lead`: how long before the moment the sound starts, so it peaks on it.
  { id: 'whoosh', label: 'Whoosh', file: 'whoosh.wav', lead: 0.2 },
  { id: 'pop', label: 'Pop', file: 'pop.wav', lead: 0 },
  { id: 'click', label: 'Klick', file: 'click.wav', lead: 0 },
  { id: 'ding', label: 'Ding', file: 'ding.wav', lead: 0 },
];

export interface SfxSettings {
  /** At every cut (removed words or pauses). */
  cuts: SfxSound | 'none';
  /** A pop when an emoji pops up over the captions. */
  emojis: boolean;
  /** When the title comes in at the start. */
  title: SfxSound | 'none';
  /** 0.1-1. */
  volume: number;
}

export const DEFAULT_SFX: SfxSettings = { cuts: 'none', emojis: false, title: 'none', volume: 0.6 };

/** Sounds closer than this are one sound (a word cut twice in a row shouldn't whoosh twice). */
const MIN_APART = 0.25;
/** At most this many sounds in a clip. */
export const MAX_SFX = 60;

export interface SfxEvent {
  sound: SfxSound;
  /** When the sound file starts, on the finished clip's timeline (0 or later). */
  at: number;
}

export function sfxSound(id: string): (typeof SFX_SOUNDS)[number] | null {
  return SFX_SOUNDS.find((s) => s.id === id) ?? null;
}

/**
 * When each sound plays in the finished clip. `emojiStarts`: when the
 * emojis pop up; `titleShown`: whether the clip has a title.
 */
export function sfxEvents(
  sfx: SfxSettings | undefined,
  kept: TimeRange[],
  emojiStarts: number[],
  titleShown: boolean,
  duration: number,
): SfxEvent[] {
  if (!sfx) return [];
  const moments: { sound: SfxSound; t: number }[] = [];
  if (sfx.title !== 'none' && titleShown) moments.push({ sound: sfx.title, t: 0 });
  if (sfx.cuts !== 'none') for (const t of cutTimes(kept)) moments.push({ sound: sfx.cuts, t });
  if (sfx.emojis) for (const t of emojiStarts) moments.push({ sound: 'pop', t });
  const events: SfxEvent[] = [];
  for (const m of moments.sort((a, b) => a.t - b.t)) {
    if (m.t < 0 || m.t >= duration) continue;
    if (events.some((e) => e.sound === m.sound && Math.abs(e.at + (sfxSound(e.sound)?.lead ?? 0) - m.t) < MIN_APART)) continue;
    events.push({ sound: m.sound, at: Math.max(0, m.t - (sfxSound(m.sound)?.lead ?? 0)) });
    if (events.length >= MAX_SFX) break;
  }
  return events;
}

/** The events grouped by sound (one ffmpeg input each). */
export function sfxBySound(events: SfxEvent[]): { sound: SfxSound; times: number[] }[] {
  const groups = new Map<SfxSound, number[]>();
  for (const e of events) groups.set(e.sound, [...(groups.get(e.sound) ?? []), e.at]);
  return [...groups].map(([sound, times]) => ({ sound, times }));
}
