'use client';

import { useTr, type Tr } from '@/components/i18n';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { JobProgress } from '@/components/JobProgress';
import { ClipCard } from '@/components/ClipCard';
import { SearchMore } from '@/components/SearchMore';
import { Chapters } from '@/components/Chapters';
import { ScheduleAll } from '@/components/ScheduleAll';
import { captionPreset } from '@/lib/edit/presets';
import { clipLength, formatClock, isTemplateChoice, type JobOptions } from '@/lib/jobOptions';
import { captionLanguage } from '@/lib/edit/translation';
import { builtInLook } from '@/lib/edit/looks';
import type { Chapter, ClipPosts, ClipScores, TiktokUpload, YoutubeUpload } from '@/lib/types';

interface Clip {
  id: string;
  filename: string;
  title: string;
  caption: string;
  hashtags: string[];
  viralityScore: number;
  scores?: ClipScores;
  reason?: string;
  start: number;
  durationSec: number;
  version?: number;
  editable?: boolean;
  renderState?: { status: 'queued' | 'rendering' | 'error'; error?: string };
  youtube?: YoutubeUpload;
  tiktok?: TiktokUpload;
  posts?: ClipPosts;
}

interface JobData {
  id: string;
  status: string;
  progress: { step: string; message: string; at: string }[];
  clips?: Clip[];
  suggestions?: unknown[];
  error?: string;
  clipCount: number;
  source: { type: string; originalName?: string; url?: string; title?: string };
  sourceAvailable?: boolean;
  sourceRetentionDays?: number;
  options?: JobOptions;
  canSearch?: boolean;
  watched?: boolean;
  finishedAt?: string;
  lastSearch?: { topic: string; at: string; added: number; message: string };
  hasTranscript?: boolean;
  sourceDurationSec?: number;
  chapters?: { items: Chapter[]; at: string };
}

/** What was chosen for the job (and whether Gemini watched it), as short labels. */
function optionLabels(tr: Tr, options?: JobOptions, watched?: boolean): string[] {
  if (!options) return watched ? [tr('Tittade på bilden')] : [];
  return [
    watched ? tr('Tittade på bilden') : '',
    options.topic ? tr('Om: {0}', options.topic) : '',
    options.clipLength === 'auto' ? '' : tr(clipLength(options.clipLength).hint),
    options.aspect,
    options.captionPreset === 'mine'
      ? tr('Min stil')
      : isTemplateChoice(options.captionPreset)
        ? tr('Mall')
        : tr(builtInLook(options.captionPreset)?.name ?? captionPreset(options.captionPreset).label),
    options.keywords ? tr('Nyckelord') : '',
    options.fillers ? tr('Utan utfyllnadsord') : '',
    options.pauses ? tr('Utan pauser') : '',
    options.emojis ? tr('Emojis') : '',
    options.zoom && options.zoom !== 'off' ? tr('Zoom') : '',
    options.music ? tr('Musik') : '',
    options.broll ? 'B-roll' : '',
    options.translate ? tr('Texter på {0}', tr(captionLanguage(options.translate)?.label ?? options.translate).toLowerCase()) : '',
    options.range ? tr('Del {0}-{1}', formatClock(options.range.start), formatClock(options.range.end)) : '',
  ].filter(Boolean);
}

/** A clip is being rendered again or uploaded: keep the page up to date. */
type ClipSort = 'score' | 'time' | 'short' | 'long';

const SORTS: Record<ClipSort, string> = {
  score: 'Bäst först',
  time: 'I videons ordning',
  short: 'Kortast först',
  long: 'Längst först',
};

function sortClips(clips: Clip[], sort: ClipSort): Clip[] {
  const by: Record<ClipSort, (a: Clip, b: Clip) => number> = {
    score: (a, b) => b.viralityScore - a.viralityScore,
    time: (a, b) => a.start - b.start,
    short: (a, b) => a.durationSec - b.durationSec,
    long: (a, b) => b.durationSec - a.durationSec,
  };
  return [...clips].sort(by[sort]);
}

const rendering = (job: JobData) =>
  job.clips?.some(
    (c) =>
      (c.renderState && c.renderState.status !== 'error') ||
      c.youtube?.status === 'queued' ||
      c.youtube?.status === 'uploading' ||
      c.tiktok?.status === 'queued' ||
      c.tiktok?.status === 'uploading',
  ) ?? false;

export default function JobPage() {
  const tr = useTr();
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [job, setJob] = useState<JobData | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // Bumped to start polling again (after starting a search for more clips).
  const [pollKey, setPollKey] = useState(0);
  const [sort, setSort] = useState<ClipSort>('score');

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;

    async function poll() {
      try {
        const res = await fetch(`/api/jobs/${id}`, { cache: 'no-store' });
        if (res.status === 404) {
          if (!cancelled) setNotFound(true);
          return;
        }
        const data = await res.json();
        if (cancelled) return;
        setJob(data.job);
        // Keep polling while the job runs, or while a clip is rendered again.
        if ((data.job.status !== 'done' && data.job.status !== 'error') || rendering(data.job)) {
          timer = setTimeout(poll, 2500);
        }
      } catch {
        if (!cancelled) timer = setTimeout(poll, 4000);
      }
    }

    poll();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [id, pollKey]);

  if (notFound) {
    return (
      <main className="max-w-xl mx-auto px-4 py-24 text-center">
        <p className="text-gray-400">{tr('Det här jobbet hittades inte.')}</p>
        <Link href="/" className="text-accent-400 text-sm mt-4 inline-block">{tr('← Tillbaka')}</Link>
      </main>
    );
  }

  if (!job) {
    return <main className="max-w-xl mx-auto px-4 py-24 text-center text-gray-400">{tr('Laddar ...')}</main>;
  }

  const isDone = job.status === 'done';
  const isError = job.status === 'error';
  const clips = job.clips ?? [];
  const planned = job.suggestions?.length;
  // A search for more clips in a job that already finished.
  const searching = !!job.finishedAt && !isDone && !isError;
  const labels = optionLabels(tr, job.options, job.watched);

  async function deleteJob() {
    if (!window.confirm(tr('Ta bort jobbet med alla klipp och källvideon? Det går inte att ångra.'))) return;
    setDeleting(true);
    const res = await fetch(`/api/jobs/${id}`, { method: 'DELETE' });
    if (res.ok) {
      router.push('/');
    } else {
      setDeleting(false);
      const body = await res.json().catch(() => ({}));
      window.alert(body.error ?? tr('Kunde inte ta bort jobbet.'));
    }
  }

  return (
    <main className="max-w-5xl mx-auto px-4 py-12 md:py-16">
      <Link href="/" className="text-sm text-gray-400 hover:text-white">{tr('← Ny video')}</Link>

      <p className="text-sm text-gray-400 mt-4 truncate">
        {job.source.type === 'upload' ? (
          job.source.originalName
        ) : (
          <a href={job.source.url} target="_blank" rel="noreferrer" className="hover:text-white">
            {job.source.title ?? job.source.url}
          </a>
        )}
      </p>
      <h1 className={`text-2xl font-bold mt-1 ${labels.length ? 'mb-3' : 'mb-8'}`}>
        {isDone
          ? tr('{0} klipp klara', clips.length)
          : isError
            ? tr('Något gick fel')
            : searching
              ? tr('Letar efter fler klipp ...')
              : clips.length > 0 && planned
                ? tr('Skapar dina klipp ... ({0} av {1} klara)', clips.length, planned)
                : tr('Skapar dina klipp ...')}
      </h1>
      {labels.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-8">
          {labels.map((label) => (
            <span key={label} className="text-xs rounded-full bg-base-800 text-gray-300 px-2.5 py-1">
              {label}
            </span>
          ))}
        </div>
      )}

      {isDone && job.lastSearch && (
        <p className={`mb-6 rounded-lg px-4 py-2 text-sm ${job.lastSearch.added > 0 ? 'bg-accent-500/15 text-accent-300' : 'bg-base-800 text-gray-300'}`}>
          {tr(job.lastSearch.message)}
        </p>
      )}

      {!isDone && <JobProgress steps={job.progress} isError={isError} error={job.error} />}

      {isDone && clips.length > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <a
            href={`/api/jobs/${job.id}/zip`}
            className="rounded-lg bg-accent-500 hover:bg-accent-400 px-4 py-2 text-sm font-semibold"
          >{tr('Ladda ner alla klipp (ZIP)')}</a>
          <span className="text-xs text-gray-500 mr-auto">{tr('Med undertexter (.srt) och en fil med bildtexter och hashtags.')}</span>
          <ScheduleAll jobId={job.id} clips={clips} onStarted={() => setPollKey((k) => k + 1)} />
        </div>
      )}

      {clips.length > 1 && (
        <div className="flex justify-end mt-8 -mb-4">
          <label className="text-xs text-gray-400 flex items-center gap-2">{tr('Sortera')}<select
              value={sort}
              onChange={(e) => setSort(e.target.value as ClipSort)}
              className="rounded-md bg-base-800 px-2 py-1 text-sm text-gray-200"
            >
              {(Object.keys(SORTS) as ClipSort[]).map((key) => (
                <option key={key} value={key}>
                  {tr(SORTS[key])}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {clips.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 mt-8">
          {sortClips(clips, sort).map((clip) => (
            <ClipCard key={clip.id} jobId={job.id} clip={clip} onChange={() => setPollKey((k) => k + 1)} />
          ))}
        </div>
      )}

      {isDone && clips.length === 0 && (
        <p className="text-gray-400 mt-8">{tr('Inga klipp kunde skapas från den här videon.')}</p>
      )}

      {isDone && job.hasTranscript && (job.sourceDurationSec ?? 0) >= 60 && (
        <div className="mt-10">
          <Chapters jobId={job.id} duration={job.sourceDurationSec ?? 0} saved={job.chapters} />
        </div>
      )}

      {isDone && job.canSearch && (
        <SearchMore
          jobId={job.id}
          defaultLength={job.options?.clipLength ?? 'auto'}
          canWatch={!job.watched}
          onStarted={() => setPollKey((k) => k + 1)}
        />
      )}

      {(isDone || isError) && (
        <div className="mt-10 flex flex-wrap items-center justify-between gap-3 text-xs text-gray-500">
          <p>
            {job.sourceAvailable && clips.length > 0
              ? tr('Källvideon sparas i {0} dagar efter senaste ändringen, så klippen går att redigera.', job.sourceRetentionDays ?? 7)
              : clips.length > 0
                ? tr('Källvideon är borttagen, så klippen kan inte redigeras längre.')
                : ''}
          </p>
          <button
            type="button"
            onClick={deleteJob}
            disabled={deleting || rendering(job)}
            className="rounded-lg border border-red-500/30 px-3 py-1.5 text-red-300 hover:bg-red-500/10 disabled:opacity-40"
          >
            {deleting ? tr('Tar bort ...') : tr('Ta bort jobbet')}
          </button>
        </div>
      )}
    </main>
  );
}
