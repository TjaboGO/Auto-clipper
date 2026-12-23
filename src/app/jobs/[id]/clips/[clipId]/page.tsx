'use client';

import { useTr } from '@/components/i18n';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ClipEditor } from '@/components/editor/ClipEditor';
import type { EditorPayload } from '@/components/editor/types';
import { previewFormat } from '@/components/editor/previewFormat';
import { setCustomFonts } from '@/lib/edit/fonts';

export default function ClipEditorPage() {
  const tr = useTr();
  const { id, clipId } = useParams<{ id: string; clipId: string }>();
  const [payload, setPayload] = useState<EditorPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setPayload(null);
    setError(null);
    fetch(`/api/jobs/${id}/clips/${clipId}/editor?format=${previewFormat()}`, { cache: 'no-store' })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) {
          setError(body.error ?? tr('Kunde inte öppna klippet.'));
          return;
        }
        // Your own fonts, so the preview can find the one the clip uses.
        setCustomFonts((body as EditorPayload).brand?.fonts ?? []);
        setPayload(body as EditorPayload);
      })
      .catch(() => !cancelled && setError(tr('Kunde inte nå servern.')));
    return () => {
      cancelled = true;
    };
  }, [id, clipId]);

  if (error) {
    return (
      <main className="max-w-xl mx-auto px-4 py-24 text-center">
        <p className="text-gray-300">{tr(error)}</p>
        <Link href={`/jobs/${id}`} className="text-accent-400 text-sm mt-4 inline-block">{tr('← Tillbaka till klippen')}</Link>
      </main>
    );
  }
  if (!payload) {
    return <main className="max-w-xl mx-auto px-4 py-24 text-center text-gray-400">{tr('Öppnar redigeraren ...')}</main>;
  }
  // A new key per clip, so moving to the next clip starts fresh.
  return <ClipEditor key={clipId} initial={payload} />;
}
