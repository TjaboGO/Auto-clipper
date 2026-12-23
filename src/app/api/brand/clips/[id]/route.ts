import { NextRequest, NextResponse } from 'next/server';
import { brandClip, brandInfo, removeClip } from '@/lib/brand';
import { serveFile } from '@/lib/serveFile';

export const runtime = 'nodejs';

type Params = { params: Promise<{ id: string }> };

/** The intro or outro video, for watching in the settings. */
export async function GET(req: NextRequest, { params }: Params) {
  const { id } = await params;
  const found = brandClip(id);
  if (!found) return NextResponse.json({ error: 'Videon finns inte.' }, { status: 404 });
  return serveFile(req, found.path, 'video/mp4', 'private, max-age=604800, immutable');
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const { id } = await params;
  if (!removeClip(id)) return NextResponse.json({ error: 'Videon finns inte.' }, { status: 404 });
  return NextResponse.json({ brand: brandInfo() });
}
