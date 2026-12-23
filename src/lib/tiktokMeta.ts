// What a clip is posted with on TikTok, checked against TikTok's rules for
// apps that post: the account holder picks who sees it (no default), allows
// comments, duet and stitch themselves (off by default), says if it's
// promotion, and agrees to the music terms. Plain functions, no Node.
import type { TiktokPrivacy } from './types';

/** TikTok counts the caption in UTF-16 units. */
export const TIKTOK_TITLE_MAX = 2200;

export const TIKTOK_PRIVACY_LABELS: Record<TiktokPrivacy, string> = {
  PUBLIC_TO_EVERYONE: 'Alla',
  MUTUAL_FOLLOW_FRIENDS: 'Vänner (ni följer varandra)',
  FOLLOWER_OF_CREATOR: 'Följare',
  SELF_ONLY: 'Bara jag',
};

export const MUSIC_TERMS_URL = 'https://www.tiktok.com/legal/page/global/music-usage-confirmation/en';
export const BRANDED_POLICY_URL = 'https://www.tiktok.com/legal/page/global/bc-policy/en';

/** What TikTok says about the connected account, for the form. */
export interface TiktokCreator {
  nickname: string;
  username: string;
  avatarUrl?: string;
  privacyOptions: TiktokPrivacy[];
  commentDisabled: boolean;
  duetDisabled: boolean;
  stitchDisabled: boolean;
  maxSeconds: number;
}

export interface TiktokRequest {
  title: string;
  privacy: TiktokPrivacy;
  allowComment: boolean;
  allowDuet: boolean;
  allowStitch: boolean;
  /** Promoting your own business. */
  yourBrand: boolean;
  /** A paid partnership with someone else. */
  brandedContent: boolean;
}

export function cleanTiktokTitle(raw: string): string {
  const text = raw.replace(/\r\n?/g, '\n').trim();
  if (text.length <= TIKTOK_TITLE_MAX) return text;
  const cut = text.slice(0, TIKTOK_TITLE_MAX);
  // Don't leave half of an emoji (a surrogate pair) at the end.
  return /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut.trimEnd();
}

/** The form's starting text: the clip's caption and hashtags. */
export function tiktokDefaultTitle(clip: { caption: string; hashtags: string[] }): string {
  const tags = clip.hashtags.map((h) => `#${h.replace(/^#+/, '').replace(/\s+/g, '')}`).filter((h) => h.length > 1);
  return cleanTiktokTitle([clip.caption.trim(), tags.join(' ')].filter(Boolean).join(' '));
}

/** Check a request from the form against the account. Returns an error message if something is wrong. */
export function sanitizeTiktokRequest(raw: unknown, creator: TiktokCreator, durationSec: number): TiktokRequest | string {
  const body = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  if (durationSec > creator.maxSeconds) {
    return `Klippet är för långt för ditt konto (max ${creator.maxSeconds} sekunder).`;
  }
  const privacy = body.privacy as TiktokPrivacy;
  if (!creator.privacyOptions.includes(privacy)) return 'Välj vem som ska kunna se videon.';
  const yourBrand = body.yourBrand === true;
  const brandedContent = body.brandedContent === true;
  if (body.disclose === true && !yourBrand && !brandedContent) return 'Välj vilken sorts reklam det är, eller stäng av reklammärkningen.';
  if (brandedContent && privacy === 'SELF_ONLY') return 'Betalt samarbete kan inte vara privat. Välj en annan synlighet.';
  if (body.agreed !== true) return 'Du måste godkänna TikToks villkor för musik.';
  return {
    title: cleanTiktokTitle(typeof body.title === 'string' ? body.title : ''),
    privacy,
    allowComment: body.allowComment === true && !creator.commentDisabled,
    allowDuet: body.allowDuet === true && !creator.duetDisabled,
    allowStitch: body.allowStitch === true && !creator.stitchDisabled,
    yourBrand,
    brandedContent,
  };
}

const MB = 1024 * 1024;
/** TikTok takes chunks of 5-64 MB (the last up to 128 MB). */
const SINGLE_MAX = 64 * MB;
const CHUNK = 32 * MB;

/** How to cut a file of `size` bytes into TikTok's chunks: byte ranges, inclusive. */
export function tiktokChunks(size: number): { chunkSize: number; ranges: [number, number][] } {
  if (size <= SINGLE_MAX) return { chunkSize: size, ranges: [[0, size - 1]] };
  const count = Math.floor(size / CHUNK);
  const ranges: [number, number][] = [];
  for (let i = 0; i < count; i++) ranges.push([i * CHUNK, i === count - 1 ? size - 1 : (i + 1) * CHUNK - 1]);
  return { chunkSize: CHUNK, ranges };
}
