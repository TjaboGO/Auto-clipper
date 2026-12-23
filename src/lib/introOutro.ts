// Intro and outro: your own videos joined before and after a rendered clip.
// Each is fitted into the clip's frame (black around it if the shape
// differs, so a logo is never cut off), at the clip's frame rate, with its
// sound (or silence).
import { run } from './exec';

export interface JoinPart {
  path: string;
  /** Seconds. */
  duration: number;
  hasAudio: boolean;
}

/** The filtergraph joining the parts (inputs 0..n-1) into [vout] and [aout]. */
export function joinGraph(parts: Pick<JoinPart, 'duration' | 'hasAudio'>[], w: number, h: number, rate: string): string {
  const chains = parts.map((p, i) => {
    const video =
      `[${i}:v]scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:black,` +
      `setsar=1,fps=${rate},format=yuv420p[v${i}]`;
    // Silence for a part without sound, as long as the part.
    const audio = p.hasAudio
      ? `[${i}:a]aresample=48000,aformat=channel_layouts=stereo[a${i}]`
      : `anullsrc=r=48000:cl=stereo,atrim=end=${Math.round(p.duration * 1000) / 1000}[a${i}]`;
    return `${video};${audio}`;
  });
  const pads = parts.map((_, i) => `[v${i}][a${i}]`).join('');
  return `${chains.join(';')};${pads}concat=n=${parts.length}:v=1:a=1[vout][aout]`;
}

/** Join the parts into one video. */
export async function joinVideos(parts: JoinPart[], outPath: string, opts: { width: number; height: number; rate: string; master?: boolean }): Promise<void> {
  const total = parts.reduce((sum, p) => sum + p.duration, 0);
  await run(
    'ffmpeg',
    [
      '-v', 'error', '-y',
      ...parts.flatMap((p) => ['-i', p.path]),
      '-filter_complex', joinGraph(parts, opts.width, opts.height, opts.rate),
      '-map', '[vout]', '-map', '[aout]',
      '-c:v', 'libx264', '-preset', opts.master ? 'fast' : 'veryfast', '-crf', opts.master ? '17' : '21', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', opts.master ? '192k' : '128k', '-ar', '48000', '-ac', '2',
      '-movflags', '+faststart',
      outPath,
    ],
    {},
    Math.max(600, 20 * total) * 1000,
  );
}
