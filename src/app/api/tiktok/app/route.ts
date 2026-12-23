import { NextRequest, NextResponse } from 'next/server';
import { deleteTiktokApp, saveTiktokApp } from '@/lib/tiktokPublish';

export const runtime = 'nodejs';

/** Save your TikTok app: `{ clientKey, clientSecret }`. */
export async function PUT(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  try {
    return NextResponse.json({ app: saveTiktokApp(body ?? {}) });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 400 });
  }
}

export async function DELETE() {
  try {
    return NextResponse.json({ app: await deleteTiktokApp() });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 400 });
  }
}
