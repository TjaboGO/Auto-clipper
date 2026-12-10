import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildGraphicsGraph, buildRenderGraph, keyframesToCropXExpr, type RenderGraphInput } from './renderGraph';
import { framePanels, progressRect } from './edit/layout';

const source = { width: 1920, height: 1080, duration: 600, hasAudio: true };
const captionsFilter = "ass=filename='clip.ass'";

function input(patch: Partial<RenderGraphInput>): RenderGraphInput {
  return {
    source,
    out: { w: 1080, h: 1920 },
    layout: 'single',
    keyframes: [{ t: 0, cx: 0.5, cut: true }],
    kept: [{ start: 0, end: 5 }],
    length: 5,
    hasAudio: true,
    captionsFilter,
    ...patch,
  };
}

test('a single keyframe is a fixed crop position, clamped to the frame', () => {
  assert.equal(keyframesToCropXExpr([{ t: 0, cx: 0.5, cut: true }], 606, 1920), '657');
  assert.equal(keyframesToCropXExpr([{ t: 0, cx: 0.01, cut: true }], 606, 1920), '0');
  assert.equal(keyframesToCropXExpr([{ t: 0, cx: 0.99, cut: true }], 606, 1920), '1314');
});

test('cuts jump and pans interpolate between keyframes', () => {
  const expr = keyframesToCropXExpr(
    [
      { t: 0, cx: 0.25, cut: true },
      { t: 2, cx: 0.3, cut: false }, // pan
      { t: 5, cx: 0.75, cut: true }, // cut
    ],
    606,
    1920,
  );
  assert.equal(expr, 'if(lt(t,2),177+96*(t-0)/2,if(lt(t,5),273,1137))');
});

test('single layout: an even 9:16 crop, captions, and the audio as it is', () => {
  const { graph, maps } = buildRenderGraph(input({}));
  assert.equal(graph, `[0:v]crop=w=606:h=1080:x='657':y=0,scale=1080:1920,setsar=1,${captionsFilter}[vout]`);
  assert.deepEqual(maps, ['-map', '[vout]', '-map', '0:a:0']);
});

test('other formats crop to their own shape', () => {
  const square = buildRenderGraph(input({ out: { w: 1080, h: 1080 } })).graph;
  assert.match(square, /^\[0:v\]crop=w=1080:h=1080:x='420':y=0,scale=1080:1080,/);
  // A portrait source in 16:9: a fixed band a bit above the middle.
  const band = buildRenderGraph(
    input({ source: { ...source, width: 1080, height: 1920 }, out: { w: 1920, h: 1080 } }),
  ).graph;
  assert.match(band, /^\[0:v\]crop=w=1080:h=606:x=0:y=460,scale=1920:1080,/);
});

test('fit layout: the whole frame over a blurred copy of itself', () => {
  const { graph } = buildRenderGraph(
    input({ layout: 'fit', source: { ...source, width: 1080, height: 1350 } }),
  );
  assert.match(graph, /^\[0:v\]split=2\[bgsrc\]\[fgsrc\];\[bgsrc\]scale=108:192:force_original_aspect_ratio=increase,crop=108:192,boxblur=4:2,scale=1080:1920,lutyuv=y=val\*0\.7\[bg\];/);
  assert.match(graph, /\[fgsrc\]scale=1080:1350\[fg\];\[bg\]\[fg\]overlay=0:285,setsar=1,/);
});

test('split layout stacks two crops of half the output height', () => {
  const source = { width: 1920, height: 1080, duration: 60, hasAudio: true };
  const panels = framePanels({
    layout: 'split',
    source,
    out: { w: 1080, h: 1920 },
    analysis: {
      start: 0,
      end: 10,
      auto: 'split',
      keyframes: [{ t: 0, cx: 0.5, cut: true }],
      split: {
        top: { keyframes: [{ t: 0, cx: 0.2, cut: true }], y: 0.1, h: 0.5 },
        bottom: { keyframes: [{ t: 0, cx: 0.8, cut: true }], y: 0.9, h: 0.5 }, // y too low: clamped
      },
    },
    swap: false,
    panelSize: null,
  });
  const { graph } = buildRenderGraph(input({ layout: 'split', panels }));
  // 540 px tall crops (half the frame), 9:8 wide: 606 px.
  assert.match(graph, /^\[0:v\]split=2\[in0\]\[in1\];/);
  assert.match(graph, /\[in0\]crop=w=606:h=540:x='81':y=108,scale=1080:960,setsar=1\[part0\]/);
  assert.match(graph, /\[in1\]crop=w=606:h=540:x='1233':y=540,scale=1080:960,setsar=1\[part1\]/);
  assert.match(graph, /\[part0\]\[part1\]xstack=inputs=2:layout=0_0\|0_960,setsar=1,ass=.*\[vout\]$/);
});

test('a facecam: the webcam on top, cut to its panel; the game below, clear of the webcam', () => {
  const source = { width: 1920, height: 1080, duration: 60, hasAudio: true };
  const panels = framePanels({
    layout: 'facecam',
    source,
    out: { w: 1080, h: 1920 },
    analysis: {
      start: 0,
      end: 10,
      auto: 'facecam',
      keyframes: [{ t: 0, cx: 0.5, cut: true }],
      split: null,
      facecam: {
        // 480 x 270 px in the bottom-left corner: 16:9, so it gets 1080 x 606.
        cam: { x: 0, y: 0.75, w: 0.25, h: 0.25 },
        found: 'border',
        kind: 'game',
        face: [{ t: 0, cx: 0.12, cut: true }],
        faceY: 0.85,
        content: [{ t: 0, cx: 0.5, cut: true }, { t: 2, cx: 0.6, cut: false }],
      },
    },
    swap: false,
    panelSize: null,
  });
  assert.ok(panels);
  const [camera, game] = panels;
  assert.deepEqual(camera.dest, { x: 0, y: 0, w: 1080, h: 606 });
  assert.equal(camera.role, 'camera');
  assert.ok(camera.w <= 480 && camera.h <= 270 && camera.y >= 810, JSON.stringify(camera));
  assert.deepEqual(game.dest, { x: 0, y: 606, w: 1080, h: 1314 });
  // The game's crop starts right of the webcam (480 px, plus a little room), so the face isn't in it twice.
  assert.equal(game.minX, 519);
  const { graph } = buildRenderGraph(input({ layout: 'facecam', panels }));
  assert.match(graph, /xstack=inputs=2:layout=0_0\|0_606,setsar=1,/);
  // The game pans from the middle (held right of the webcam) to the right.
  assert.match(graph, /\[in1\]crop=w=886:h=1080:x='if\(lt\(t,2\),519\+190\*\(t-0\)\/2,709\)':y=0,scale=1080:1314/);
});

test('cuts keep only the kept frames, close the gaps and join the audio with fades', () => {
  const { graph, maps } = buildRenderGraph(
    input({ kept: [{ start: 0, end: 2 }, { start: 3, end: 5 }] }),
  );
  assert.match(graph, /,select='between\(t,0,2\)\+between\(t,3,5\)',setpts='\(T-\(0\+gte\(T,3\)\*1\)\)\/TB',ass=/);
  assert.match(graph, /;\[0:a:0\]asplit=2\[a0\]\[a1\];/);
  assert.match(graph, /\[a0\]atrim=start=0:end=2,asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0\.01,afade=t=out:st=1\.99:d=0\.01\[b0\]/);
  assert.match(graph, /\[a1\]atrim=start=3:end=5,.*\[b1\];\[b0\]\[b1\]concat=n=2:v=0:a=1\[aout\]$/);
  assert.deepEqual(maps, ['-map', '[vout]', '-map', '[aout]']);
});

test('a clip whose first word was removed starts later, audio included', () => {
  const { graph, maps } = buildRenderGraph(input({ kept: [{ start: 0.5, end: 5 }] }));
  assert.match(graph, /select='between\(t,0\.5,5\)',setpts='\(T-\(0\.5\)\)\/TB'/);
  assert.match(graph, /;\[0:a:0\]atrim=start=0\.5:end=5,.*\[b0\]$/);
  assert.deepEqual(maps, ['-map', '[vout]', '-map', '[b0]']);
});

test('no audio track: video only', () => {
  const { maps } = buildRenderGraph(input({ hasAudio: false, kept: [{ start: 0, end: 2 }, { start: 3, end: 5 }] }));
  assert.deepEqual(maps, ['-map', '[vout]']);
});

test('a logo goes on top of the picture, under the captions', () => {
  const { graph } = buildRenderGraph(input({ logo: { rect: { x: 850, y: 43, w: 187, h: 94 }, opacity: 0.8 } }));
  assert.match(graph, /\[base\];\[1:v\]scale=187:94,format=rgba,colorchannelmixer=aa=0\.8\[logo\];/);
  assert.match(graph, /\[base\]\[logo\]overlay=850:43,ass=filename='clip\.ass'\[vout\]/);
  // Without a logo the graph doesn't mention a second input.
  assert.doesNotMatch(buildRenderGraph(input({})).graph, /1:v/);
});

test('background music is faded, ducked under the speech and mixed in', () => {
  const { graph, maps } = buildRenderGraph(input({ kept: [{ start: 0, end: 4 }, { start: 5, end: 9 }], music: { input: 1, volume: 0.3 } }));
  assert.match(graph, /;\[1:a\]volume=0\.3,afade=t=in:st=0:d=1,afade=t=out:st=6\.5:d=1\.5\[music\]/);
  assert.match(graph, /;\[aout\]asplit=2\[voice\]\[key\];\[music\]\[key\]sidechaincompress=[^;]*\[ducked\]/);
  assert.match(graph, /;\[voice\]\[ducked\]amix=inputs=2:duration=first[^;]*\[mixed\]$/);
  assert.deepEqual(maps, ['-map', '[vout]', '-map', '[mixed]']);
  // A clip without sound gets just the music.
  const silent = buildRenderGraph(input({ hasAudio: false, music: { input: 1, volume: 0.3 } }));
  assert.deepEqual(silent.maps, ['-map', '[vout]', '-map', '[music]']);
});

test('a progress bar fills up over the finished clip, under the captions', () => {
  const progress = { color: '#FFD400', rect: progressRect({ w: 1080, h: 1920 }, 'bottom') };
  assert.deepEqual(progress.rect, { x: 0, y: 1908, w: 1080, h: 12 });
  // Two kept parts: 4 s of finished clip.
  const { graph } = buildRenderGraph(input({ progress, kept: [{ start: 0, end: 1 }, { start: 2, end: 5 }] }));
  assert.match(graph, /\[vbase\];color=c=0xFFD400:s=1080x12:r=30:d=5\[pbar\];\[vbase\]\[pbar\]overlay=x='-w\+W\*min\(1,t\/4\)':y=1908:eof_action=repeat:shortest=1\[vp\];\[vp\]ass=filename='clip\.ass'\[vout\]/);
  // With a logo too, and at the top.
  const top = { color: '#FFFFFF', rect: progressRect({ w: 1080, h: 1920 }, 'top') };
  const withLogo = buildRenderGraph(input({ progress: top, logo: { rect: { x: 850, y: 43, w: 187, h: 94 }, opacity: 1 } })).graph;
  assert.match(withLogo, /\[base\]\[logo\]overlay=850:43\[vl\];color=c=0xFFFFFF:s=1080x12:r=30:d=6\[pbar\];\[vl\]\[pbar\]overlay=x='-w\+W\*min\(1,t\/5\)':y=0/);
  // Without it nothing changes.
  assert.doesNotMatch(buildRenderGraph(input({})).graph, /pbar/);
});

test('the graphics layer for the project export keeps everything see-through', () => {
  const graph = buildGraphicsGraph(
    { out: { w: 1080, h: 1920 }, captionsFilter, progress: { color: '#FF0000', rect: { y: 1908, h: 12 } }, emojis: [] },
    10,
  );
  assert.equal(
    graph,
    "color=c=0xFF0000:s=1080x12:r=30:d=11[pbar];[0:v][pbar]overlay=x='-w+W*min(1,t/10)':y=1908:eof_action=repeat:shortest=1:format=auto[vp];" +
      "[vp]ass=filename='clip.ass':alpha=1,format=yuva444p10le[vout]",
  );
  assert.equal(buildGraphicsGraph({ out: { w: 1080, h: 1920 }, captionsFilter }, 10), "[0:v]ass=filename='clip.ass':alpha=1,format=yuva444p10le[vout]");
});

test('a gliding zoom goes through zoompan at a steady frame rate, a jump stays an overlay', () => {
  const glide = { factor: 1.2, spans: [{ start: 1, end: 3, ramp: 0.25 }] };
  const { graph } = buildRenderGraph(input({ zoom: { plan: glide, rate: '30000/1001' } }));
  assert.match(graph, /,fps=30000\/1001,zoompan=z='1\+0\.2\*\(clip\(\(it-1\)\/0\.25,0,1\)\*clip\(\(it-1\)\/0\.25,0,1\)\*\(3-2\*clip/);
  assert.match(graph, /:x='\(iw-iw\/zoom\)\*0\.5':y='\(ih-ih\/zoom\)\*0\.4':d=1:s=1080x1920:fps=30000\/1001,setsar=1,trim=end=5/);
  const jump = buildRenderGraph(input({ zoom: { plan: { factor: 1.2, spans: [{ start: 1, end: 3, ramp: 0 }] } } })).graph;
  assert.match(jump, /\[wide\]\[closer\]overlay=0:0:enable='between\(t,1,3\)'/);
  assert.doesNotMatch(jump, /zoompan/);
});

test('flashes at the cuts are a white box switched on around each cut', () => {
  const { graph } = buildRenderGraph(input({ flash: [{ start: 1.97, end: 2.09 }, { start: 3.47, end: 3.59 }] }));
  assert.match(graph, /drawbox=x=0:y=0:w=iw:h=ih:color=white@0\.45:t=fill:enable='between\(t,1\.97,2\.09\)\+between\(t,3\.47,3\.59\)'/);
});

test('sound effects are delayed to their moments and mixed over the clip sound', () => {
  const sfx = { sounds: [{ input: 3, times: [0, 2.5] }, { input: 4, times: [1.2] }], volume: 0.5 };
  const { graph, maps } = buildRenderGraph(input({ sfx }));
  assert.match(graph, /\[3:a\]aformat=sample_rates=48000:channel_layouts=stereo,volume=0\.5,asplit=2\[sx0_0\]\[sx0_1\]/);
  assert.match(graph, /\[sx0_1\]adelay=delays=2500:all=1\[sd0_1\]/);
  assert.match(graph, /\[4:a\]aformat=sample_rates=48000:channel_layouts=stereo,volume=0\.5\[sx1_0\];\[sx1_0\]adelay=delays=1200:all=1\[sd1_0\]/);
  assert.match(graph, /\[sd0_0\]\[sd0_1\]\[sd1_0\]amix=inputs=3:duration=longest:dropout_transition=0:normalize=0\[sfx\]/);
  assert.match(graph, /\[0:a:0\]\[sfx\]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0\.95\[final\]/);
  assert.deepEqual(maps, ['-map', '[vout]', '-map', '[final]']);
  // Without sound of its own, the effects are padded to the clip's length.
  const silent = buildRenderGraph(input({ sfx, hasAudio: false }));
  assert.match(silent.graph, /\[sfx\]apad=whole_dur=5,atrim=end=5\[final\]/);
  // Nothing chosen: the graph is as before.
  assert.doesNotMatch(buildRenderGraph(input({})).graph, /adelay/);
});
