import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Readable, Transform } from 'stream';
import { pipeline } from 'stream/promises';
import type { ReadableStream as NodeReadableStream } from 'stream/web';
import { requireAuth } from '@/lib/auth';
import { addClip, brandInfo, MAX_CLIP_BYTES } from '@/lib/brand';
import { config } from '@/lib/config';

export const runtime = 'nodejs';

class TooLarge extends Error {}

/**
 * Upload an intro or outro video: the file as the request body, `?filename=...`.
 * Not behind the proxy (it would only pass the first 10 MB), so it checks the
 * login itself.
 */
export async function POST(req: NextRequest) {
  const denied = await requireAuth(req);
  if (denied) return denied;
  if (!req.body) return NextResponse.json({ error: 'Ingen video bifogad.' }, { status: 400 });
  if (Number(req.headers.get('content-length') || 0) > MAX_CLIP_BYTES) {
    return NextResponse.json({ error: 'Videon är för stor (max 200 MB).' }, { status: 413 });
  }
  const filename = path.basename(req.nextUrl.searchParams.get('filename') || 'intro.mp4').slice(0, 200);
  fs.mkdirSync(config.workDir, { recursive: true });
  const upload = path.join(/* turbopackIgnore: true */ config.workDir, `intro-upload-${crypto.randomUUID()}`);
  let bytes = 0;
  try {
    await pipeline(
      Readable.fromWeb(req.body as unknown as NodeReadableStream<Uint8Array>),
      new Transform({
        transform(chunk: Buffer, _enc, done) {
          bytes += chunk.length;
          done(bytes > MAX_CLIP_BYTES ? new TooLarge() : null, chunk);
        },
      }),
      fs.createWriteStream(upload),
    );
    const clip = await addClip(upload, filename);
    return NextResponse.json({ clip, brand: brandInfo() }, { status: 201 });
  } catch (err) {
    if (err instanceof TooLarge) return NextResponse.json({ error: 'Videon är för stor (max 200 MB).' }, { status: 413 });
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 400 });
  } finally {
    fs.rmSync(upload, { force: true });
  }
}
