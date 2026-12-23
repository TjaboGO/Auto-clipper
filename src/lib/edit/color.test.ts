import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyColor, colorFilter, COLOR_LOOKS, gradePixels, vignetteBrightness } from './color';

test('black and white takes all colour away, warm adds red and takes blue', () => {
  const [r, g, b] = applyColor('bw', [200, 60, 40]);
  assert.ok(r === g && g === b);
  const warm = applyColor('warm', [128, 128, 128]);
  assert.ok(warm[0] > warm[2] + 10);
  const cool = applyColor('cool', [128, 128, 128]);
  assert.ok(cool[2] > cool[0] + 10);
});

test('the preview pixels get the same colours as one colour at a time', () => {
  for (const look of COLOR_LOOKS.map((l) => l.id)) {
    const data = new Uint8ClampedArray([200, 60, 40, 255, 250, 240, 20, 128]);
    gradePixels(data, look);
    assert.deepEqual([...data.slice(0, 3)], applyColor(look, [200, 60, 40]), look);
    assert.deepEqual([...data.slice(4, 7)], applyColor(look, [250, 240, 20]), look);
    assert.equal(data[7], 128, 'see-through stays');
  }
});

test('only a chosen look gives a filter, and only film darkens the corners', () => {
  assert.equal(colorFilter('none'), null);
  assert.equal(colorFilter(undefined), null);
  assert.match(colorFilter('film')!, /vignette=angle=0\.6283/);
  assert.doesNotMatch(colorFilter('warm')!, /vignette/);
  assert.equal(vignetteBrightness(0), 1);
  assert.ok(Math.abs(vignetteBrightness(1) - 0.428) < 0.001);
});
