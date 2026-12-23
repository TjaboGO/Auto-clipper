'use client';

import { useTr } from '@/components/i18n';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  downloadBroll,
  fetchPexels,
  logoUrl,
  saveStyle,
  saveTemplate,
  searchBroll,
  uploadFont,
  uploadLogo,
  uploadMusic,
  type PexelsStatus,
} from '@/components/brandApi';
import { AspectIcon, CaptionPresetPicker } from '@/components/CaptionStyleParts';
import { FileButton } from '@/components/FileButton';
import { CAPTION_FONTS, cssFontFamily, type CaptionFont } from '@/lib/edit/fonts';
import {
  ASPECT_LABELS,
  defaultCamShare,
  defaultScreenShare,
  OUTPUT_SIZES,
  PANEL_SIZE_RANGE,
  splitAllowed,
  type ResolvedLayout,
} from '@/lib/edit/layout';
import { BROLL_DURATION, captionPreset, DEFAULT_MUSIC_VOLUME, LOGO_CORNERS, presetCaptions, styleOf, withStyle } from '@/lib/edit/presets';
import { CAPTION_LANGUAGES, captionLanguage } from '@/lib/edit/translation';
import { CUT_TRANSITIONS, ZOOM_LEVELS, ZOOM_STYLES } from '@/lib/edit/zoom';
import { BUILT_IN_LOOKS } from '@/lib/edit/looks';
import { sfxSound } from '@/lib/edit/sfx';
import { applyColor, COLOR_LOOKS, type ColorLook } from '@/lib/edit/color';
import { playSfx } from './sfxPlayer';
import type {
  AspectRatio,
  BrandInfo,
  BrandStyle,
  BrollItem,
  BrollVideo,
  CaptionSettings,
  ClipEdit,
  FramingAnalysis,
  LayoutMode,
  LogoCorner,
  LogoSettings,
  SourceInfo,
} from '@/lib/edit/types';
import { formatOffset, formatTime } from './format';

type Tab = 'text' | 'layout' | 'title' | 'logo' | 'sound' | 'broll';

const CORNER_LABELS: Record<LogoCorner, string> = {
  'top-left': 'Uppe till vänster',
  'top-right': 'Uppe till höger',
  'bottom-left': 'Nere till vänster',
  'bottom-right': 'Nere till höger',
};

interface SettingsPanelProps {
  /** How many cuts the clip has (removed words and pauses). */
  cuts: number;
  edit: ClipEdit;
  set: (edit: ClipEdit, key?: string) => void;
  analysis: FramingAnalysis | null;
  resolved: { layout: ResolvedLayout; note?: string };
  /** Where the captions go unless moved (share of the height). */
  captionAuto: number;
  source: SourceInfo;
  /** Whether manual framing makes sense (the crop moves sideways). */
  canCrop: boolean;
  cropMode: boolean;
  onCropMode: (on: boolean) => void;
  /** Playhead, source time. */
  time: number;
  fontsReady: boolean;
  /** Your fonts, logo and "Min stil". */
  brand: BrandInfo;
  onBrand: (brand: BrandInfo) => void;
  /** The clip's sentences (for editing their translations). */
  sentences: { id: number; text: string }[];
  /** Translate the captions into a language (puts the translation in the edit). */
  onTranslate: (lang: string) => Promise<void>;
  /** Let the AI put emojis on words; returns how many. */
  onSuggestEmojis: () => Promise<number>;
  /** Hook titles from the AI. */
  onSuggestHooks: () => Promise<string[]>;
  /** A cover image from source time `at`; returns its address. */
  onCover: (at: number, title: boolean) => Promise<string>;
  /** The best moments for a cover (a big, sharp face), with small previews. */
  onSuggestMoments: () => Promise<{ t: number; url: string; face: boolean }[]>;
  /** The word at the playhead (where new B-roll starts), or null. */
  anchor: { id: string; text: string } | null;
  /** The transcript words, for naming where B-roll starts. */
  wordText: (id: string) => string;
  /** Let the AI add B-roll; returns how many. */
  onSuggestBroll: () => Promise<number>;
}

/** A strip of sample colours (skin, sky, grass, red) as a look shows them. */
function swatch(look: ColorLook): string {
  const samples: [number, number, number][] = [[224, 172, 140], [110, 170, 230], [90, 160, 90], [210, 70, 60]];
  return `linear-gradient(90deg, ${samples.map((s, i) => `rgb(${applyColor(look, s).join(',')}) ${i * 25}% ${(i + 1) * 25}%`).join(', ')})`;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-400">{title}</h3>
      {children}
    </section>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-3 text-sm cursor-pointer">
      <span>{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${checked ? 'bg-accent-500' : 'bg-base-700'}`}
      >
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${checked ? 'left-[22px]' : 'left-0.5'}`} />
      </button>
    </label>
  );
}

/** A slider whose drag counts as one undo step. */
function Slider(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
  onChange: (v: number, key: string) => void;
}) {
  const key = useRef(`${props.label}-0`);
  const begin = () => {
    key.current = `${props.label}-${Date.now()}`;
  };
  return (
    <label className="block text-sm">
      <span className="flex justify-between mb-1">
        <span>{props.label}</span>
        <span className="text-gray-400 tabular-nums">{props.format(props.value)}</span>
      </span>
      <input
        type="range"
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        onPointerDown={begin}
        onKeyDown={begin}
        onChange={(e) => props.onChange(Number(e.target.value), key.current)}
        className="w-full accent-accent-500"
      />
    </label>
  );
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string, key: string) => void }) {
  const key = useRef(`${label}-0`);
  const swatches = ['#FFFFFF', '#FFD700', '#FFE14D', '#4ADE80', '#22D3EE', '#7C5CFF', '#F472B6', '#FF4D4D'];
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-sm">
        <span>{label}</span>
        <input
          type="color"
          value={value.toLowerCase()}
          onFocus={() => (key.current = `${label}-${Date.now()}`)}
          onChange={(e) => onChange(e.target.value.toUpperCase(), key.current)}
          className="h-7 w-10 cursor-pointer rounded border border-base-700 bg-transparent"
          aria-label={label}
        />
      </div>
      <div className="flex gap-1.5">
        {swatches.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => onChange(c, `${label}-${Date.now()}`)}
            className={`h-5 w-5 rounded-full border ${value === c ? 'border-white ring-2 ring-accent-500' : 'border-base-700'}`}
            style={{ background: c }}
            aria-label={`${label}: ${c}`}
          />
        ))}
      </div>
    </div>
  );
}

function FontButton(props: { font: CaptionFont; active: boolean; fontsReady: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      title={props.font.label}
      className={`rounded-md border px-2 py-1.5 text-left text-sm truncate ${props.active ? 'border-accent-500 bg-accent-500/10' : 'border-base-700 hover:border-base-600'}`}
      style={{ fontFamily: props.fontsReady ? `"${cssFontFamily(props.font)}"` : undefined }}
    >
      {props.font.label}
    </button>
  );
}

export function SettingsPanel(props: SettingsPanelProps) {
  const tr = useTr();
  const { edit, set } = props;
  const [tab, setTab] = useState<Tab>('text');
  const captions = edit.captions;
  const preset = captionPreset(captions.preset);
  const setCaptions = (patch: Partial<CaptionSettings>, key?: string) =>
    set({ ...edit, captions: { ...captions, ...patch } }, key);
  const splitPossible = !!props.analysis?.split && splitAllowed(edit.aspect);
  const facecam = props.analysis?.facecam ?? null;
  const camPossible = !!facecam && splitAllowed(edit.aspect);
  const groupSize = props.analysis?.group?.length ?? 0;
  const { brand, onBrand } = props;
  const [busy, setBusy] = useState<'font' | 'logo' | 'style' | 'translate' | 'emoji' | 'music' | 'broll' | 'hooks' | 'cover' | 'moments' | null>(null);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const setLogo = (patch: Partial<LogoSettings>, key?: string) => set({ ...edit, logo: { ...edit.logo, ...patch } }, key);

  async function run(what: 'font' | 'logo' | 'style' | 'translate' | 'emoji' | 'music' | 'broll' | 'hooks' | 'cover' | 'moments', job: () => Promise<string | null>) {
    setBusy(what);
    setMessage(null);
    try {
      const text = await job();
      if (text) setMessage({ text });
    } catch (err) {
      setMessage({ text: err instanceof Error ? err.message : String(err), error: true });
    } finally {
      setBusy(null);
    }
  }

  const addFont = (file: File) =>
    run('font', async () => {
      const { font, brand: next } = await uploadFont(file);
      onBrand(next);
      setCaptions({ font: font.id });
      return font.nordic
        ? tr('{0} är tillagt.', font.label)
        : tr('{0} är tillagt, men saknar å, ä eller ö. De bokstäverna visas med ett annat typsnitt.', font.label);
    });

  const addLogo = (file: File) =>
    run('logo', async () => {
      onBrand(await uploadLogo(file));
      setLogo({ enabled: true });
      return tr('Loggan är uppladdad. Den gäller alla klipp där du slår på den.');
    });

  // Saved looks: Min stil and your templates.
  const looks = [
    ...(brand.style ? [{ id: 'mine', name: tr('Min stil'), style: brand.style, own: true }] : []),
    ...(brand.templates ?? []).map((t) => ({ id: t.id, name: t.name, style: t as BrandStyle, own: true })),
    ...BUILT_IN_LOOKS.map((l) => ({ id: l.id, name: l.name, style: { ...l.style, savedAt: '' } as BrandStyle, own: false })),
  ];
  const [lookId, setLookId] = useState<string>(brand.style ? 'mine' : (brand.templates?.[0]?.id ?? BUILT_IN_LOOKS[0].id));
  const look = looks.find((l) => l.id === lookId) ?? looks[0];
  const [lookName, setLookName] = useState<string | null>(null);
  const [hooks, setHooks] = useState<string[]>([]);
  const [cover, setCover] = useState<string | null>(null);
  const [coverTitle, setCoverTitle] = useState(true);
  const [moments, setMoments] = useState<{ t: number; url: string; face: boolean }[]>([]);
  const saveLook = (rawName: string) =>
    run('style', async () => {
      const name = rawName.trim() || tr('Min stil');
      if (name.toLowerCase() === 'min stil' || name.toLowerCase() === tr('Min stil').toLowerCase()) {
        onBrand(await saveStyle(styleOf(edit)));
        setLookId('mine');
        setLookName(null);
        return tr('Sparad som Min stil. Välj den när du skapar klipp, så får de den här looken.');
      }
      const next = await saveTemplate(name, styleOf(edit));
      onBrand(next);
      setLookId(next.templates?.find((t) => t.name.toLowerCase() === name.toLowerCase())?.id ?? 'mine');
      setLookName(null);
      return tr('Sparad som mallen {0}. Välj den när du skapar klipp, eller använd den på andra klipp här.', name);
    });

  const [pexels, setPexels] = useState<PexelsStatus | null>(null);
  const [brollQuery, setBrollQuery] = useState('');
  const [brollResults, setBrollResults] = useState<BrollVideo[] | null>(null);
  useEffect(() => {
    if (tab === 'broll' && !pexels) fetchPexels().then(setPexels).catch(() => setPexels({ configured: false, fromEnv: false }));
  }, [tab, pexels]);
  const searchPexels = () =>
    run('broll', async () => {
      setBrollResults(await searchBroll(brollQuery, edit.aspect === '16:9' ? 'landscape' : edit.aspect === '1:1' ? 'square' : 'portrait'));
      return null;
    });
  const addBroll = (video: BrollVideo) =>
    run('broll', async () => {
      if (!props.anchor) throw new Error(tr('Spola till ett ord i klippet där videon ska börja.'));
      const ready = await downloadBroll(video);
      set({ ...edit, broll: [...edit.broll, { video: ready, wordId: props.anchor.id, duration: BROLL_DURATION.default, query: brollQuery }] });
      return tr('Videon visas från "{0}".', props.anchor.text);
    });
  const setBroll = (i: number, patch: Partial<BrollItem>, key?: string) =>
    set({ ...edit, broll: edit.broll.map((b, k) => (k === i ? { ...b, ...patch } : b)) }, key);
  const tracks = brand.music ?? [];
  const addMusic = (file: File) =>
    run('music', async () => {
      const { track, brand: next } = await uploadMusic(file);
      onBrand(next);
      set({ ...edit, music: { track: track.id, volume: edit.music?.volume ?? DEFAULT_MUSIC_VOLUME } });
      return tr('{0} är uppladdad och ligger under klippet.', track.name);
    });
  const removeEmojis = () => {
    const words: ClipEdit['words'] = {};
    for (const [id, { emoji: _emoji, ...rest }] of Object.entries(edit.words)) {
      if (Object.keys(rest).length > 0) words[id] = rest;
    }
    set({ ...edit, words });
  };
  const translation = edit.translation;
  const translateTo = (lang: string) => {
    if (!lang) {
      set({ ...edit, translation: null });
      setMessage({ text: tr('Texten visas på originalspråket igen.') });
      return;
    }
    run('translate', async () => {
      await props.onTranslate(lang);
      return tr('Översatt till {0}. Rätta meningarna här under om något blev fel.', tr(captionLanguage(lang)?.label ?? lang).toLowerCase());
    });
  };
  const setSentence = (id: number, text: string) => {
    if (!translation) return;
    set({ ...edit, translation: { ...translation, segments: { ...translation.segments, [String(id)]: text } } }, `translation-${id}`);
  };

  const applyLook = () => {
    if (!look) return;
    set(withStyle(edit, look.style, !!brand.logo));
    setMessage({ text: tr('{0} är använd på klippet.', tr(look.name)) });
  };

  const layouts: { id: LayoutMode; label: string; hint: string; disabled?: boolean }[] = [
    { id: 'auto', label: 'Auto', hint: tr('Väljer själv utifrån vad som syns i bilden') },
    { id: 'fill', label: tr('Följ talaren'), hint: tr('Beskär runt den som pratar') },
    { id: 'fit', label: tr('Hela bilden'), hint: tr('Hela videon, suddig bakgrund runt om') },
    {
      id: 'split',
      label: tr('Split screen'),
      hint: splitPossible ? tr('Två personer, en upptill och en nedtill') : tr('Kräver två personer i bild (och inte 16:9)'),
      disabled: !splitPossible,
    },
    {
      id: 'facecam',
      label: tr('Spel med facecam'),
      hint: camPossible ? tr('Kameran upptill, spelet nedtill') : tr('Kräver en webbkamera eller en ensam person i bild (och inte 16:9)'),
      disabled: !camPossible,
    },
    {
      id: 'screen',
      label: tr('Skärm med ansikte'),
      hint: camPossible ? tr('Skärmen upptill, personen nedtill') : tr('Kräver en webbkamera eller en ensam person i bild (och inte 16:9)'),
      disabled: !camPossible,
    },
    {
      id: 'group',
      label: tr('Grupp'),
      hint: groupSize >= 3 ? tr('{0} personer, var och en i sin ruta', groupSize) : tr('Kräver 3-4 personer i bild'),
      disabled: groupSize < 3,
    },
  ];
  const out = OUTPUT_SIZES[edit.aspect];
  const stackLayout = props.resolved.layout === 'facecam' || props.resolved.layout === 'screen';
  const panelValue =
    edit.panelSize ??
    (props.resolved.layout === 'facecam' && facecam ? defaultCamShare(props.source, out, facecam) : defaultScreenShare(props.source, out));

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="flex items-center gap-1.5 mb-3">
        <span className="text-xs font-semibold uppercase tracking-wide text-gray-400 mr-auto whitespace-nowrap">{tr('Stil')}</span>
        {looks.length > 0 && lookName === null && (
          <>
            <select
              value={look?.id}
              onChange={(e) => setLookId(e.target.value)}
              aria-label={tr('Sparad stil')}
              className="min-w-0 max-w-[9rem] rounded-md bg-base-800 px-2 py-1 text-xs"
            >
              {looks.some((l) => l.own) && (
                <optgroup label={tr('Dina')}>
                  {looks.filter((l) => l.own).map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label={tr('Färdiga stilar')}>
                {looks.filter((l) => !l.own).map((l) => (
                  <option key={l.id} value={l.id}>
                    {tr(l.name)}
                  </option>
                ))}
              </optgroup>
            </select>
            <button
              type="button"
              onClick={applyLook}
              className="rounded-md px-2.5 py-1 text-xs font-medium bg-base-800 hover:bg-base-700"
              title={tr('Ge klippet den sparade stilen: text, rubrik, logga, zoom och förloppsstapel')}
            >{tr('Använd')}</button>
          </>
        )}
        {lookName === null ? (
          <button
            type="button"
            onClick={() => setLookName(look && look.own && look.id !== 'mine' ? look.name : tr('Min stil'))}
            disabled={busy === 'style'}
            className="rounded-md px-2.5 py-1 text-xs font-medium bg-base-800 hover:bg-base-700 disabled:opacity-50"
            title={tr('Spara klippets stil som Min stil eller som en mall med eget namn')}
          >{tr('Spara ...')}</button>
        ) : (
          <form
            className="flex items-center gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              saveLook(lookName);
            }}
          >
            <input
              value={lookName}
              onChange={(e) => setLookName(e.target.value)}
              maxLength={40}
              autoFocus
              aria-label={tr('Namn på stilen')}
              placeholder={tr('Min stil')}
              className="w-28 rounded-md bg-base-800 px-2 py-1 text-xs"
            />
            <button type="submit" disabled={busy === 'style'} className="rounded-md px-2.5 py-1 text-xs font-semibold bg-accent-500 hover:bg-accent-400 disabled:opacity-50">
              {busy === 'style' ? tr('Sparar ...') : tr('Spara')}
            </button>
            <button type="button" onClick={() => setLookName(null)} className="rounded-md px-1.5 py-1 text-xs text-gray-400 hover:text-white" aria-label={tr('Avbryt')}>
              ✕
            </button>
          </form>
        )}
      </div>
      {message && (
        <p
          role="status"
          className={`mb-3 rounded-md px-3 py-2 text-xs ${message.error ? 'bg-red-500/15 text-red-200' : 'bg-accent-500/15 text-accent-300'}`}
        >
          {tr(message.text)}
        </p>
      )}
      <div className="flex gap-1 p-1 rounded-lg bg-base-900 mb-4" role="tablist">
        {(
          [
            ['text', tr('Text')],
            ['layout', tr('Bild')],
            ['title', tr('Rubrik')],
            ['logo', tr('Logga')],
            ['sound', tr('Ljud')],
            ['broll', 'B-roll'],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`flex-1 rounded-md py-1.5 text-sm font-medium ${tab === id ? 'bg-base-700 text-white' : 'text-gray-400 hover:text-white'}`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto space-y-6 pr-1 pb-4">
        {tab === 'text' && (
          <>
            <Toggle label={tr('Visa undertexter')} checked={captions.enabled} onChange={(v) => setCaptions({ enabled: v })} />
            <Section title={tr('Emojis')}>
              <Toggle label={tr('Visa emojis')} checked={captions.emojis !== false} onChange={(v) => setCaptions({ emojis: v })} />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy === 'emoji'}
                  onClick={() =>
                    run('emoji', async () => {
                      const count = await props.onSuggestEmojis();
                      return tr('AI:n satte {0} {1}. Byt eller ta bort en genom att markera ordet i transkriptet.', count, count === 1 ? 'emoji' : 'emojis');
                    })
                  }
                  className="rounded-md px-2.5 py-1 text-xs font-medium bg-base-800 hover:bg-base-700 disabled:opacity-50"
                >
                  {busy === 'emoji' ? tr('Letar ...') : tr('Föreslå emojis med AI')}
                </button>
                {Object.values(edit.words).some((o) => o.emoji) && (
                  <button
                    type="button"
                    onClick={removeEmojis}
                    className="rounded-md px-2.5 py-1 text-xs text-gray-300 hover:text-white"
                  >{tr('Ta bort alla')}</button>
                )}
              </div>
              <p className="text-xs text-gray-500">{tr('Markera ett ord i transkriptet för att välja en egen emoji.')}</p>
            </Section>
            <Section title={tr('Språk')}>
              <div className="flex gap-2">
                <select
                  aria-label={tr('Textens språk')}
                  value={translation?.lang ?? ''}
                  disabled={busy === 'translate'}
                  onChange={(e) => translateTo(e.target.value)}
                  className="min-w-0 flex-1 rounded-md bg-base-800 px-2 py-1.5 text-sm disabled:opacity-50"
                >
                  <option value="">{tr('Originalspråket')}</option>
                  {CAPTION_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {tr(l.label)}
                    </option>
                  ))}
                </select>
                {translation && (
                  <button
                    type="button"
                    onClick={() => translateTo(translation.lang)}
                    disabled={busy === 'translate'}
                    className="rounded-md px-2.5 py-1 text-xs font-medium bg-base-800 hover:bg-base-700 disabled:opacity-50"
                    title={tr('Översätt på nytt, till exempel efter att du ändrat klippets start eller slut')}
                  >{tr('Översätt igen')}</button>
                )}
              </div>
              {busy === 'translate' && <p className="text-xs text-gray-400">{tr('Översätter ...')}</p>}
              {translation && (
                <details className="rounded-md bg-base-900 px-2 py-1.5">
                  <summary className="cursor-pointer text-xs text-gray-300">{tr('Rätta översättningen')}</summary>
                  <ul className="mt-2 space-y-2">
                    {props.sentences.map((s) => (
                      <li key={s.id} className="space-y-1">
                        <p className="text-[11px] text-gray-500">{s.text}</p>
                        <textarea
                          rows={2}
                          value={translation.segments[String(s.id)] ?? ''}
                          placeholder={tr('Inte översatt, visas på originalspråket')}
                          onChange={(e) => setSentence(s.id, e.target.value)}
                          className="w-full resize-y rounded bg-base-800 px-2 py-1 text-xs"
                        />
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </Section>
            <Section title={tr('Stil')}>
              <CaptionPresetPicker
                value={captions.preset}
                onChange={(id) => set({ ...edit, captions: presetCaptions(id, captions) })}
                fontsReady={props.fontsReady}
              />
            </Section>
            <Section title={tr('Typsnitt')}>
              <div className="grid grid-cols-2 gap-1.5">
                {CAPTION_FONTS.map((f) => (
                  <FontButton
                    key={f.id}
                    font={f}
                    active={captions.font === f.id}
                    fontsReady={props.fontsReady}
                    onClick={() => setCaptions({ font: f.id })}
                  />
                ))}
              </div>
              {brand.fonts.length > 0 && (
                <>
                  <p className="text-xs text-gray-400 pt-1">{tr('Dina typsnitt')}</p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {brand.fonts.map((f) => (
                      <FontButton
                        key={f.id}
                        font={f}
                        active={captions.font === f.id}
                        fontsReady={props.fontsReady}
                        onClick={() => setCaptions({ font: f.id })}
                      />
                    ))}
                  </div>
                </>
              )}
              <FileButton accept=".ttf,.otf,font/ttf,font/otf" busy={busy === 'font'} onFile={addFont}>{tr('+ Eget typsnitt (.ttf, .otf)')}</FileButton>
            </Section>
            <Slider
              label={tr('Storlek')}
              value={captions.size}
              min={0.5}
              max={2}
              step={0.05}
              format={(v) => `${Math.round(v * 100)} %`}
              onChange={(v, key) => setCaptions({ size: v }, key)}
            />
            <div className="space-y-1">
              <Slider
                label={tr('Placering')}
                value={captions.position ?? props.captionAuto}
                min={0.05}
                max={0.95}
                step={0.01}
                format={(v) => (captions.position === null ? 'Auto' : v < 0.34 ? tr('Upptill') : v > 0.66 ? tr('Nertill') : tr('Mitten'))}
                onChange={(v, key) => setCaptions({ position: v }, key)}
              />
              {captions.position !== null && (
                <button type="button" onClick={() => setCaptions({ position: null })} className="text-xs text-accent-300 hover:text-accent-400">{tr('Automatisk placering')}</button>
              )}
            </div>
            {captions.preset !== 'word' && (
              <Slider
                label={tr('Ord åt gången')}
                value={captions.maxWords}
                min={1}
                max={8}
                step={1}
                format={(v) => String(v)}
                onChange={(v, key) => setCaptions({ maxWords: v }, key)}
              />
            )}
            <Toggle label={tr('Versaler')} checked={captions.uppercase} onChange={(v) => setCaptions({ uppercase: v })} />
            <Section title={tr('Färger')}>
              <div className="space-y-3">
                <ColorField label={tr('Text')} value={captions.textColor} onChange={(v, key) => setCaptions({ textColor: v }, key)} />
                {preset.usesHighlight && (
                  <ColorField
                    label={captions.preset === 'box' ? tr('Rutan') : captions.preset === 'neon' ? tr('Glöden') : tr('Ordet som sägs')}
                    value={captions.highlightColor}
                    onChange={(v, key) => setCaptions({ highlightColor: v }, key)}
                  />
                )}
                <ColorField
                  label={tr('Markerade ord')}
                  value={captions.emphasisColor}
                  onChange={(v, key) => setCaptions({ emphasisColor: v }, key)}
                />
              </div>
            </Section>
          </>
        )}

        {tab === 'layout' && (
          <>
            <Section title={tr('Format')}>
              <div className="grid grid-cols-2 gap-1.5">
                {(Object.keys(ASPECT_LABELS) as AspectRatio[]).map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => set({ ...edit, aspect: a })}
                    className={`flex items-center gap-2 rounded-md border px-2 py-2 text-sm ${edit.aspect === a ? 'border-accent-500 bg-accent-500/10' : 'border-base-700 hover:border-base-600'}`}
                  >
                    <AspectIcon aspect={a} />
                    {tr(ASPECT_LABELS[a])}
                  </button>
                ))}
              </div>
            </Section>
            <Section title={tr('Layout')}>
              <div className="space-y-1.5">
                {layouts.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    disabled={l.disabled}
                    onClick={() => set({ ...edit, layout: l.id, panelSize: l.id === edit.layout ? edit.panelSize : null })}
                    className={`w-full rounded-md border px-3 py-2 text-left disabled:opacity-40 disabled:cursor-not-allowed ${edit.layout === l.id ? 'border-accent-500 bg-accent-500/10' : 'border-base-700 hover:border-base-600'}`}
                  >
                    <span className="block text-sm font-medium">{tr(l.label)}</span>
                    <span className="block text-xs text-gray-400">{tr(l.hint)}</span>
                  </button>
                ))}
              </div>
              {props.resolved.note && <p className="text-xs text-amber-300">{props.resolved.note}</p>}
            </Section>
            {props.resolved.layout === 'split' && (
              <Toggle label={tr('Byt plats på personerna')} checked={edit.splitSwap} onChange={(v) => set({ ...edit, splitSwap: v })} />
            )}
            <Section title={tr('Automatisk zoom')}>
              <div className="grid grid-cols-4 gap-1.5">
                {ZOOM_LEVELS.map((z) => (
                  <button
                    key={z.id}
                    type="button"
                    onClick={() => set({ ...edit, zoom: z.id })}
                    className={`rounded-md border px-2 py-1.5 text-sm ${edit.zoom === z.id ? 'border-accent-500 bg-accent-500/10' : 'border-base-700 hover:border-base-600'}`}
                  >
                    {tr(z.label)}
                  </button>
                ))}
              </div>
              {edit.zoom !== 'off' && (
                <div className="grid grid-cols-2 gap-1.5">
                  {ZOOM_STYLES.map((z) => (
                    <button
                      key={z.id}
                      type="button"
                      onClick={() => set({ ...edit, zoomStyle: z.id })}
                      className={`rounded-md border px-2 py-1 text-xs ${edit.zoomStyle === z.id ? 'border-accent-500 bg-accent-500/10' : 'border-base-700 hover:border-base-600'}`}
                    >
                      {tr(z.label)}
                    </button>
                  ))}
                </div>
              )}
              <p className="text-xs text-gray-400">
                {props.resolved.layout !== 'single'
                  ? tr('Zoomen fungerar bara med layouten Följ talaren.')
                  : edit.zoomStyle === 'smooth'
                    ? tr('Bilden glider närmare varannan mening och på markerade ord.')
                    : tr('Bilden hoppar närmare varannan mening och på markerade ord, som när man klipper mellan två kameravinklar.')}
              </p>
            </Section>
            <Section title={tr('Vid klippen')}>
              <div className="grid grid-cols-3 gap-1.5">
                {CUT_TRANSITIONS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    title={tr(c.hint)}
                    onClick={() => set({ ...edit, transition: c.id })}
                    className={`rounded-md border px-2 py-1.5 text-xs ${edit.transition === c.id ? 'border-accent-500 bg-accent-500/10' : 'border-base-700 hover:border-base-600'}`}
                  >
                    {tr(c.label)}
                  </button>
                ))}
              </div>
              <p className="text-xs text-gray-400">
                {tr(CUT_TRANSITIONS.find((c) => c.id === edit.transition)?.hint ?? '')}
                {edit.transition === 'punch' && props.resolved.layout !== 'single' ? tr(' Fungerar bara med layouten Följ talaren.') : ''}
                {edit.transition !== 'none' && props.cuts === 0 ? tr(' Klippet har inga klipp än: ta bort ord eller pauser.') : ''}
              </p>
            </Section>
            <Section title={tr('Färg')}>
              <div className="grid grid-cols-4 gap-1.5">
                {COLOR_LOOKS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => set({ ...edit, color: c.id })}
                    className={`rounded-md border p-1.5 text-xs ${edit.color === c.id ? 'border-accent-500 bg-accent-500/10' : 'border-base-700 hover:border-base-600'}`}
                  >
                    <span className="block h-4 rounded-sm mb-1" style={{ background: swatch(c.id) }} aria-hidden />
                    {tr(c.label)}
                  </button>
                ))}
              </div>
            </Section>
            <Section title={tr('Förloppsstapel')}>
              <Toggle
                label={tr('Visa hur långt klippet har kommit')}
                checked={edit.progress.enabled}
                onChange={(v) => set({ ...edit, progress: { ...edit.progress, enabled: v } })}
              />
              {edit.progress.enabled && (
                <div className="flex items-center gap-3">
                  <ColorField
                    label={tr('Färg')}
                    value={edit.progress.color}
                    onChange={(v, key) => set({ ...edit, progress: { ...edit.progress, color: v } }, key)}
                  />
                  <div className="grid grid-cols-2 gap-1.5 ml-auto">
                    {(['top', 'bottom'] as const).map((pos) => (
                      <button
                        key={pos}
                        type="button"
                        onClick={() => set({ ...edit, progress: { ...edit.progress, position: pos } })}
                        className={`rounded-md border px-2 py-1 text-xs ${edit.progress.position === pos ? 'border-accent-500 bg-accent-500/10' : 'border-base-700 hover:border-base-600'}`}
                      >
                        {pos === 'top' ? tr('Uppe') : tr('Nere')}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </Section>
            {stackLayout && facecam && (
              <Section title={props.resolved.layout === 'facecam' ? tr('Kameran') : tr('Skärmen')}>
                {facecam.found === 'guess' && (
                  <p className="text-xs text-amber-300/90">{tr('Hittade ingen tydlig ram runt kameran, så rutan är uppskattad runt ansiktet.')}</p>
                )}
                <Slider
                  label={props.resolved.layout === 'facecam' ? tr('Kamerans storlek') : tr('Skärmens storlek')}
                  value={panelValue}
                  min={PANEL_SIZE_RANGE.min}
                  max={PANEL_SIZE_RANGE.max}
                  step={0.01}
                  format={(v) => (edit.panelSize == null ? tr('Auto ({0} %)', Math.round(v * 100)) : `${Math.round(v * 100)} %`)}
                  onChange={(v, key) => set({ ...edit, panelSize: v }, key)}
                />
                {edit.panelSize != null && (
                  <button type="button" onClick={() => set({ ...edit, panelSize: null })} className="text-xs text-accent-300 hover:text-accent-400">{tr('Automatisk storlek')}</button>
                )}
                <Toggle
                  label={props.resolved.layout === 'facecam' ? tr('Kameran nedtill') : tr('Skärmen nedtill')}
                  checked={edit.splitSwap}
                  onChange={(v) => set({ ...edit, splitSwap: v })}
                />
              </Section>
            )}
            {props.canCrop && props.resolved.layout === 'single' && (
              <Section title={tr('Beskärning')}>
                <p className="text-xs text-gray-400">{tr('Bilden följer den som pratar. Vill du bestämma själv: spola dit, tryck på Beskär och dra rutan. Det gäller därifrån tills nästa ändring.')}</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => props.onCropMode(!props.cropMode)}
                    className={`rounded-md px-3 py-1.5 text-sm font-medium ${props.cropMode ? 'bg-accent-500 text-white' : 'bg-base-800 hover:bg-base-700'}`}
                  >
                    {props.cropMode ? tr('Klar') : tr('Beskär')}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      set({
                        ...edit,
                        reframe: [...edit.reframe.filter((k) => Math.abs(k.t - props.time) > 0.05), { t: props.time, cx: null }].sort(
                          (a, b) => a.t - b.t,
                        ),
                      })
                    }
                    className="rounded-md px-3 py-1.5 text-sm bg-base-800 hover:bg-base-700"
                  >{tr('Följ talaren härifrån')}</button>
                  {edit.reframe.length > 0 && (
                    <button
                      type="button"
                      onClick={() => set({ ...edit, reframe: [] })}
                      className="rounded-md px-3 py-1.5 text-sm text-gray-300 hover:text-white"
                    >{tr('Återställ')}</button>
                  )}
                </div>
                {edit.reframe.length > 0 && (
                  <ul className="space-y-1 text-sm">
                    {edit.reframe.map((key) => (
                      <li key={key.t} className="flex items-center justify-between rounded bg-base-900 px-2 py-1">
                        <span>{tr('Från {0}: {1}', formatTime(Math.max(0, key.t - edit.start)), key.cx === null ? tr('följer talaren') : tr('fast ({0} %)', Math.round(key.cx * 100)))}
                        </span>
                        <button
                          type="button"
                          onClick={() => set({ ...edit, reframe: edit.reframe.filter((k) => k !== key) })}
                          className="text-gray-400 hover:text-red-300 px-1"
                          aria-label={tr('Ta bort')}
                        >
                          ✕
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </Section>
            )}
          </>
        )}

        {tab === 'title' && (
          <>
            <Toggle
              label={tr('Visa rubrik överst')}
              checked={edit.title.enabled}
              onChange={(v) => set({ ...edit, title: { ...edit.title, enabled: v } })}
            />
            <label className="block text-sm space-y-1">
              <span>{tr('Text')}</span>
              <textarea
                value={edit.title.text}
                maxLength={120}
                rows={3}
                onChange={(e) => set({ ...edit, title: { ...edit.title, text: e.target.value } }, 'title-text')}
                className="w-full rounded-lg bg-base-900 border border-base-700 px-3 py-2 text-sm focus:outline-none focus:border-accent-500"
              />
            </label>
            <Section title={tr('Hur länge')}>
              <div className="flex gap-2">
                {(
                  [
                    ['intro', tr('Första 3 sekunderna')],
                    ['all', tr('Hela klippet')],
                  ] as ['intro' | 'all', string][]
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => set({ ...edit, title: { ...edit.title, duration: id } })}
                    className={`flex-1 rounded-md border px-2 py-1.5 text-sm ${edit.title.duration === id ? 'border-accent-500 bg-accent-500/10' : 'border-base-700 hover:border-base-600'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </Section>
            <p className="text-xs text-gray-400">{tr('En kort rubrik i början får fler att stanna kvar. Förslaget kommer från AI:n.')}</p>
            <Section title={tr('Fler förslag')}>
              <button
                type="button"
                disabled={busy === 'hooks'}
                onClick={() =>
                  run('hooks', async () => {
                    setHooks(await props.onSuggestHooks());
                    return null;
                  })
                }
                className="w-full rounded-md bg-base-800 hover:bg-base-700 disabled:opacity-50 px-3 py-1.5 text-sm"
              >
                {busy === 'hooks' ? tr('AI:n skriver ...') : tr('Föreslå rubriker med AI')}
              </button>
              {hooks.length > 0 && (
                <ul className="space-y-1">
                  {hooks.map((h) => (
                    <li key={h}>
                      <button
                        type="button"
                        onClick={() => set({ ...edit, title: { ...edit.title, text: h, enabled: true } })}
                        className={`w-full text-left rounded-md border px-2 py-1.5 text-sm ${edit.title.text === h ? 'border-accent-500 bg-accent-500/10' : 'border-base-700 hover:border-base-600'}`}
                      >
                        {h}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
            <Section title={tr('Omslagsbild')}>
              <p className="text-xs text-gray-400">{tr('Spola till en bra bild i klippet och gör ett omslag av den, till exempel för Reels eller som miniatyr.')}</p>
              <Toggle label={tr('Med rubriken')} checked={coverTitle} onChange={setCoverTitle} />
              <button
                type="button"
                disabled={busy === 'cover'}
                onClick={() =>
                  run('cover', async () => {
                    setCover(await props.onCover(props.time, coverTitle));
                    return null;
                  })
                }
                className="w-full rounded-md bg-base-800 hover:bg-base-700 disabled:opacity-50 px-3 py-1.5 text-sm"
              >
                {busy === 'cover' ? tr('Gör omslaget ...') : tr('Gör omslag av bilden som visas nu')}
              </button>
              <button
                type="button"
                disabled={busy === 'moments'}
                onClick={() =>
                  run('moments', async () => {
                    const found = await props.onSuggestMoments();
                    setMoments(found);
                    return found.length ? null : tr('Hittade inga bra bilder i klippet.');
                  })
                }
                className="w-full rounded-md bg-base-800 hover:bg-base-700 disabled:opacity-50 px-3 py-1.5 text-sm"
                title={tr('AI:n letar efter bilder med ett stort, skarpt ansikte')}
              >
                {busy === 'moments' ? tr('Letar ...') : tr('Hitta bästa bilderna')}
              </button>
              {moments.length > 0 && (
                <div className="grid grid-cols-2 gap-1.5">
                  {moments.map((m) => (
                    <button
                      key={m.url}
                      type="button"
                      disabled={busy === 'cover'}
                      onClick={() =>
                        run('cover', async () => {
                          setCover(await props.onCover(m.t, coverTitle));
                          return null;
                        })
                      }
                      className="rounded-md overflow-hidden border border-base-700 hover:border-accent-500 disabled:opacity-50"
                      title={tr('Gör omslag av den här bilden')}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={m.url} alt={tr('Bild vid {0} s', m.t.toFixed(1))} className="w-full aspect-video object-cover bg-black" />
                    </button>
                  ))}
                </div>
              )}
              {cover && (
                <div className="space-y-1.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={cover} alt={tr('Omslagsbild')} className="w-full rounded-md bg-black" />
                  <a href={cover} download="omslag.jpg" className="block text-center text-sm text-accent-300 hover:text-accent-400">{tr('Ladda ner omslaget')}</a>
                </div>
              )}
            </Section>
          </>
        )}

        {tab === 'logo' && (
          <>
            {brand.logo ? (
              <>
                <div className="flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={logoUrl(brand.logo.version)}
                    alt={tr('Din logga')}
                    className="h-14 w-20 object-contain rounded bg-[repeating-conic-gradient(#2a2a35_0%_25%,#1f1f28_0%_50%)] bg-[length:12px_12px]"
                  />
                  <FileButton accept="image/png,image/jpeg,image/webp" busy={busy === 'logo'} onFile={addLogo}>{tr('Byt logga')}</FileButton>
                </div>
                <Toggle label={tr('Visa logga')} checked={edit.logo.enabled} onChange={(v) => setLogo({ enabled: v })} />
                <Section title={tr('Placering')}>
                  <div className="grid grid-cols-2 gap-1.5">
                    {LOGO_CORNERS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setLogo({ corner: c, enabled: true })}
                        className={`rounded-md border px-2 py-1.5 text-sm ${edit.logo.corner === c ? 'border-accent-500 bg-accent-500/10' : 'border-base-700 hover:border-base-600'}`}
                      >
                        {tr(CORNER_LABELS[c])}
                      </button>
                    ))}
                  </div>
                </Section>
                <Slider
                  label={tr('Storlek')}
                  value={edit.logo.size}
                  min={0.06}
                  max={0.4}
                  step={0.01}
                  format={(v) => `${Math.round(v * 100)} %`}
                  onChange={(v, key) => setLogo({ size: v }, key)}
                />
                <Slider
                  label={tr('Synlighet')}
                  value={edit.logo.opacity}
                  min={0.2}
                  max={1}
                  step={0.05}
                  format={(v) => `${Math.round(v * 100)} %`}
                  onChange={(v, key) => setLogo({ opacity: v }, key)}
                />
              </>
            ) : (
              <>
                <p className="text-sm text-gray-300">{tr('Lägg din logga i ett hörn av klippen. En PNG med genomskinlig bakgrund blir snyggast.')}</p>
                <FileButton accept="image/png,image/jpeg,image/webp" busy={busy === 'logo'} onFile={addLogo}>{tr('Ladda upp logga')}</FileButton>
              </>
            )}
            <Section title={tr('Intro och outro')}>
              {(brand.clips ?? []).length === 0 ? (
                <p className="text-xs text-gray-400">{tr('Ladda upp en kort video under')}{' '}
                  <a href="/settings#intro" className="text-accent-400 hover:text-accent-300">{tr('Inställningar')}</a>{' '}{tr('så kan den läggas före eller efter klippet.')}</p>
              ) : (
                (
                  [
                    ['intro', tr('Intro (före klippet)')],
                    ['outro', tr('Outro (efter klippet)')],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="block text-sm space-y-1">
                    <span>{label}</span>
                    <select
                      value={edit[key] ?? ''}
                      onChange={(e) => set({ ...edit, [key]: e.target.value || null })}
                      className="w-full rounded-md bg-base-800 px-2 py-1.5"
                    >
                      <option value="">{tr('Inget')}</option>
                      {(brand.clips ?? []).map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.duration.toFixed(1)} s)
                        </option>
                      ))}
                    </select>
                  </label>
                ))
              )}
              {(edit.intro || edit.outro) && (
                <p className="text-xs text-gray-400">{tr('Läggs på när klippet renderas. Förhandsvisningen visar bara klippet.')}</p>
              )}
            </Section>
          </>
        )}

        {tab === 'sound' && (
          <>
            <Section title={tr('Ljudeffekter')}>
              {(
                [
                  ['cuts', tr('Vid klippen'), ['none', 'whoosh', 'pop', 'click']],
                  ['title', tr('När rubriken kommer'), ['none', 'ding', 'whoosh', 'pop']],
                ] as const
              ).map(([key, label, choices]) => (
                <div key={key} className="space-y-1.5">
                  <p className="text-sm">{label}</p>
                  <div className="grid grid-cols-4 gap-1.5">
                    {choices.map((id) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          set({ ...edit, sfx: { ...edit.sfx, [key]: id } });
                          if (id !== 'none') void playSfx(id, edit.sfx.volume);
                        }}
                        className={`rounded-md border px-2 py-1.5 text-xs ${edit.sfx[key] === id ? 'border-accent-500 bg-accent-500/10' : 'border-base-700 hover:border-base-600'}`}
                      >
                        {id === 'none' ? tr('Inget') : tr(sfxSound(id)?.label ?? '')}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              <Toggle
                label={tr('Pop när en emoji dyker upp')}
                checked={edit.sfx.emojis}
                onChange={(v) => {
                  set({ ...edit, sfx: { ...edit.sfx, emojis: v } });
                  if (v) void playSfx('pop', edit.sfx.volume);
                }}
              />
              <Slider
                label={tr('Volym')}
                value={edit.sfx.volume}
                min={0.1}
                max={1}
                step={0.05}
                format={(v) => `${Math.round(v * 100)} %`}
                onChange={(v, key) => set({ ...edit, sfx: { ...edit.sfx, volume: v } }, key)}
              />
              <p className="text-xs text-gray-400">
                {edit.sfx.cuts !== 'none' && props.cuts === 0
                  ? tr('Klippet har inga klipp än: ta bort ord eller pauser för att höra ljudet vid klippen.')
                  : tr('Appens egna ljud. Du hör dem i förhandsvisningen när klippet spelas.')}
              </p>
            </Section>
            <Section title={tr('Bakgrundsmusik')}>
              {tracks.length > 0 ? (
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => set({ ...edit, music: null })}
                    className={`w-full rounded-md border px-3 py-2 text-left text-sm ${!edit.music ? 'border-accent-500 bg-accent-500/10' : 'border-base-700 hover:border-base-600'}`}
                  >{tr('Ingen musik')}</button>
                  {tracks.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => set({ ...edit, music: { track: t.id, volume: edit.music?.volume ?? DEFAULT_MUSIC_VOLUME } })}
                      className={`w-full rounded-md border px-3 py-2 text-left text-sm ${edit.music?.track === t.id ? 'border-accent-500 bg-accent-500/10' : 'border-base-700 hover:border-base-600'}`}
                    >
                      <span className="block truncate">{t.name}</span>
                      <span className="block text-xs text-gray-400">{formatOffset(t.duration)}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-gray-300">{tr('Ladda upp en låt du har rätt att använda, så kan du lägga den under klippen.')}</p>
              )}
              <FileButton accept="audio/*,.mp3,.m4a,.wav,.ogg,.aac,.flac" busy={busy === 'music'} onFile={addMusic}>{tr('+ Ladda upp musik')}</FileButton>
            </Section>
            {edit.music && (
              <>
                <Slider
                  label={tr('Volym')}
                  value={edit.music.volume}
                  min={0.05}
                  max={1}
                  step={0.05}
                  format={(v) => `${Math.round(v * 100)} %`}
                  onChange={(v, key) => edit.music && set({ ...edit, music: { ...edit.music, volume: v } }, key)}
                />
                <p className="text-xs text-gray-400">{tr('Musiken sänks automatiskt när någon pratar, och tonas in och ut. I förhandsvisningen hörs den utan den sänkningen.')}</p>
              </>
            )}
          </>
        )}

        {tab === 'broll' && (
          <>
            {pexels && !pexels.configured ? (
              <p className="text-sm text-gray-300">{tr('B-roll hämtas från Pexels, gratis videoklipp. Lägg in en nyckel på')}{' '}
                <a href="/settings#broll" className="text-accent-300 hover:text-accent-400">{tr('inställningssidan')}</a>{' '}{tr('först.')}</p>
            ) : (
              <>
                <button
                  type="button"
                  disabled={busy === 'broll'}
                  onClick={() =>
                    run('broll', async () => {
                      const count = await props.onSuggestBroll();
                      return tr('AI:n lade till {0} {1}.', count, count === 1 ? tr('video') : tr('videor'));
                    })
                  }
                  className="w-full rounded-md px-3 py-2 text-sm font-medium bg-base-800 hover:bg-base-700 disabled:opacity-50"
                >
                  {busy === 'broll' ? tr('Arbetar ...') : tr('Föreslå B-roll med AI')}
                </button>
                <Section title={tr('Sök själv')}>
                  <form
                    className="flex gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (brollQuery.trim()) searchPexels();
                    }}
                  >
                    <input
                      value={brollQuery}
                      onChange={(e) => setBrollQuery(e.target.value)}
                      placeholder={tr('Till exempel: city night')}
                      aria-label={tr('Sök B-roll')}
                      className="min-w-0 flex-1 rounded-md bg-base-800 px-2 py-1.5 text-sm"
                    />
                    <button type="submit" disabled={busy === 'broll' || !brollQuery.trim()} className="rounded-md px-3 py-1.5 text-sm bg-base-800 hover:bg-base-700 disabled:opacity-50">{tr('Sök')}</button>
                  </form>
                  <p className="text-xs text-gray-400">
                    {props.anchor ? tr('Läggs till från ordet "{0}" (där uppspelningen står).', props.anchor.text) : tr('Spola till ett ord i klippet där videon ska börja.')}
                  </p>
                  {brollResults && (
                    brollResults.length === 0 ? (
                      <p className="text-xs text-gray-400">{tr('Inga träffar. Prova andra ord, gärna på engelska.')}</p>
                    ) : (
                      <div className="grid grid-cols-3 gap-1.5">
                        {brollResults.map((v) => (
                          <button
                            key={v.id}
                            type="button"
                            disabled={busy === 'broll' || !props.anchor}
                            onClick={() => addBroll(v)}
                            className="relative aspect-[9/16] overflow-hidden rounded bg-base-800 disabled:opacity-50"
                            title={tr('{0} s, av {1}', v.duration, v.author)}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={v.thumb} alt="" className="h-full w-full object-cover" />
                            <span className="absolute bottom-0.5 right-1 text-[10px] text-white drop-shadow">{v.duration} s</span>
                          </button>
                        ))}
                      </div>
                    )
                  )}
                </Section>
                {edit.broll.length > 0 && (
                  <Section title={tr('I klippet')}>
                    <ul className="space-y-2">
                      {edit.broll.map((b, i) => (
                        <li key={`${b.video.id}-${b.wordId}`} className="rounded-md bg-base-900 p-2 space-y-1.5">
                          <div className="flex items-center gap-2">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={b.video.thumb} alt="" className="h-12 w-8 shrink-0 rounded object-cover" />
                            <div className="min-w-0 flex-1 text-xs">
                              <p className="truncate">{tr('Från "{0}"', props.wordText(b.wordId))}</p>
                              <p className="truncate text-gray-400">
                                {tr('av')}{' '}
                                <a href={b.video.authorUrl} target="_blank" rel="noreferrer" className="hover:text-white">
                                  {b.video.author}
                                </a>
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => set({ ...edit, broll: edit.broll.filter((_, k) => k !== i) })}
                              className="text-xs text-gray-400 hover:text-white"
                            >{tr('Ta bort')}</button>
                          </div>
                          <Slider
                            label={tr('Längd')}
                            value={b.duration}
                            min={BROLL_DURATION.min}
                            max={BROLL_DURATION.max}
                            step={0.5}
                            format={(v) => `${v} s`}
                            onChange={(v, key) => setBroll(i, { duration: v }, key)}
                          />
                        </li>
                      ))}
                    </ul>
                  </Section>
                )}
                <p className="text-xs text-gray-500">{tr('Videor från')}{' '}
                  <a href="https://www.pexels.com" target="_blank" rel="noreferrer" className="hover:text-white underline">{tr('Pexels')}</a>
                  {'. '}{tr('Videon fyller bilden, ljudet från klippet hörs som vanligt.')}
                </p>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
