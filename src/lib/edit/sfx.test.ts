import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sfxBySound, sfxEvents } from './sfx';

const kept = [
  { start: 10, end: 12 },
  { start: 13, end: 14.5 },
  { start: 15, end: 15.2 },
  { start: 16, end: 20 },
];

test('sounds play at the cuts, the emojis and the title, a whoosh peaking on the cut', () => {
  const events = sfxEvents({ cuts: 'whoosh', emojis: true, title: 'ding', volume: 0.6 }, kept, [1, 5.5], true, 7.7);
  assert.deepEqual(events, [
    { sound: 'ding', at: 0 },
    { sound: 'pop', at: 1 },
    // Cuts at 2, 3.5 and 3.7: the last is too close to the one before.
    { sound: 'whoosh', at: 1.8 },
    { sound: 'whoosh', at: 3.3 },
    { sound: 'pop', at: 5.5 },
  ]);
  assert.deepEqual(sfxBySound(events), [
    { sound: 'ding', times: [0] },
    { sound: 'pop', times: [1, 5.5] },
    { sound: 'whoosh', times: [1.8, 3.3] },
  ]);
});

test('no title, no emojis or nothing chosen: no sounds', () => {
  assert.deepEqual(sfxEvents({ cuts: 'none', emojis: false, title: 'ding', volume: 0.6 }, kept, [1], false, 7.7), []);
  assert.deepEqual(sfxEvents(undefined, kept, [1], true, 7.7), []);
  // Moments past the end of the clip are left out.
  assert.deepEqual(sfxEvents({ cuts: 'pop', emojis: false, title: 'none', volume: 0.6 }, kept, [], false, 3), [{ sound: 'pop', at: 2 }]);
});
