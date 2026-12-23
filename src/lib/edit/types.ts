// Types for the clip editor. Everything in src/lib/edit is plain TypeScript
// without Node imports, so the browser (live preview) and the server (the
// real render) share the exact same logic.

import type { CustomFont } from './fonts';
import type { CutTransition, ZoomLevel, ZoomStyle } from './zoom';
import type { SfxSettings } from './sfx';
import type { ColorLook } from './color';

export type AspectRatio = '9:16' | '1:1' | '4:5' | '16:9';

/**
 * How a clip is framed:
 *  - auto: picks one of the others from what's in the picture
 *  - fill: always follow one person (crop)
 *  - fit: the whole frame, with a blurred copy behind it
 *  - split: two people stacked, one on top and one below
 *  - facecam: a webcam over gameplay: the camera on top, the game below
 *  - screen: a webcam over a screen recording: the screen on top, the face below
 *  - group: 3-4 people, each in their own part of the frame
 */
export type LayoutMode = 'auto' | 'fill' | 'fit' | 'split' | 'facecam' | 'screen' | 'group';

export type CaptionPresetId = 'karaoke' | 'box' | 'pop' | 'word' | 'clean' | 'bounce' | 'reveal' | 'neon';

/** A caption font that comes with the app (see edit/fonts.ts). */
export type BuiltInFontId =
  | 'montserrat'
  | 'anton'
  | 'bebas'
  | 'poppins'
  | 'archivo'
  | 'luckiest'
  | 'bangers'
  | 'titan'
  | 'marker'
  | 'inter'
  | 'rubik'
  | 'oswald'
  | 'barlow'
  | 'nunito'
  | 'fredoka'
  | 'lilita'
  | 'kanit'
  | 'caveat'
  | 'pacifico'
  | 'pixel';

/** A caption font: one that comes with the app, or one you uploaded ("u-" + its id). */
export type FontId = BuiltInFontId | `u-${string}`;

export interface CaptionSettings {
  enabled: boolean;
  preset: CaptionPresetId;
  font: FontId;
  /** Multiplies the normal caption size (1 = default). */
  size: number;
  /** Vertical center of the captions as a share of the frame height, or null = automatic. */
  position: number | null;
  textColor: string; // #rrggbb
  /** The word being said right now (its text, or its box in the Box style). */
  highlightColor: string;
  /** Words the user marked to stand out. */
  emphasisColor: string;
  uppercase: boolean;
  /** At most this many words on screen at once. */
  maxWords: number;
  /** Show the emojis put on words (see WordOverride.emoji). */
  emojis: boolean;
}

/** A headline shown at the top of the clip (Opus calls it the hook). */
export interface TitleSettings {
  enabled: boolean;
  text: string;
  duration: 'intro' | 'all';
}

export type LogoCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

/** Your logo on the clip (the image itself is in the brand kit). */
export interface LogoSettings {
  enabled: boolean;
  corner: LogoCorner;
  /** Width, as a share of the frame's width. */
  size: number;
  /** 0.2-1 */
  opacity: number;
}

/** A thin bar along the top or bottom that fills up as the clip plays. */
export interface ProgressBarSettings {
  enabled: boolean;
  color: string; // #rrggbb
  position: 'top' | 'bottom';
}

/** Changes to one word of the transcript. */
export interface WordOverride {
  /** Corrected spelling shown in the captions. */
  text?: string;
  /** Kept in the video but left out of the captions. */
  hidden?: boolean;
  /** Shown in the emphasis colour. */
  emphasis?: boolean;
  /** An emoji that pops up above the captions when the word is said (see edit/emoji.ts). */
  emoji?: string;
}

/**
 * Manual framing from time `t` on (source seconds): a fixed crop centered at
 * `cx` (0..1 across the source width), or null to follow the speaker again.
 * Applies until the next key.
 */
export interface ReframeKey {
  t: number;
  cx: number | null;
}

/** Everything the user changed about one clip. All times are source seconds. */
export interface ClipEdit {
  v: 1;
  start: number;
  end: number;
  /** Word ids cut out of the video. */
  deleted: string[];
  removeFillers: boolean;
  removePauses: boolean;
  words: Record<string, WordOverride>;
  captions: CaptionSettings;
  title: TitleSettings;
  aspect: AspectRatio;
  layout: LayoutMode;
  /** Split screen: put the person on the right on top. Facecam and screen: put the camera / screen at the bottom. */
  splitSwap: boolean;
  /**
   * Facecam: how much of the frame's height the camera gets. Screen: how
   * much the screen gets. null = automatic.
   */
  panelSize: number | null;
  reframe: ReframeKey[];
  logo: LogoSettings;
  /** The captions in another language, or null for the spoken one. */
  translation: CaptionTranslation | null;
  /** Automatic punch-in zooms (follow-the-speaker layout only), see edit/zoom.ts. */
  zoom: ZoomLevel;
  /** Background music, or null. */
  music: ClipMusic | null;
  /** Stock video over parts of the clip. */
  broll: BrollItem[];
  /** A bar that shows how far into the clip you are. */
  progress: ProgressBarSettings;
  /** How the automatic zoom moves: glides, or jumps (older clips: jumps). */
  zoomStyle: ZoomStyle;
  /** What happens at the cuts. */
  transition: CutTransition;
  /** Sound effects at the cuts, the emojis and the title. */
  sfx: SfxSettings;
  /** Colour grade of the picture (edit/color.ts). */
  color: ColorLook;
  /** Your own videos before and after the clip (ids in the brand kit), or null. */
  intro: string | null;
  outro: string | null;
}

/** Translated captions: each transcript sentence (by its index) in another language. */
export interface CaptionTranslation {
  /** Language code, see CAPTION_LANGUAGES. */
  lang: string;
  segments: Record<string, string>;
}

/** "Min stil": how your clips look, saved from the editor and used for new clips. */
export interface BrandStyle {
  captions: CaptionSettings;
  title: Pick<TitleSettings, 'enabled' | 'duration'>;
  logo: LogoSettings;
  /** Missing in styles saved before these existed: the clip keeps its own. */
  zoom?: ZoomLevel;
  zoomStyle?: ZoomStyle;
  transition?: CutTransition;
  progress?: ProgressBarSettings;
  /** The pace: cut filler sounds and pauses (missing: the clip keeps its own). */
  removeFillers?: boolean;
  removePauses?: boolean;
  sfx?: SfxSettings;
  color?: ColorLook;
  intro?: string | null;
  outro?: string | null;
  savedAt: string;
}

/** A named look you saved (Mallar): like Min stil, and you can have several. */
export interface StyleTemplate extends BrandStyle {
  /** "t-" + random hex. */
  id: string;
  name: string;
  /** Made from a video you liked: what the AI saw, and what the app can't do (yet). */
  origin?: StyleOrigin;
}

export interface StyleOrigin {
  kind: 'video';
  /** The video's title or file name. */
  from: string;
  /** A few sentences on the style. */
  summary: string;
  /** Things to do by hand (B-roll, music) and things the app can't do yet. */
  notes: string[];
}

/** The logo image in the brand kit. `version` changes when it's replaced. */
export interface LogoImage {
  width: number;
  height: number;
  version: string;
}

/** A short video you uploaded, to put before (intro) or after (outro) the clips. */
export interface BrandClip {
  /** "v-" + a hash of the file. */
  id: string;
  name: string;
  /** The stored file (H.264 .mp4) in the brand kit. */
  file: string;
  /** Seconds. */
  duration: number;
  width: number;
  height: number;
  addedAt: string;
}

/** A music track you uploaded, for under the clips. */
export interface MusicTrack {
  /** "m-" + a hash of the file. */
  id: string;
  name: string;
  /** The stored file (AAC in .m4a) in the brand kit. */
  file: string;
  /** Seconds. */
  duration: number;
  addedAt: string;
}

/** A stock video from Pexels, as found by a search. */
export interface BrollVideo {
  /** "pexels-" + its Pexels id. */
  id: string;
  /** The file in storage/broll once downloaded ("pexels-<id>.mp4"). */
  file: string;
  width: number;
  height: number;
  /** Seconds. */
  duration: number;
  /** A still from it. */
  thumb: string;
  /** Who filmed it (Pexels asks for credit), and their page. */
  author: string;
  authorUrl: string;
  /** The video's page on Pexels. */
  pageUrl: string;
  /** Where the file is downloaded from. */
  download: string;
}

/** Stock video over part of a clip: from a word on, for `duration` seconds of the finished clip. */
export interface BrollItem {
  video: BrollVideo;
  wordId: string;
  duration: number;
  /** What it was found with. */
  query: string;
}

/** Background music under a clip: which of your tracks, and how loud. */
export interface ClipMusic {
  track: string;
  /** 0.05-1: the music's level (it is turned down more while someone talks). */
  volume: number;
}

/** Your brand kit, as the editor, upload form and settings page see it. */
export interface BrandInfo {
  fonts: CustomFont[];
  logo: LogoImage | null;
  style: BrandStyle | null;
  /** Missing in brand kits from before music. */
  music?: MusicTrack[];
  /** Your intro and outro videos (missing in older brand kits). */
  clips?: BrandClip[];
  /** Your saved templates (missing in older brand kits). */
  templates?: StyleTemplate[];
}

/** One transcript word as the editor sees it. */
export interface EditorWord {
  /** `${segment}:${index in segment}` - stable whichever way the word was timed. */
  id: string;
  text: string;
  start: number; // source seconds
  end: number;
  seg: number;
  /** Timed by Whisper (true) or estimated from Gemini's sentence times. */
  exact: boolean;
  /** A filler sound: eh, öh, um, hmm ... */
  filler: boolean;
}

export interface CropKeyframe {
  t: number; // seconds
  cx: number; // normalized 0..1 horizontal crop center
  /** true: jump to cx at t. false: pan smoothly from the previous keyframe. */
  cut: boolean;
}

/** One person's crop in a split screen: pans with them, fixed zoom. */
export interface SplitHalf {
  keyframes: CropKeyframe[];
  /** Top of the crop, as a share of the frame height. */
  y: number;
  /** Crop height, as a share of the frame height. */
  h: number;
}

/** A part of the source frame, as shares (0..1) of its width and height. */
export interface SourceRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A webcam box over gameplay or a screen recording. */
export interface FacecamInfo {
  /** The webcam's box in the source. */
  cam: SourceRect;
  /** 'border': its edges were found in the picture. 'guess': a box around the face. */
  found: 'border' | 'guess';
  /** What's around it: moving gameplay, or a mostly still screen (slides, code, a website). */
  kind: 'game' | 'screen';
  /** The face's horizontal position over time. t = source seconds. */
  face: CropKeyframe[];
  /** The face's vertical center, as a share of the source height. */
  faceY: number;
  /** Crop keyframes that follow the action around the webcam. t = source seconds. */
  content: CropKeyframe[];
}

/** One of 3-4 people for the group layout. */
export interface GroupPerson {
  /** Where they are over time. t = source seconds. */
  keyframes: CropKeyframe[];
  /** Face center and height, as shares of the source height. */
  faceY: number;
  faceH: number;
}

/** What the analysis picks when nobody has chosen a layout. */
export type AutoLayout = 'single' | 'split' | 'facecam' | 'screen' | 'group';

/** The face analysis of a stretch of the source (scripts/smart_crop.py). */
export interface FramingAnalysis {
  start: number; // source seconds analysed
  end: number;
  /** What looks best without any input. */
  auto: AutoLayout;
  /** Crop keyframes that follow whoever is talking. t = source seconds. */
  keyframes: CropKeyframe[];
  /** The two main people, if there are two. t = source seconds. */
  split: { top: SplitHalf; bottom: SplitHalf } | null;
  /** One person in a webcam box, if it looks like that (missing in older analyses). */
  facecam?: FacecamInfo | null;
  /** 3-4 people on screen most of the time, left to right (missing in older analyses). */
  group?: GroupPerson[] | null;
}

export interface SourceInfo {
  width: number; // as displayed (rotation applied)
  height: number;
  duration: number;
  hasAudio: boolean;
}

/** What the editor needs to know about a clip, besides the user's edits. */
export interface ClipEditorData {
  v: 1;
  /** The stretch of the source the editor works in (the clip plus some context). */
  window: { start: number; end: number };
  words: EditorWord[];
  source: SourceInfo;
  analysis: FramingAnalysis | null;
}

export interface TimeRange {
  start: number;
  end: number;
}
