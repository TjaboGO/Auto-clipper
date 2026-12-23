// Publishing clips to your own TikTok account with TikTok's Content Posting
// API ("Direct Post"). You make a TikTok developer app once (client key and
// secret in TIKTOK_CLIENT_KEY/SECRET or on the settings page), connect your
// account with it, and the app keeps a refresh token so posting works from
// then on. The video is sent in TikTok's chunks, then its status is followed
// until TikTok says it's up. Until TikTok has reviewed your app, posts can
// only be private ("only me").
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { config } from './config';
import { jobStore } from './jobStore';
import { jobOutputDir } from './paths';
import { Queue } from './queue';
import { readJson, writeSecret } from './secretFiles';
import { tiktokChunks, type TiktokCreator, type TiktokRequest } from './tiktokMeta';
import type { RenderedClip, TiktokPrivacy, TiktokUpload } from './types';

export const TIKTOK_SCOPES = ['user.info.basic', 'video.publish'];
/** Cookie that ties TikTok's answer to the browser that asked. */
export const TIKTOK_STATE_COOKIE = 'ac_tiktok_state';

const PRIVACIES: TiktokPrivacy[] = ['PUBLIC_TO_EVERYONE', 'MUTUAL_FOLLOW_FRIENDS', 'FOLLOWER_OF_CREATOR', 'SELF_ONLY'];

// ---------------------------------------------------------------------------
// Your TikTok app

interface AppKeys {
  clientKey: string;
  clientSecret: string;
}

export interface TiktokAppStatus {
  configured: boolean;
  fromEnv: boolean;
  /** Not a secret (it's in every sign-in link). */
  clientKey?: string;
}

function appKeys(): AppKeys | null {
  if (config.tiktokClientKeyFromEnv && config.tiktokClientSecretFromEnv) {
    return { clientKey: config.tiktokClientKeyFromEnv, clientSecret: config.tiktokClientSecretFromEnv };
  }
  const saved = readJson<AppKeys>(config.tiktokAppFile);
  return saved?.clientKey && saved.clientSecret ? saved : null;
}

export function tiktokAppStatus(): TiktokAppStatus {
  const keys = appKeys();
  return { configured: !!keys, fromEnv: !!config.tiktokClientKeyFromEnv, clientKey: keys?.clientKey };
}

export function saveTiktokApp(raw: { clientKey?: unknown; clientSecret?: unknown }): TiktokAppStatus {
  if (config.tiktokClientKeyFromEnv) throw new Error('Appen kommer från TIKTOK_CLIENT_KEY och kan inte ändras här.');
  const clientKey = typeof raw.clientKey === 'string' ? raw.clientKey.trim() : '';
  const clientSecret = typeof raw.clientSecret === 'string' ? raw.clientSecret.trim() : '';
  if (!/^[\w-]{8,100}$/.test(clientKey)) throw new Error('Client key ser inte rätt ut.');
  if (!/^[\w-]{10,100}$/.test(clientSecret)) throw new Error('Client secret ser inte rätt ut.');
  writeSecret(config.tiktokAppFile, { clientKey, clientSecret });
  // A new app can't use the old app's tokens.
  fs.rmSync(config.tiktokAccountFile, { force: true });
  return tiktokAppStatus();
}

export async function deleteTiktokApp(): Promise<TiktokAppStatus> {
  if (config.tiktokClientKeyFromEnv) throw new Error('Appen kommer från TIKTOK_CLIENT_KEY och kan inte tas bort här.');
  await disconnectTiktok();
  fs.rmSync(config.tiktokAppFile, { force: true });
  return tiktokAppStatus();
}

// ---------------------------------------------------------------------------
// Your account

interface Account {
  accessToken: string;
  refreshToken: string;
  /** ms since epoch. */
  expiresAt: number;
  openId: string;
  nickname?: string;
  connectedAt: string;
}

export interface TiktokAccountStatus {
  connected: boolean;
  nickname?: string;
  connectedAt?: string;
}

function readAccount(): Account | null {
  const account = readJson<Account>(config.tiktokAccountFile);
  return account?.refreshToken ? account : null;
}

export function tiktokAccountStatus(): TiktokAccountStatus {
  const account = readAccount();
  return account ? { connected: true, nickname: account.nickname, connectedAt: account.connectedAt } : { connected: false };
}

export function tiktokRedirectUri(origin: string): string {
  return `${origin}/api/tiktok/callback`;
}

/** Sign-in attempts on their way: state -> where to come back to. */
const globalForOauth = globalThis as unknown as { __autoClipperTiktokOauth?: Map<string, { redirect: string; until: number }> };
const pending = (globalForOauth.__autoClipperTiktokOauth ??= new Map());

export function startTiktokConnect(origin: string): { url: string; state: string } {
  const keys = appKeys();
  if (!keys) throw new Error('Lägg in din TikTok-app först.');
  const now = Date.now();
  for (const [key, value] of pending) if (value.until < now) pending.delete(key);
  const state = crypto.randomBytes(24).toString('hex');
  const redirect = tiktokRedirectUri(origin);
  pending.set(state, { redirect, until: now + 10 * 60 * 1000 });
  const params = new URLSearchParams({
    client_key: keys.clientKey,
    response_type: 'code',
    scope: TIKTOK_SCOPES.join(','),
    redirect_uri: redirect,
    state,
  });
  return { url: `${config.tiktokAuthUrl}?${params}`, state };
}

/** A TikTok error as something to act on. */
export function explainTiktokError(status: number, code: string, message = ''): string {
  if (code === 'access_token_invalid' || code === 'invalid_grant') return 'Kopplingen till TikTok har gått ut eller tagits bort. Koppla kontot igen under Inställningar.';
  if (code === 'scope_not_authorized') return 'Appen har inte rätt att publicera. Koppla kontot igen och godkänn allt, och kolla att appen har Direct Post påslaget.';
  if (code === 'invalid_client') return 'TikTok godkände inte appen. Kolla client key och client secret under Inställningar.';
  if (code === 'unaudited_client_can_only_post_to_private_accounts') {
    return 'TikTok har inte granskat din app än. Tills dess måste ditt TikTok-konto vara privat och videon läggas upp som "Bara jag".';
  }
  if (code === 'privacy_level_option_mismatch') return 'TikTok godtar inte den synligheten för ditt konto. Välj en annan.';
  if (code === 'spam_risk_too_many_posts') return 'TikTok tar inte emot fler inlägg från kontot i dag. Försök igen i morgon.';
  if (code === 'spam_risk_user_banned_from_posting') return 'TikTok har stängt av uppladdning för kontot.';
  if (code === 'reached_active_user_cap') return 'Din app har nått TikToks gräns för antal användare i dag.';
  if (code === 'rate_limit_exceeded' || status === 429) return 'TikTok begränsar anropen just nu. Vänta en minut och försök igen.';
  return `TikTok svarade med fel ${status}${code ? ` (${code})` : ''}${message ? `: ${message}` : ''}`;
}

interface TiktokBody {
  data?: Record<string, unknown>;
  error?: { code?: string; message?: string } | string;
  error_description?: string;
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  open_id?: string;
}

async function readBody(res: Response): Promise<TiktokBody> {
  const text = await res.text();
  try {
    return JSON.parse(text) as TiktokBody;
  } catch {
    return { error: { code: '', message: text.slice(0, 200) } };
  }
}

/** The error in an answer, if any. TikTok sends some errors with status 200. */
function bodyError(res: Response, body: TiktokBody): string | null {
  const code = typeof body.error === 'string' ? body.error : body.error?.code;
  if (res.ok && (!code || code === 'ok')) return null;
  const message = typeof body.error === 'string' ? body.error_description ?? '' : body.error?.message ?? '';
  return explainTiktokError(res.status, code ?? '', message);
}

async function tokenRequest(params: Record<string, string>): Promise<TiktokBody> {
  const res = await fetch(`${config.tiktokApiUrl}/v2/oauth/token/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
  });
  const body = await readBody(res);
  const error = bodyError(res, body);
  if (error) throw Object.assign(new Error(error), { code: typeof body.error === 'string' ? body.error : body.error?.code });
  if (!body.access_token) throw new Error('TikTok skickade ingen nyckel.');
  return body;
}

function storeTokens(tokens: TiktokBody, previous: Partial<Account>): Account {
  const account: Account = {
    accessToken: tokens.access_token as string,
    // TikTok gives a new refresh token each time and the old one stops working.
    refreshToken: tokens.refresh_token || previous.refreshToken || '',
    expiresAt: Date.now() + (tokens.expires_in ?? 7200) * 1000,
    openId: tokens.open_id || previous.openId || '',
    nickname: previous.nickname,
    connectedAt: previous.connectedAt ?? new Date().toISOString(),
  };
  writeSecret(config.tiktokAccountFile, account);
  return account;
}

/** Back from TikTok with a code: swap it for tokens and remember the account. */
export async function finishTiktokConnect(code: string, state: string): Promise<TiktokAccountStatus> {
  const keys = appKeys();
  const attempt = pending.get(state);
  pending.delete(state);
  if (!keys) throw new Error('Lägg in din TikTok-app först.');
  if (!attempt || attempt.until < Date.now()) throw new Error('Inloggningen tog för lång tid eller kom från fel ställe. Försök igen.');
  const tokens = await tokenRequest({
    client_key: keys.clientKey,
    client_secret: keys.clientSecret,
    code,
    grant_type: 'authorization_code',
    redirect_uri: attempt.redirect,
  });
  if (!tokens.refresh_token) throw new Error('TikTok skickade ingen nyckel för att hålla kontot kopplat.');
  storeTokens(tokens, {});
  // The account's name, for the settings page. Fine without it.
  try {
    const creator = await tiktokCreator();
    const account = readAccount();
    if (account) writeSecret(config.tiktokAccountFile, { ...account, nickname: creator.nickname });
  } catch (err) {
    console.warn('[tiktok] could not read the account name:', err);
  }
  return tiktokAccountStatus();
}

/** Forget the account (and tell TikTok to drop the access, if it answers). */
export async function disconnectTiktok(): Promise<TiktokAccountStatus> {
  const account = readAccount();
  const keys = appKeys();
  fs.rmSync(config.tiktokAccountFile, { force: true });
  if (account && keys) {
    await fetch(`${config.tiktokApiUrl}/v2/oauth/revoke/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_key: keys.clientKey, client_secret: keys.clientSecret, token: account.accessToken }),
    }).catch(() => undefined);
  }
  return tiktokAccountStatus();
}

/** A working access token, refreshed when it's about to run out. */
async function accessToken(force = false): Promise<string> {
  const account = readAccount();
  const keys = appKeys();
  if (!account || !keys) throw new Error('Inget TikTok-konto är kopplat. Koppla det under Inställningar.');
  if (!force && account.expiresAt > Date.now() + 60_000) return account.accessToken;
  try {
    const tokens = await tokenRequest({
      client_key: keys.clientKey,
      client_secret: keys.clientSecret,
      grant_type: 'refresh_token',
      refresh_token: account.refreshToken,
    });
    return storeTokens(tokens, account).accessToken;
  } catch (err) {
    // Revoked or expired for good: connect again.
    if ((err as { code?: string }).code === 'invalid_grant') fs.rmSync(config.tiktokAccountFile, { force: true });
    throw err;
  }
}

/** A JSON POST to TikTok with the account's token. */
async function api(path: string, body?: unknown): Promise<Record<string, unknown>> {
  for (let attempt = 0; ; attempt++) {
    const token = await accessToken(attempt > 0);
    const res = await fetch(`${config.tiktokApiUrl}${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=UTF-8' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const parsed = await readBody(res);
    const code = typeof parsed.error === 'string' ? parsed.error : parsed.error?.code;
    if (attempt === 0 && code === 'access_token_invalid') continue;
    const error = bodyError(res, parsed);
    if (error) throw new Error(error);
    return parsed.data ?? {};
  }
}

/** What TikTok says about the account right now: who it is and what can be picked. */
export async function tiktokCreator(): Promise<TiktokCreator> {
  const d = await api('/v2/post/publish/creator_info/query/');
  const options = Array.isArray(d.privacy_level_options) ? d.privacy_level_options : [];
  return {
    nickname: String(d.creator_nickname ?? d.creator_username ?? 'ditt konto'),
    username: String(d.creator_username ?? ''),
    avatarUrl: typeof d.creator_avatar_url === 'string' ? d.creator_avatar_url : undefined,
    privacyOptions: options.filter((o): o is TiktokPrivacy => PRIVACIES.includes(o as TiktokPrivacy)),
    commentDisabled: d.comment_disabled === true,
    duetDisabled: d.duet_disabled === true,
    stitchDisabled: d.stitch_disabled === true,
    maxSeconds: Number(d.max_video_post_duration_sec) || 60,
  };
}

// ---------------------------------------------------------------------------
// Uploading

export interface TiktokUploadOptions {
  /** Waits before each retry of a chunk, in ms. */
  retryDelays?: number[];
  /** How often to ask how it's going, and for how long, in ms. */
  pollEvery?: number;
  pollFor?: number;
  onProgress?: (share: number) => void;
  onPublishId?: (publishId: string) => void;
}

function readRange(file: string, start: number, end: number): Buffer {
  const buffer = Buffer.alloc(end - start + 1);
  const fd = fs.openSync(file, 'r');
  try {
    let done = 0;
    while (done < buffer.length) {
      const n = fs.readSync(fd, buffer, done, buffer.length - done, start + done);
      if (n <= 0) throw new Error('Videofilen ändrades under uppladdningen.');
      done += n;
    }
  } finally {
    fs.closeSync(fd);
  }
  return buffer;
}

/**
 * Post a video file. Returns the publish id and whether TikTok finished
 * ('done') or is still working on it ('processing').
 */
export async function uploadToTiktok(
  file: string,
  meta: TiktokRequest,
  opts: TiktokUploadOptions = {},
): Promise<{ publishId: string; state: 'done' | 'processing' }> {
  const size = fs.statSync(file).size;
  const delays = opts.retryDelays ?? [2000, 5000, 10000, 20000];
  const { chunkSize, ranges } = tiktokChunks(size);

  // 1. Tell TikTok what's coming.
  const init = await api('/v2/post/publish/video/init/', {
    post_info: {
      title: meta.title,
      privacy_level: meta.privacy,
      disable_comment: !meta.allowComment,
      disable_duet: !meta.allowDuet,
      disable_stitch: !meta.allowStitch,
      brand_organic_toggle: meta.yourBrand,
      brand_content_toggle: meta.brandedContent,
    },
    source_info: { source: 'FILE_UPLOAD', video_size: size, chunk_size: chunkSize, total_chunk_count: ranges.length },
  });
  const publishId = String(init.publish_id ?? '');
  const uploadUrl = String(init.upload_url ?? '');
  if (!publishId || !uploadUrl) throw new Error('TikTok svarade utan uppladdningsadress.');
  opts.onPublishId?.(publishId);

  // 2. Send the chunks in order.
  for (const [i, [start, end]] of ranges.entries()) {
    const chunk = readRange(file, start, end);
    for (let attempt = 0; ; attempt++) {
      let status = 0;
      try {
        const res = await fetch(uploadUrl, {
          method: 'PUT',
          headers: {
            'Content-Type': 'video/mp4',
            'Content-Range': `bytes ${start}-${end}/${size}`,
          },
          body: new Uint8Array(chunk),
          signal: AbortSignal.timeout(10 * 60 * 1000),
        });
        status = res.status;
        await res.arrayBuffer().catch(() => undefined);
      } catch {
        status = 0; // dropped connection: try the chunk again
      }
      if (status === 201 || status === 206 || status === 200) break;
      const retry = status === 0 || status >= 500 || status === 429;
      if (!retry || attempt >= delays.length) {
        if (status === 403) throw new Error('TikToks uppladdningsadress har gått ut. Försök igen.');
        throw new Error(status ? explainTiktokError(status, '') : 'Uppladdningen till TikTok avbröts.');
      }
      await new Promise((r) => setTimeout(r, delays[attempt]));
    }
    opts.onProgress?.((i + 1) / ranges.length);
  }

  // 3. TikTok checks and publishes: follow it for a while.
  const every = opts.pollEvery ?? 5000;
  const until = Date.now() + (opts.pollFor ?? 10 * 60 * 1000);
  for (;;) {
    let data: Record<string, unknown>;
    try {
      data = await api('/v2/post/publish/status/fetch/', { publish_id: publishId });
    } catch (err) {
      console.warn('[tiktok] could not ask for the status:', err);
      data = {};
    }
    const status = String(data.status ?? '');
    if (status === 'PUBLISH_COMPLETE') return { publishId, state: 'done' };
    if (status === 'FAILED') throw new Error(explainFailure(String(data.fail_reason ?? '')));
    if (Date.now() > until) return { publishId, state: 'processing' };
    await new Promise((r) => setTimeout(r, every));
  }
}

function explainFailure(reason: string): string {
  const known: Record<string, string> = {
    file_format_check_failed: 'TikTok godtog inte videofilen.',
    duration_check_failed: 'Videon är för lång eller för kort för TikTok.',
    frame_rate_check_failed: 'TikTok godtog inte bildfrekvensen.',
    spam_risk_too_many_posts: 'TikTok tar inte emot fler inlägg från kontot i dag.',
    spam_risk_user_banned_from_posting: 'TikTok har stängt av uppladdning för kontot.',
    spam_risk_text: 'TikTok godtog inte texten.',
    spam_risk: 'TikTok stoppade inlägget som misstänkt spam.',
    auth_removed: 'Appen har inte längre åtkomst till kontot. Koppla det igen.',
    publish_cancelled: 'Publiceringen avbröts.',
  };
  return known[reason] ?? `TikTok kunde inte publicera videon${reason ? ` (${reason})` : ''}.`;
}

// ---------------------------------------------------------------------------
// The upload queue: one at a time.

const globalForUploads = globalThis as unknown as { __autoClipperTiktokUploads?: Queue };
const uploadQueue = (globalForUploads.__autoClipperTiktokUploads ??= new Queue(1));

function setUpload(jobId: string, clipId: string, upload: TiktokUpload): void {
  const job = jobStore.get(jobId);
  if (!job?.clips) return;
  jobStore.update(jobId, { clips: job.clips.map((c) => (c.id === clipId ? { ...c, tiktok: upload } : c)) });
}

/** Queue a post of the clip's current video. Throws if it can't start. */
export function queueTiktokUpload(jobId: string, clip: RenderedClip, meta: TiktokRequest): TiktokUpload {
  if (!tiktokAccountStatus().connected) throw new Error('Inget TikTok-konto är kopplat. Koppla det under Inställningar.');
  if (clip.tiktok && (clip.tiktok.status === 'queued' || clip.tiktok.status === 'uploading')) {
    throw new Error('Klippet laddas redan upp.');
  }
  if (clip.renderState && clip.renderState.status !== 'error') throw new Error('Vänta tills klippet är renderat.');
  const source = path.join(jobOutputDir(jobId), path.basename(clip.filename));
  if (!fs.existsSync(source)) throw new Error('Klippets videofil finns inte.');
  // Keep this version even if the clip is rendered again meanwhile.
  const copy = path.join(/* turbopackIgnore: true */ config.workDir, `${jobId}-tiktok-${clip.id}.mp4`);
  fs.mkdirSync(path.dirname(copy), { recursive: true });
  fs.rmSync(copy, { force: true });
  try {
    fs.linkSync(source, copy);
  } catch {
    fs.copyFileSync(source, copy);
  }
  const base = { title: meta.title, privacy: meta.privacy, filename: clip.filename };
  const now = () => new Date().toISOString();
  const queued: TiktokUpload = { ...base, status: 'queued', at: now() };
  setUpload(jobId, clip.id, queued);
  uploadQueue.push(async () => {
    let publishId: string | undefined;
    try {
      setUpload(jobId, clip.id, { ...base, status: 'uploading', progress: 0, at: now() });
      const done = await uploadToTiktok(copy, meta, {
        onPublishId: (id) => {
          publishId = id;
        },
        onProgress: (progress) => setUpload(jobId, clip.id, { ...base, status: 'uploading', progress, publishId, at: now() }),
      });
      setUpload(jobId, clip.id, { ...base, status: done.state, publishId: done.publishId, at: now() });
    } catch (err) {
      console.error(`[tiktok] posting ${jobId}/${clip.id} failed:`, err);
      const message = err instanceof Error ? err.message.split('\n')[0] : String(err);
      setUpload(jobId, clip.id, { ...base, status: 'error', error: message, publishId, at: now() });
    } finally {
      fs.rmSync(copy, { force: true });
    }
  });
  return queued;
}
