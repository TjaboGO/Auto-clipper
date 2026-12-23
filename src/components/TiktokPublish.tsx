'use client';

import { useTr } from '@/components/i18n';
import { useState } from 'react';
import Link from 'next/link';
import {
  BRANDED_POLICY_URL,
  MUSIC_TERMS_URL,
  TIKTOK_PRIVACY_LABELS,
  TIKTOK_TITLE_MAX,
  type TiktokCreator,
} from '@/lib/tiktokMeta';
import type { TiktokPrivacy, TiktokUpload } from '@/lib/types';

interface FormInfo {
  title: string;
  durationSec: number;
  account: { connected: boolean };
  creator: TiktokCreator | null;
}

interface Form {
  title: string;
  privacy: TiktokPrivacy | '';
  allowComment: boolean;
  allowDuet: boolean;
  allowStitch: boolean;
  disclose: boolean;
  yourBrand: boolean;
  brandedContent: boolean;
  agreed: boolean;
}

/** The clip's latest post, in a line. */
export function TiktokStatus({ upload }: { upload: TiktokUpload }) {
  const tr = useTr();
  if (upload.status === 'queued') return <p className="text-xs text-gray-400">{tr('TikTok: i kö för uppladdning ...')}</p>;
  if (upload.status === 'uploading') {
    const percent = Math.round((upload.progress ?? 0) * 100);
    return <p className="text-xs text-gray-400">{tr('Laddar upp till TikTok ... {0} %', percent)}</p>;
  }
  if (upload.status === 'processing') {
    return <p className="text-xs text-accent-300">{tr('TikTok bearbetar videon. Den syns på kontot om några minuter.')}</p>;
  }
  if (upload.status === 'error') return <p className="text-xs text-red-300">{tr('TikTok: {0}', tr(upload.error ?? ''))}</p>;
  return (
    <p className="text-xs text-accent-300">{tr('Uppladdad till TikTok ({0}). Det kan ta några minuter innan den syns.', tr(TIKTOK_PRIVACY_LABELS[upload.privacy]).toLowerCase())}</p>
  );
}

function Check(props: { label: string; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className={`flex items-center gap-2 ${props.disabled ? 'opacity-50' : ''}`}>
      <input type="checkbox" checked={props.checked} disabled={props.disabled} onChange={(e) => props.onChange(e.target.checked)} />
      <span className="text-gray-300">{props.label}</span>
    </label>
  );
}

/** "Publicera på TikTok": the form TikTok requires of apps that post for you. */
export function TiktokPublish({
  jobId,
  clipId,
  upload,
  onStarted,
}: {
  jobId: string;
  clipId: string;
  upload?: TiktokUpload;
  onStarted?: () => void;
}) {
  const tr = useTr();
  const [open, setOpen] = useState(false);
  const [info, setInfo] = useState<FormInfo | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const url = `/api/jobs/${jobId}/clips/${clipId}/tiktok`;
  const uploading = upload?.status === 'queued' || upload?.status === 'uploading';

  async function show() {
    setOpen(true);
    setError(null);
    // TikTok's account info is read fresh every time the form opens.
    try {
      const res = await fetch(url, { cache: 'no-store' });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || tr('Fel {0}', res.status));
      setInfo(body);
      setForm({
        title: body.title,
        privacy: '', // no default: you choose
        allowComment: false,
        allowDuet: false,
        allowStitch: false,
        disclose: false,
        yourBrand: false,
        brandedContent: false,
        agreed: false,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function publish() {
    if (!form) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || tr('Fel {0}', res.status));
      setOpen(false);
      onStarted?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const set = (patch: Partial<Form>) => setForm((f) => (f ? { ...f, ...patch } : f));
  const creator = info?.creator;
  const tooLong = !!creator && !!info && info.durationSec > creator.maxSeconds;
  const missingKind = !!form?.disclose && !form.yourBrand && !form.brandedContent;
  const ready = !!form && !!form.privacy && form.agreed && !missingKind && !tooLong;

  return (
    <div className="space-y-2">
      {upload && <TiktokStatus upload={upload} />}
      {!open ? (
        <button
          type="button"
          onClick={show}
          disabled={uploading}
          className="w-full text-center text-xs font-medium bg-base-800 hover:bg-base-700 disabled:opacity-60 rounded-lg py-2 transition-colors"
        >
          {upload?.status === 'done' || upload?.status === 'processing' ? tr('Publicera igen på TikTok') : tr('Publicera på TikTok')}
        </button>
      ) : (
        <div className="rounded-lg border border-base-700 p-3 space-y-2 text-xs">
          {!info ? (
            <p className="text-gray-400">{error ? '' : tr('Hämtar kontot ...')}</p>
          ) : !creator || !form ? (
            <p className="text-gray-300">{tr('Inget TikTok-konto är kopplat.')}{' '}
              <Link href="/settings#tiktok" className="text-accent-300 underline">{tr('Koppla ett under Inställningar')}</Link>
              .
            </p>
          ) : (
            <>
              <p className="text-gray-400">{tr('Till {0}', creator.nickname)}</p>
              {tooLong && <p className="text-red-300">{tr('Klippet är för långt för kontot (max {0} s).', creator.maxSeconds)}</p>}
              <label className="block space-y-1">
                <span className="text-gray-400">{tr('Text')}</span>
                <textarea
                  value={form.title}
                  maxLength={TIKTOK_TITLE_MAX}
                  rows={3}
                  onChange={(e) => set({ title: e.target.value })}
                  className="w-full rounded-md bg-base-800 px-2 py-1.5"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-gray-400">{tr('Vem kan se den')}</span>
                <select
                  value={form.privacy}
                  onChange={(e) => set({ privacy: e.target.value as TiktokPrivacy })}
                  className="w-full rounded-md bg-base-800 px-2 py-1.5"
                >
                  <option value="" disabled>{tr('Välj ...')}</option>
                  {creator.privacyOptions.map((p) => (
                    <option key={p} value={p} disabled={p === 'SELF_ONLY' && form.brandedContent}>
                      {tr(TIKTOK_PRIVACY_LABELS[p])}
                    </option>
                  ))}
                </select>
              </label>
              <div className="space-y-1">
                <p className="text-gray-400">{tr('Tillåt')}</p>
                <Check label={tr('Kommentarer')} checked={form.allowComment} disabled={creator.commentDisabled} onChange={(v) => set({ allowComment: v })} />
                <Check label={tr('Duett')} checked={form.allowDuet} disabled={creator.duetDisabled} onChange={(v) => set({ allowDuet: v })} />
                <Check label={tr('Stitch')} checked={form.allowStitch} disabled={creator.stitchDisabled} onChange={(v) => set({ allowStitch: v })} />
              </div>
              <Check
                label={tr('Videon gör reklam för något')}
                checked={form.disclose}
                onChange={(v) => set({ disclose: v, yourBrand: false, brandedContent: false })}
              />
              {form.disclose && (
                <div className="pl-5 space-y-1">
                  <Check label={tr('Mitt eget varumärke (märks som reklaminnehåll)')} checked={form.yourBrand} onChange={(v) => set({ yourBrand: v })} />
                  <Check
                    label={tr('Betalt samarbete (märks som betalt partnerskap)')}
                    checked={form.brandedContent}
                    onChange={(v) => set({ brandedContent: v, ...(v && form.privacy === 'SELF_ONLY' ? { privacy: '' } : {}) })}
                  />
                  {form.brandedContent && <p className="text-gray-500">{tr('Ett betalt samarbete kan inte vara privat.')}</p>}
                  {missingKind && <p className="text-amber-300">{tr('Välj minst en sort.')}</p>}
                </div>
              )}
              <label className="flex items-start gap-2">
                <input type="checkbox" checked={form.agreed} onChange={(e) => set({ agreed: e.target.checked })} className="mt-0.5" />
                <span className="text-gray-300">{tr("By posting, you agree to TikTok's")}{' '}
                  {form.brandedContent && (
                    <>
                      <a href={BRANDED_POLICY_URL} target="_blank" rel="noreferrer" className="underline">{tr('Branded Content Policy')}</a>{' '}
                      and{' '}
                    </>
                  )}
                  <a href={MUSIC_TERMS_URL} target="_blank" rel="noreferrer" className="underline">{tr('Music Usage Confirmation')}</a>
                  .
                </span>
              </label>
            </>
          )}
          {error && <p className="text-red-300">{tr(error)}</p>}
          <div className="flex gap-2 justify-end">
            <button type="button" onClick={() => setOpen(false)} className="rounded-md px-3 py-1.5 hover:bg-base-800">{tr('Avbryt')}</button>
            {creator && form && (
              <button
                type="button"
                onClick={publish}
                disabled={busy || !ready}
                className="rounded-md bg-accent-500 hover:bg-accent-400 disabled:opacity-50 px-3 py-1.5 font-semibold"
              >
                {busy ? tr('Startar ...') : tr('Publicera')}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
