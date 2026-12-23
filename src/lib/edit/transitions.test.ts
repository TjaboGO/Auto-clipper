import { test } from 'node:test';
import assert from 'node:assert/strict';
import { glitchActive, glitchChain, glitchPixels, swipeFilter, swipeOffset } from './transitions';

test('a swipe slides out to the left before a cut and in from the right after it', () => {
  const cuts = [2, 5];
  assert.equal(swipeOffset(cuts, 1.5), 0);
  assert.ok(swipeOffset(cuts, 1.98) < -0.3);
  assert.ok(Math.abs(swipeOffset(cuts, 2) - 1) < 1e-9);
  assert.ok(swipeOffset(cuts, 2.1) > 0 && swipeOffset(cuts, 2.1) < 0.2);
  assert.equal(swipeOffset(cuts, 2.3), 0);
});

test('the swipe filter is a padded strip cut out where the picture should be', () => {
  const filter = swipeFilter([2], 1080, 1920);
  assert.match(filter, /^pad=w=3240:h=1920:x=1080:y=0:color=black,crop=w=1080:h=1920:x='1080\*\(1-max\(-1,min\(1,/);
  assert.match(filter, /gte\(t,1\.9\)\*lt\(t,2\)\*pow\(\(t-1\.9\)\/0\.1,2\)/);
  assert.match(filter, /avgblur=sizeX=30:sizeY=1:enable=/);
});

test('a glitch is on just around each cut', () => {
  assert.equal(glitchActive([2], 1.9), false);
  assert.equal(glitchActive([2], 1.97), true);
  assert.equal(glitchActive([2], 2.11), true);
  assert.equal(glitchActive([2], 2.2), false);
  const chain = glitchChain([2], 1080, 1920);
  assert.match(chain, /^rgbashift=rh=22:bh=-22:enable='between\(t,1\.96,2\.12\)',split=3\[glbase\]\[gl0\]\[gl1\];/);
  assert.match(chain, /\[glbase\]\[gls0\]overlay=x=49:y=576:enable=/);
});

test('glitch pixels split red and blue and move the bands', () => {
  const w = 100;
  const h = 100;
  const data = new Uint8ClampedArray(w * h * 4);
  // A white vertical line at x = 50.
  for (let y = 0; y < h; y++) data.set([255, 255, 255, 255], (y * w + 50) * 4);
  glitchPixels(data, w, h);
  const at = (x: number, y: number) => [...data.slice((y * w + x) * 4, (y * w + x) * 4 + 3)];
  // Outside the bands: red moved 2 px right, blue 2 px left, green stays.
  assert.deepEqual(at(52, 0), [255, 0, 0]);
  assert.deepEqual(at(48, 0), [0, 0, 255]);
  assert.deepEqual(at(50, 0), [0, 255, 0]);
  // In the first band (y 30-37) the shifted picture is also 5 px to the right.
  assert.deepEqual(at(55, 32), [0, 255, 0]);
});
