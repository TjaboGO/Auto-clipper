import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanTiktokTitle, sanitizeTiktokRequest, tiktokChunks, tiktokDefaultTitle, type TiktokCreator } from './tiktokMeta';

const creator: TiktokCreator = {
  nickname: 'Testare',
  username: 'testare',
  privacyOptions: ['PUBLIC_TO_EVERYONE', 'SELF_ONLY'],
  commentDisabled: false,
  duetDisabled: true,
  stitchDisabled: false,
  maxSeconds: 60,
};
const ok = { title: 'Hej', privacy: 'SELF_ONLY', agreed: true };

test('nobody is picked for you, and everything is off until you turn it on', () => {
  assert.equal(sanitizeTiktokRequest({ ...ok, privacy: undefined }, creator, 30), 'Välj vem som ska kunna se videon.');
  assert.equal(sanitizeTiktokRequest({ ...ok, privacy: 'FOLLOWER_OF_CREATOR' }, creator, 30), 'Välj vem som ska kunna se videon.');
  assert.equal(sanitizeTiktokRequest({ ...ok, agreed: false }, creator, 30), 'Du måste godkänna TikToks villkor för musik.');
  const r = sanitizeTiktokRequest(ok, creator, 30);
  assert.ok(typeof r !== 'string');
  assert.deepEqual([r.allowComment, r.allowDuet, r.allowStitch, r.yourBrand, r.brandedContent], [false, false, false, false, false]);
  // Duet is off on the account, so asking for it does nothing.
  const all = sanitizeTiktokRequest({ ...ok, allowComment: true, allowDuet: true, allowStitch: true }, creator, 30);
  assert.ok(typeof all !== 'string');
  assert.deepEqual([all.allowComment, all.allowDuet, all.allowStitch], [true, false, true]);
});

test('promotion must say which kind, and a paid partnership cannot be private', () => {
  assert.match(String(sanitizeTiktokRequest({ ...ok, disclose: true }, creator, 30)), /sorts reklam/);
  assert.match(String(sanitizeTiktokRequest({ ...ok, disclose: true, brandedContent: true }, creator, 30)), /inte vara privat/);
  const r = sanitizeTiktokRequest({ ...ok, privacy: 'PUBLIC_TO_EVERYONE', disclose: true, brandedContent: true, yourBrand: true }, creator, 30);
  assert.ok(typeof r !== 'string' && r.brandedContent && r.yourBrand);
  assert.match(String(sanitizeTiktokRequest(ok, creator, 75)), /för långt/);
});

test('the caption starts with the hashtags and stays within 2200', () => {
  assert.equal(tiktokDefaultTitle({ caption: 'Titta här', hashtags: ['#pengar', 'tur och tid'] }), 'Titta här #pengar #turochtid');
  const long = `${'a'.repeat(2199)}💸💸`;
  const cut = cleanTiktokTitle(long);
  assert.ok(cut.length <= 2200);
  assert.ok(!/[\uD800-\uDBFF]$/.test(cut), 'no half emoji');
});

test('big files are cut into chunks TikTok accepts', () => {
  const MB = 1024 * 1024;
  assert.deepEqual(tiktokChunks(3 * MB), { chunkSize: 3 * MB, ranges: [[0, 3 * MB - 1]] });
  assert.equal(tiktokChunks(64 * MB).ranges.length, 1);
  const { chunkSize, ranges } = tiktokChunks(150 * MB + 7);
  assert.equal(ranges.length, Math.floor((150 * MB + 7) / chunkSize));
  assert.equal(ranges[0][0], 0);
  assert.equal(ranges[ranges.length - 1][1], 150 * MB + 6);
  for (const [i, [a, b]] of ranges.entries()) {
    const length = b - a + 1;
    assert.ok(length >= 5 * MB && length <= (i === ranges.length - 1 ? 128 : 64) * MB);
    if (i) assert.equal(a, ranges[i - 1][1] + 1);
  }
});
