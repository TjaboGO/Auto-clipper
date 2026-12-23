import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { config } from './config';
import {
  disconnectTiktok,
  explainTiktokError,
  finishTiktokConnect,
  saveTiktokApp,
  startTiktokConnect,
  tiktokAccountStatus,
  uploadToTiktok,
} from './tiktokPublish';

// A pretend TikTok: tokens that rotate, creator info, a chunked upload that
// fails once, and a status that finishes on the second ask.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ac-tiktok-'));
const video = path.join(dir, 'clip.mp4');
const content = Buffer.alloc(300 * 1024, 7);

let server: http.Server;
let base = '';
const seen: { tokens: string[]; init?: Record<string, unknown>; ranges: string[] } = { tokens: [], ranges: [] };
let received = 0;
let failChunk = 1;
let polls = 0;
let refresh = 1;

const body = (req: http.IncomingMessage) =>
  new Promise<Buffer>((resolve) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
  });

before(async () => {
  fs.writeFileSync(video, content);
  server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', base);
    const json = (value: unknown, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(value));
    };
    const data = (value: unknown) => json({ data: value, error: { code: 'ok', message: '' } });
    if (url.pathname === '/v2/oauth/token/') {
      const form = new URLSearchParams((await body(req)).toString());
      seen.tokens.push(`${form.get('grant_type')}:${form.get('refresh_token') ?? ''}`);
      if (form.get('grant_type') === 'authorization_code') {
        if (form.get('code') !== 'good') return json({ error: 'invalid_grant', error_description: 'bad' }, 400);
        return json({ access_token: 'a1', refresh_token: 'r1', expires_in: 7200, open_id: 'o1' });
      }
      return json({ access_token: `a${++refresh}`, refresh_token: `r${refresh}`, expires_in: 7200 });
    }
    if (url.pathname === '/v2/oauth/revoke/') return json({});
    if (url.pathname === '/v2/post/publish/creator_info/query/') {
      return data({ creator_nickname: 'Testkontot', privacy_level_options: ['SELF_ONLY'], max_video_post_duration_sec: 600 });
    }
    if (url.pathname === '/v2/post/publish/video/init/') {
      seen.init = JSON.parse((await body(req)).toString());
      return data({ publish_id: 'p1', upload_url: `${base}/upload?sig=1` });
    }
    if (url.pathname === '/upload') {
      const bytes = await body(req);
      seen.ranges.push(String(req.headers['content-range']));
      if (failChunk-- > 0) return json({}, 502);
      received += bytes.length;
      res.writeHead(201);
      return res.end();
    }
    if (url.pathname === '/v2/post/publish/status/fetch/') {
      return data({ status: ++polls < 2 ? 'PROCESSING_UPLOAD' : 'PUBLISH_COMPLETE' });
    }
    json({ error: { code: 'not_found' } }, 404);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  Object.assign(config, {
    tiktokAppFile: path.join(dir, 'tiktok-app.json'),
    tiktokAccountFile: path.join(dir, 'tiktok-account.json'),
    tiktokClientKeyFromEnv: '',
    tiktokClientSecretFromEnv: '',
    tiktokAuthUrl: `${base}/auth`,
    tiktokApiUrl: base,
  });
});

after(() => {
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('connect with your TikTok app, and the account file is private', async () => {
  assert.throws(() => saveTiktokApp({ clientKey: 'x', clientSecret: 'secretsecret' }), /Client key/);
  saveTiktokApp({ clientKey: 'awtestkey123', clientSecret: 'secretsecret123' });
  const { url, state } = startTiktokConnect('https://clips.example.com');
  const params = new URL(url).searchParams;
  assert.equal(params.get('redirect_uri'), 'https://clips.example.com/api/tiktok/callback');
  assert.equal(params.get('scope'), 'user.info.basic,video.publish');
  await assert.rejects(finishTiktokConnect('good', 'made-up'), /fel ställe/);
  const second = startTiktokConnect('https://clips.example.com');
  assert.notEqual(second.state, state);
  const account = await finishTiktokConnect('good', second.state);
  assert.deepEqual([account.connected, account.nickname], [true, 'Testkontot']);
  assert.equal(fs.statSync(config.tiktokAccountFile).mode & 0o777, 0o600);
});

test('a post refreshes the token (keeping the new refresh token), retries a chunk and waits for TikTok', async () => {
  const account = JSON.parse(fs.readFileSync(config.tiktokAccountFile, 'utf8'));
  fs.writeFileSync(config.tiktokAccountFile, JSON.stringify({ ...account, expiresAt: Date.now() - 1 }));
  const progress: number[] = [];
  const done = await uploadToTiktok(
    video,
    { title: 'Hej', privacy: 'SELF_ONLY', allowComment: true, allowDuet: false, allowStitch: false, yourBrand: false, brandedContent: false },
    { retryDelays: [10, 10], pollEvery: 10, onProgress: (p) => progress.push(p) },
  );
  assert.deepEqual(done, { publishId: 'p1', state: 'done' });
  assert.ok(seen.tokens.includes('refresh_token:r1'));
  assert.equal(JSON.parse(fs.readFileSync(config.tiktokAccountFile, 'utf8')).refreshToken, 'r2');
  assert.equal(received, content.length);
  assert.deepEqual(seen.ranges, [`bytes 0-${content.length - 1}/${content.length}`, `bytes 0-${content.length - 1}/${content.length}`]);
  assert.deepEqual(seen.init, {
    post_info: { title: 'Hej', privacy_level: 'SELF_ONLY', disable_comment: false, disable_duet: true, disable_stitch: true, brand_organic_toggle: false, brand_content_toggle: false },
    source_info: { source: 'FILE_UPLOAD', video_size: content.length, chunk_size: content.length, total_chunk_count: 1 },
  });
  assert.deepEqual(progress, [1]);
});

test('TikTok errors say what to do, and disconnecting forgets the account', async () => {
  assert.match(explainTiktokError(403, 'unaudited_client_can_only_post_to_private_accounts'), /inte granskat/);
  assert.match(explainTiktokError(400, 'invalid_grant'), /Koppla kontot igen/);
  assert.match(explainTiktokError(500, ''), /fel 500/);
  assert.deepEqual(await disconnectTiktok(), { connected: false });
  assert.equal(tiktokAccountStatus().connected, false);
});
