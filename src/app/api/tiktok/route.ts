import { NextRequest, NextResponse } from 'next/server';
import { tiktokAccountStatus, tiktokAppStatus, tiktokRedirectUri } from '@/lib/tiktokPublish';
import { publicOrigin } from '@/lib/youtubePublish';

export const runtime = 'nodejs';

/** Publishing to TikTok: is the app set, which account is connected, and the address to add in TikTok. */
export async function GET(req: NextRequest) {
  return NextResponse.json({
    app: tiktokAppStatus(),
    account: tiktokAccountStatus(),
    redirectUri: tiktokRedirectUri(publicOrigin(req)),
  });
}
