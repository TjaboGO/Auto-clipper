// Getting the clips out: subtitle files per clip, and one ZIP with every
// clip, its subtitles and a text file with the titles, captions and
// hashtags to post with.
import { translator, type Lang, type Tr } from './i18n';
import fs from 'fs';
import path from 'path';
import { readClipEdit, readEditorData, readRenderedEdit } from './editor';
import { jobOutputDir } from './paths';
import { buildSrt, buildVtt, shiftCues, subtitleCues } from './edit/subtitles';
import { jobStore } from './jobStore';
import { captionWords, keptRanges, outputDuration } from './edit/timeline';
import { captionLanguage } from './edit/translation';
import { safeFileName, type ZipEntry } from './zip';
import type { Job, RenderedClip } from './types';

export type SubtitleFormat = 'srt' | 'vtt';

/** The clip's subtitles, matching its current video. Null without editor data (very old jobs). */
export function clipSubtitles(jobId: string, clipId: string, format: SubtitleFormat): string | null {
  const data = readEditorData(jobId, clipId);
  const edit = readRenderedEdit(jobId, clipId) ?? readClipEdit(jobId, clipId);
  if (!data || !edit) return null;
  const kept = keptRanges(edit, data.words);
  if (kept.length === 0) return null;
  const introSec = jobStore.get(jobId)?.clips?.find((c) => c.id === clipId)?.introSec ?? 0;
  const cues = shiftCues(subtitleCues(captionWords(edit, data.words, kept), outputDuration(kept)), introSec);
  return format === 'vtt' ? buildVtt(cues) : buildSrt(cues);
}

/** "01 Title": the clip's number in the job and its title, as a file name. */
export function clipFileBase(clip: RenderedClip, index: number): string {
  return `${String(index + 1).padStart(2, '0')} ${safeFileName(clip.title)}`;
}

function formatSeconds(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Who filmed the clip's stock video (Pexels asks for credit). */
function brollCredits(jobId: string, clipId: string, tr: Tr): string[] {
  const broll = readRenderedEdit(jobId, clipId)?.broll ?? [];
  const people = [...new Map(broll.map((b) => [b.video.authorUrl, b.video])).values()];
  return people.length ? [tr('  B-roll från Pexels: {0}', people.map((v) => `${v.author} (${v.pageUrl})`).join(', '))] : [];
}

/** The text file in the ZIP: what to post with each clip. */
export function clipsSummary(job: Job, lang: Lang = 'sv'): string {
  const tr = translator(lang);
  const title = job.source.type === 'youtube' ? job.source.title || job.source.url : job.source.originalName;
  const lines = [tr('Klipp från: {0}', title ?? ''), ''];
  (job.clips ?? []).forEach((clip, i) => {
    const translation = readRenderedEdit(job.id, clip.id)?.translation;
    const language = captionLanguage(translation?.lang);
    lines.push(
      `${clipFileBase(clip, i)}`,
      tr('  Längd: {0} (från {1} i videon)', formatSeconds(clip.durationSec), formatSeconds(clip.start)),
      tr('  Viralitet: {0}/100', clip.viralityScore) +
        (clip.scores
          ? tr(' (krok {0}, flyt {1}, värde {2}, trend {3})', clip.scores.hook, clip.scores.flow, clip.scores.value, clip.scores.trend)
          : ''),
      ...(language ? [tr('  Texter på: {0}', tr(language.label).toLowerCase())] : []),
      ...brollCredits(job.id, clip.id, tr),
      tr('  Bildtext: {0}', clip.caption),
      `  Hashtags: ${clip.hashtags.map((h) => `#${h.replace(/^#/, '')}`).join(' ')}`,
      tr('  Varför: {0}', clip.reason),
      '',
    );
  });
  return lines.join('\n');
}

/** Everything that goes in the job's ZIP. Clips whose video is missing are left out. */
export function jobZipEntries(job: Job, opts: { subtitles: boolean; lang?: Lang }): ZipEntry[] {
  const outDir = jobOutputDir(job.id);
  const entries: ZipEntry[] = [];
  (job.clips ?? []).forEach((clip, i) => {
    const video = path.join(outDir, path.basename(clip.filename));
    if (!fs.existsSync(video)) return;
    const base = clipFileBase(clip, i);
    entries.push({ name: `${base}.mp4`, path: video });
    if (opts.subtitles) {
      const srt = clipSubtitles(job.id, clip.id, 'srt');
      if (srt) entries.push({ name: `${base}.srt`, data: Buffer.from(srt, 'utf8') });
    }
  });
  entries.push({ name: 'klipp.txt', data: Buffer.from(clipsSummary(job, opts.lang), 'utf8') });
  return entries;
}
