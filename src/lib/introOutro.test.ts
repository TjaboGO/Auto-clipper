import { test } from 'node:test';
import assert from 'node:assert/strict';
import { joinGraph } from './introOutro';

test('intro, clip and outro are fitted to the clip format and joined with their sound', () => {
  const graph = joinGraph(
    [
      { duration: 2, hasAudio: false },
      { duration: 10, hasAudio: true },
      { duration: 1.5, hasAudio: true },
    ],
    1080,
    1920,
    '30',
  );
  assert.match(graph, /\[0:v\]scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:\(ow-iw\)\/2:\(oh-ih\)\/2:black,setsar=1,fps=30,format=yuv420p\[v0\]/);
  // Silence for the part without sound, as long as the part.
  assert.match(graph, /anullsrc=r=48000:cl=stereo,atrim=end=2\[a0\]/);
  assert.match(graph, /\[1:a\]aresample=48000,aformat=channel_layouts=stereo\[a1\]/);
  assert.match(graph, /\[v0\]\[a0\]\[v1\]\[a1\]\[v2\]\[a2\]concat=n=3:v=1:a=1\[vout\]\[aout\]$/);
});
