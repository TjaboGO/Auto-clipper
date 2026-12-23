import { NextRequest, NextResponse } from 'next/server';
import { jobStore } from '@/lib/jobStore';
import { isSafeSegment } from '@/lib/paths';
import { sanitizeTiktokRequest, tiktokDefaultTitle } from '@/lib/tiktokMeta';
import { queueTiktokUpload, tiktokAccountStatus, tiktokCreator } from '@/lib/tiktokPublish';

export const runtime = 'nodejs';

type Params = { params: Promise<{ id: string; clipId: string }> };

function findClip(id: string, clipId: string) {
  if (!isSafeSegment(id) || !isSafeSegment(clipId)) return null;
  return jobStore.get(id)?.clips?.find((c) => c.id === clipId) ?? null;
}

/** What the post form starts with: the account (as TikTok sees it now), the text and the latest upload. */
export async function GET(_req: NextRequest, { params }: Params) {
  const { id, clipId } = await params;
  const clip = findClip(id, clipId);
  if (!clip) return NextResponse.json({ error: 'Klippet finns inte.' }, { status: 404 });
  const account = tiktokAccountStatus();
  let creator = null;
  if (account.connected) {
    try {
      creator = await tiktokCreator();
    } catch (err) {
      return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 502 });
    }
  }
  return NextResponse.json({
    title: tiktokDefaultTitle(clip),
    durationSec: clip.durationSec,
    account,
    creator,
    upload: clip.tiktok ?? null,
  });
}

/** Post the clip: the form's choices (see sanitizeTiktokRequest). */
export async function POST(req: NextRequest, { params }: Params) {
  const { id, clipId } = await params;
  const clip = findClip(id, clipId);
  if (!clip) return NextResponse.json({ error: 'Klippet finns inte.' }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  try {
    const creator = await tiktokCreator();
    const meta = sanitizeTiktokRequest(body, creator, clip.durationSec);
    if (typeof meta === 'string') return NextResponse.json({ error: meta }, { status: 400 });
    const latest = findClip(id, clipId) ?? clip;
    return NextResponse.json({ upload: queueTiktokUpload(id, latest, meta) });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 409 });
  }
}
