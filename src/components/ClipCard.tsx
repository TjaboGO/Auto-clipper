'use client';

import { useTr } from '@/components/i18n';
import { useState } from 'react';
import Link from 'next/link';
import { PostTexts } from './PostTexts';
import { ProjectExport } from './ProjectExport';
import { ScoreBadge } from './ScoreBadge';
import { TiktokPublish } from './TiktokPublish';
import { YoutubePublish } from './YoutubePublish';
import type { ClipPosts, ClipScores, TiktokUpload, YoutubeUpload } from '@/lib/types';

interface Clip {
  id: string;
  filename: string;
  title: string;
  caption: string;
  hashtags: string[];
  viralityScore: number;
  scores?: ClipScores;
  reason?: string;
  durationSec: number;
  layout?: string;
  version?: number;
  editable?: boolean;
  renderState?: { status: 'queued' | 'rendering' | 'error'; error?: string };
  youtube?: YoutubeUpload;
  tiktok?: TiktokUpload;
  posts?: ClipPosts;
}

const FORMATS: { id: string; label: string }[] = [
  { id: '9:16', label: '9:16' },
  { id: '1:1', label: '1:1' },
  { id: '4:5', label: '4:5' },
  { id: '16:9', label: '16:9' },
];

export function ClipCard({ jobId, clip, onChange }: { jobId: string; clip: Clip; onChange?: () => void }) {
  const tr = useTr();
  const [copied, setCopied] = useState(false);
  const [formats, setFormats] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  async function copyTo(aspect: string) {
    setCopyError(null);
    try {
      const res = await fetch(`/api/jobs/${jobId}/clips/${clip.id}/duplicate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ aspect }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || tr('Fel {0}', res.status));
      setFormats(false);
      onChange?.();
    } catch (err) {
      setCopyError(err instanceof Error ? err.message : String(err));
    }
  }
  const videoSrc = `/api/clips/${jobId}/${clip.filename}`;
  const thumbSrc = `/api/clips/${jobId}/${clip.filename.replace(/\.mp4$/, '.jpg')}`;
  const fullCaption = `${clip.caption}\n\n${clip.hashtags.map((h) => `#${h}`).join(' ')}`;
  const busy = clip.renderState && clip.renderState.status !== 'error';

  function copyCaption() {
    navigator.clipboard.writeText(fullCaption).then(
      () => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      },
      (err) => console.error(tr('Kunde inte kopiera texten:'), err),
    );
  }

  return (
    <div className="bg-base-900 rounded-xl2 overflow-hidden flex flex-col">
      <div className="relative bg-black">
        <video
          key={clip.filename}
          src={videoSrc}
          poster={thumbSrc}
          controls
          playsInline
          preload="metadata"
          className="w-full aspect-[9/16] object-contain"
        />
        {busy && (
          <div className="absolute inset-0 bg-black/60 flex flex-col items-center justify-center gap-2 text-sm">
            <span className="h-6 w-6 rounded-full border-2 border-accent-400 border-t-transparent animate-spin" />
            {clip.renderState?.status === 'queued' ? tr('I kö för rendering ...') : tr('Renderar den nya versionen ...')}
          </div>
        )}
      </div>
      <div className="p-4 flex-1 flex flex-col gap-3">
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-semibold text-sm leading-snug">{clip.title}</h3>
          <ScoreBadge score={clip.viralityScore} scores={clip.scores} reason={clip.reason} />
        </div>
        {(clip.version ?? 1) > 1 && <p className="text-xs text-gray-500">{tr('Redigerad version')}</p>}
        {clip.renderState?.status === 'error' && (
          <p className="text-xs text-red-300">{tr('Renderingen misslyckades: {0}', tr(clip.renderState.error ?? ''))}</p>
        )}
        <p className="text-xs text-gray-400 line-clamp-3">{clip.caption}</p>
        {clip.hashtags.length > 0 && (
          <p className="text-xs text-accent-400">{clip.hashtags.map((h) => `#${h}`).join(' ')}</p>
        )}

        <div className="mt-auto grid grid-cols-2 gap-2 pt-2">
          {clip.editable && (
            <Link
              href={`/jobs/${jobId}/clips/${clip.id}`}
              className="col-span-2 text-center text-xs font-medium bg-base-700 hover:bg-base-800 border border-accent-500/40 rounded-lg py-2 transition-colors"
            >{tr('Redigera')}</Link>
          )}
          <a
            href={videoSrc}
            download={`${clip.title.replace(/[^a-z0-9]+/gi, '_') || 'klipp'}.mp4`}
            className="text-center text-xs font-medium bg-accent-500 hover:bg-accent-400 rounded-lg py-2 transition-colors"
          >{tr('Ladda ner')}</a>
          <button
            type="button"
            onClick={copyCaption}
            className="text-center text-xs font-medium bg-base-800 hover:bg-base-700 rounded-lg py-2 transition-colors"
          >
            {copied ? tr('Kopierat!') : tr('Kopiera text')}
          </button>
          <div className="col-span-2">
            <PostTexts jobId={jobId} clipId={clip.id} posts={clip.posts} />
          </div>
          {!busy && (
            <div className="col-span-2">
              <YoutubePublish jobId={jobId} clipId={clip.id} upload={clip.youtube} onStarted={onChange} />
            </div>
          )}
          {!busy && (
            <div className="col-span-2">
              <TiktokPublish jobId={jobId} clipId={clip.id} upload={clip.tiktok} onStarted={onChange} />
            </div>
          )}
          {clip.editable && !busy && (
            <div className="col-span-2">
              {formats ? (
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-gray-400 mr-auto">{tr('Kopia i format')}</span>
                  {FORMATS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => copyTo(f.id)}
                      className="rounded-md bg-base-800 hover:bg-base-700 px-2 py-1 text-xs"
                    >
                      {f.label}
                    </button>
                  ))}
                  <button type="button" onClick={() => setFormats(false)} className="px-1 text-xs text-gray-500 hover:text-white" aria-label={tr('Avbryt')}>
                    ✕
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setFormats(true)}
                  className="w-full text-center text-xs font-medium bg-base-800 hover:bg-base-700 rounded-lg py-2 transition-colors"
                  title={tr('Ett nytt klipp med samma redigering i ett annat format, till exempel kvadratiskt för Instagram')}
                >{tr('Kopia i annat format')}</button>
              )}
              {copyError && <p className="text-xs text-red-300 mt-1">{copyError}</p>}
            </div>
          )}
          {clip.editable && !busy && (
            <ProjectExport jobId={jobId} clipId={clip.id} version={clip.version} className="col-span-2" />
          )}
          <a
            href={`/api/jobs/${jobId}/clips/${clip.id}/subtitles?format=srt`}
            className="col-span-2 text-center text-xs text-gray-400 hover:text-white py-1"
            title={tr('Undertexter som fil, till exempel för YouTube eller ett redigeringsprogram')}
          >{tr('Ladda ner undertexter (.srt)')}</a>
        </div>
      </div>
    </div>
  );
}
