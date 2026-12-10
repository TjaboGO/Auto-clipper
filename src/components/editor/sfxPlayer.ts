// Plays the sound effects in the editor's preview: the app's own sound
// files, decoded once, started with Web Audio so they land on time.
import { SFX_SOUNDS, type SfxSound } from '@/lib/edit/sfx';

let context: AudioContext | null = null;
const buffers = new Map<SfxSound, Promise<AudioBuffer | null>>();

function audioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!context) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    context = new Ctor();
  }
  return context;
}

function load(sound: SfxSound): Promise<AudioBuffer | null> {
  let buffer = buffers.get(sound);
  if (!buffer) {
    const file = SFX_SOUNDS.find((s) => s.id === sound)?.file;
    const ctx = audioContext();
    buffer =
      file && ctx
        ? fetch(`/api/sfx/${file}`)
            .then((res) => res.arrayBuffer())
            .then((data) => ctx.decodeAudioData(data))
            .catch(() => null)
        : Promise.resolve(null);
    buffers.set(sound, buffer);
  }
  return buffer;
}

/** Load the sounds ahead of time, so the first one isn't late. */
export function preloadSfx(sounds: SfxSound[]): void {
  for (const sound of sounds) void load(sound);
}

/** Play a sound now, `offset` seconds into it (when the preview passed its start a little late). */
export async function playSfx(sound: SfxSound, volume: number, offset = 0): Promise<void> {
  const ctx = audioContext();
  const buffer = await load(sound);
  if (!ctx || !buffer) return;
  if (ctx.state === 'suspended') await ctx.resume().catch(() => undefined);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const gain = ctx.createGain();
  gain.gain.value = volume;
  source.connect(gain).connect(ctx.destination);
  source.start(0, Math.min(Math.max(0, offset), buffer.duration));
}
