import { NextResponse } from 'next/server';
import { disconnectTiktok } from '@/lib/tiktokPublish';

export const runtime = 'nodejs';

/** Disconnect the TikTok account. */
export async function DELETE() {
  return NextResponse.json({ account: await disconnectTiktok() });
}
