import { NextRequest, NextResponse } from 'next/server';
import { startTiktokConnect, TIKTOK_STATE_COOKIE } from '@/lib/tiktokPublish';
import { publicOrigin } from '@/lib/youtubePublish';

export const runtime = 'nodejs';

/** Off to TikTok to connect your account. */
export async function GET(req: NextRequest) {
  const origin = publicOrigin(req);
  try {
    const { url, state } = startTiktokConnect(origin);
    const res = NextResponse.redirect(url);
    res.cookies.set(TIKTOK_STATE_COOKIE, state, {
      httpOnly: true,
      sameSite: 'lax',
      secure: origin.startsWith('https:'),
      path: '/api/tiktok',
      maxAge: 600,
    });
    return res;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.redirect(`${origin}/settings?tiktok_error=${encodeURIComponent(message)}#tiktok`);
  }
}
