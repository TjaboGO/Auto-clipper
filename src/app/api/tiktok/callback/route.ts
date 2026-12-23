import { NextRequest, NextResponse } from 'next/server';
import { finishTiktokConnect, TIKTOK_STATE_COOKIE } from '@/lib/tiktokPublish';
import { publicOrigin } from '@/lib/youtubePublish';

export const runtime = 'nodejs';

/** Back from TikTok: keep the account, then go to the settings page. */
export async function GET(req: NextRequest) {
  const origin = publicOrigin(req);
  const params = req.nextUrl.searchParams;
  const state = params.get('state') ?? '';
  const code = params.get('code') ?? '';
  let error = '';
  if (params.get('error')) {
    error = params.get('error') === 'access_denied' ? 'Du godkände inte kopplingen.' : `TikTok svarade: ${params.get('error_description') || params.get('error')}`;
  } else if (!state || state !== req.cookies.get(TIKTOK_STATE_COOKIE)?.value || !code) {
    error = 'Inloggningen kom från fel ställe eller tog för lång tid. Försök igen.';
  } else {
    try {
      await finishTiktokConnect(code, state);
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    }
  }
  const res = NextResponse.redirect(
    `${origin}/settings?${error ? `tiktok_error=${encodeURIComponent(error)}` : 'tiktok=connected'}#tiktok`,
  );
  res.cookies.set(TIKTOK_STATE_COOKIE, '', { path: '/api/tiktok', maxAge: 0 });
  return res;
}
