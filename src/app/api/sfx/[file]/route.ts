import { NextRequest, NextResponse } from 'next/server';
import path from 'path';
import { config } from '@/lib/config';
import { SFX_SOUNDS } from '@/lib/edit/sfx';
import { serveFile } from '@/lib/serveFile';

export const runtime = 'nodejs';

const FILES = new Set(SFX_SOUNDS.map((s) => s.file));

/** The sound effects, so the editor's preview plays the same sounds as the render. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  if (!FILES.has(file)) return NextResponse.json({ error: 'Det ljudet finns inte.' }, { status: 404 });
  return serveFile(req, path.join(config.sfxDir, file), 'audio/wav', 'public, max-age=604800, immutable');
}
