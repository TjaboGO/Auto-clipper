'use client';

import { useLocale, useTr } from '@/components/i18n';
import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { LogoutButton } from '@/components/LogoutButton';
import {
  clearStyle,
  deleteCookies,
  deleteFont,
  deleteLogo,
  fetchBrand,
  fetchCookies,
  deleteMusic,
  deletePexelsKey,
  clipUrl,
  deleteClip,
  deleteTemplate,
  deleteTiktokApp,
  deleteYoutubeApp,
  disconnectTiktok,
  fetchTiktok,
  saveTiktokApp,
  type TiktokSettings,
  disconnectYoutube,
  fetchPexels,
  fetchYoutube,
  logoUrl,
  musicUrl,
  saveCookies,
  savePexelsKey,
  saveYoutubeApp,
  renameTemplate,
  uploadClip,
  uploadFont,
  uploadLogo,
  uploadMusic,
  type CookieStatus,
  type PexelsStatus,
  type YoutubeSettings,
} from '@/components/brandApi';
import { StyleSample } from '@/components/CaptionStyleParts';
import { FileButton } from '@/components/FileButton';
import { StyleFromVideo } from '@/components/StyleFromVideo';
import { useCaptionFonts } from '@/components/editor/useCaptionFonts';
import { captionFont, cssFontFamily, setCustomFonts } from '@/lib/edit/fonts';
import { captionPreset } from '@/lib/edit/presets';
import type { BrandInfo } from '@/lib/edit/types';

const CORNERS: Record<string, string> = {
  'top-left': 'uppe till vänster',
  'top-right': 'uppe till höger',
  'bottom-left': 'nere till vänster',
  'bottom-right': 'nere till höger',
};

function Card(props: { id: string; title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <section id={props.id} className="bg-base-900 rounded-xl2 p-5 md:p-6 space-y-4 scroll-mt-6">
      <div>
        <h2 className="text-lg font-semibold">{props.title}</h2>
        {props.intro && <p className="text-sm text-gray-400 mt-1">{props.intro}</p>}
      </div>
      {props.children}
    </section>
  );
}

function SmallButton(props: { onClick: () => void; children: ReactNode; danger?: boolean; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      disabled={props.disabled}
      className={`rounded-md px-3 py-1.5 text-sm disabled:opacity-50 ${
        props.danger ? 'text-red-300 hover:bg-red-500/15' : 'bg-base-800 hover:bg-base-700'
      }`}
    >
      {props.children}
    </button>
  );
}

const date = (iso: string | undefined, locale: string) =>
  iso ? new Date(iso).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' }) : '';

export default function SettingsPage() {
  const tr = useTr();
  const locale = useLocale();
  const [brand, setBrand] = useState<BrandInfo | null>(null);
  const [cookies, setCookies] = useState<CookieStatus | null>(null);
  const [pexels, setPexels] = useState<PexelsStatus | null>(null);
  const [pexelsKey, setPexelsKey] = useState('');
  const [youtube, setYoutube] = useState<YoutubeSettings | null>(null);
  const [tiktok, setTiktok] = useState<TiktokSettings | null>(null);
  const [tiktokApp, setTiktokApp] = useState({ clientKey: '', clientSecret: '' });
  const [googleApp, setGoogleApp] = useState({ clientId: '', clientSecret: '' });
  const [cookieText, setCookieText] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; error?: boolean; section: string } | null>(null);
  const fontsReady = useCaptionFonts(
    brand
      ? [...brand.fonts, captionFont(brand.style?.captions.font ?? 'montserrat'), ...(brand.templates ?? []).map((t) => captionFont(t.captions.font))]
      : [],
  );

  const showBrand = (next: BrandInfo) => {
    setCustomFonts(next.fonts);
    setBrand(next);
  };

  useEffect(() => {
    fetchBrand()
      .then(showBrand)
      .catch((err) => setMessage({ text: err.message, error: true, section: 'top' }));
    fetchCookies()
      .then(setCookies)
      .catch(() => undefined);
    fetchPexels()
      .then(setPexels)
      .catch(() => undefined);
    fetchYoutube()
      .then(setYoutube)
      .catch(() => undefined);
    fetchTiktok()
      .then(setTiktok)
      .catch(() => undefined);
    // Back from connecting a YouTube account.
    const params = new URLSearchParams(window.location.search);
    const tiktokFailed = params.get('tiktok_error');
    if (tiktokFailed || params.get('tiktok') === 'connected') {
      setMessage(tiktokFailed ? { text: tiktokFailed, error: true, section: 'tiktok' } : { text: tr('TikTok-kontot är kopplat.'), section: 'tiktok' });
      window.history.replaceState(null, '', `${window.location.pathname}#tiktok`);
    }
    const failed = params.get('youtube_error');
    if (failed || params.get('youtube') === 'connected') {
      setMessage(failed ? { text: failed, error: true, section: 'publicera' } : { text: tr('YouTube-kontot är kopplat.'), section: 'publicera' });
      window.history.replaceState(null, '', `${window.location.pathname}#publicera`);
    }
  }, []);

  async function run(section: string, job: () => Promise<string | null>) {
    setBusy(section);
    setMessage(null);
    try {
      const text = await job();
      if (text) setMessage({ text, section });
    } catch (err) {
      setMessage({ text: err instanceof Error ? err.message : String(err), error: true, section });
    } finally {
      setBusy(null);
    }
  }

  const note = (section: string) =>
    message?.section === section && (
      <p
        role="status"
        className={`rounded-md px-3 py-2 text-sm ${message.error ? 'bg-red-500/15 text-red-200' : 'bg-accent-500/15 text-accent-300'}`}
      >
        {tr(message.text)}
      </p>
    );

  const style = brand?.style;

  return (
    <main className="max-w-3xl mx-auto px-4 py-12 md:py-16 space-y-6">
      <div>
        <div className="flex items-center justify-between">
          <Link href="/" className="text-sm text-gray-400 hover:text-white">{tr('← Ny video')}</Link>
          <LogoutButton />
        </div>
        <h1 className="text-2xl font-bold mt-4">{tr('Inställningar')}</h1>
        <p className="text-sm text-gray-400 mt-1">{tr('Ditt varumärke för klippen, B-roll, och YouTube.')}</p>
      </div>
      {note('top')}

      {!brand ? (
        <p className="text-gray-400 text-sm">{tr('Laddar ...')}</p>
      ) : (
        <>
          <Card
            id="stil"
            title={tr('Min stil')}
            intro={tr('Hur dina klipp ser ut: textstil, typsnitt, färger, rubrik och logga. Välj Min stil när du skapar klipp.')}
          >
            {style ? (
              <div className="flex flex-wrap items-center gap-4">
                <div className="rounded-lg bg-base-800 px-4 py-3 min-w-40">
                  <StyleSample style={style.captions} fontsReady={fontsReady} />
                </div>
                <div className="text-sm text-gray-300 space-y-0.5 mr-auto">
                  <p>
                    {tr(captionPreset(style.captions.preset).label)}, {captionFont(style.captions.font).label}
                    {style.captions.uppercase ? tr(', versaler') : ''}
                  </p>
                  <p className="text-gray-400">{tr('Rubrik {0}{1}Logga {2}', style.title.enabled ? (style.title.duration === 'all' ? tr('hela klippet') : tr('i början')) : tr('Av').toLowerCase(), ' · ', style.logo.enabled ? tr(CORNERS[style.logo.corner]) : tr('Av').toLowerCase())}
                  </p>
                  <p className="text-xs text-gray-500">{tr('Sparad {0}', date(style.savedAt, locale))}</p>
                </div>
                <SmallButton danger disabled={busy === 'stil'} onClick={() => run('stil', async () => {
                  showBrand(await clearStyle());
                  return tr('Min stil är borttagen.');
                })}>{tr('Ta bort')}</SmallButton>
              </div>
            ) : (
              <p className="text-sm text-gray-300">{tr('Ingen sparad stil än. Öppna ett klipp i redigeraren, gör det som du vill ha det och tryck på')}{' '}
                <span className="font-medium">{tr('Spara ...')}</span>{' '}{tr('vid Stil.')}</p>
            )}
            {note('stil')}
          </Card>

          <Card
            id="mallar"
            title={tr('Mallar')}
            intro={tr('Fler sparade stilar, med egna namn, till exempel en per kanal eller serie. Spara en i redigeraren med Spara ... och ett namn, eller gör en av en video du gillar.')}
          >
            <StyleFromVideo onDone={() => fetchBrand().then(showBrand).catch(() => undefined)} />
            {(brand.templates ?? []).length === 0 ? (
              <p className="text-sm text-gray-400">{tr('Inga mallar än.')}</p>
            ) : (
              <ul className="space-y-2">
                {(brand.templates ?? []).map((t) => (
                  <li key={t.id} className="flex flex-wrap items-center gap-3 rounded-lg bg-base-800/60 px-3 py-2">
                    <div className="rounded-md bg-base-800 px-3 py-2 min-w-32">
                      <StyleSample style={t.captions} fontsReady={fontsReady} />
                    </div>
                    <div className="text-sm mr-auto min-w-0">
                      <p className="font-medium truncate">{t.name}</p>
                      {t.origin && <p className="text-xs text-gray-500 truncate">{tr('Från video: {0}', tr(t.origin.from))}</p>}
                      <p className="text-xs text-gray-400">
                        {tr(captionPreset(t.captions.preset).label)}, {captionFont(t.captions.font).label}
                        {t.progress?.enabled ? tr(' · förloppsstapel') : ''}
                        {t.zoom && t.zoom !== 'off' ? tr(' · zoom') : ''}
                        {t.logo.enabled ? tr(' · logga') : ''}
                      </p>
                    </div>
                    <SmallButton disabled={busy === 'mallar'} onClick={() => {
                      const name = window.prompt(tr('Nytt namn på mallen'), t.name);
                      if (name && name.trim() && name.trim() !== t.name) {
                        run('mallar', async () => {
                          showBrand(await renameTemplate(t.id, name));
                          return null;
                        });
                      }
                    }}>{tr('Byt namn')}</SmallButton>
                    <SmallButton danger disabled={busy === 'mallar'} onClick={() => run('mallar', async () => {
                      showBrand(await deleteTemplate(t.id));
                      return tr('{0} är borttagen.', t.name);
                    })}>{tr('Ta bort')}</SmallButton>
                  </li>
                ))}
              </ul>
            )}
            {note('mallar')}
          </Card>

          <Card
            id="typsnitt"
            title={tr('Egna typsnitt')}
            intro={tr('Ladda upp .ttf- eller .otf-filer. De dyker upp i redigeraren under Typsnitt.')}
          >
            {brand.fonts.length > 0 && (
              <ul className="divide-y divide-base-800 rounded-lg bg-base-800/40">
                {brand.fonts.map((f) => (
                  <li key={f.id} className="flex items-center gap-3 px-3 py-2.5">
                    <div className="min-w-0 mr-auto">
                      <p className="text-xl truncate" style={{ fontFamily: fontsReady ? `"${cssFontFamily(f)}"` : undefined }}>{tr('Så här ser det ut, åäö')}</p>
                      <p className="text-xs text-gray-400 truncate">
                        {f.label} · {f.original}
                        {!f.nordic && <span className="text-amber-300">{' '}{tr('· saknar å, ä eller ö')}</span>}
                      </p>
                    </div>
                    <SmallButton danger disabled={busy === 'typsnitt'} onClick={() => run('typsnitt', async () => {
                      showBrand(await deleteFont(f.id));
                      return tr('{0} är borttaget. Klipp som använde det får Montserrat.', f.label);
                    })}>{tr('Ta bort')}</SmallButton>
                  </li>
                ))}
              </ul>
            )}
            <FileButton accept=".ttf,.otf,font/ttf,font/otf" busy={busy === 'typsnitt'} onFile={(file) => run('typsnitt', async () => {
              const { font, brand: next } = await uploadFont(file);
              showBrand(next);
              return font.nordic
                ? tr('{0} är tillagt.', font.label)
                : tr('{0} är tillagt, men saknar å, ä eller ö. De bokstäverna visas med ett annat typsnitt.', font.label);
            })}>{tr('+ Ladda upp typsnitt')}</FileButton>
            <p className="text-xs text-gray-500">{tr('Använd bara typsnitt du har rätt att använda i video. Fria typsnitt finns till exempel på Google Fonts.')}</p>
            {note('typsnitt')}
          </Card>

          <Card
            id="intro"
            title={tr('Intro och outro')}
            intro={tr('Korta egna videor (högst 30 sekunder) att lägga före eller efter klippen. Välj dem per klipp i redigeraren under Logga, eller spara dem i Min stil eller en mall.')}
          >
            {(brand.clips ?? []).length > 0 && (
              <ul className="space-y-2">
                {(brand.clips ?? []).map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-3 rounded-lg bg-base-800/60 px-3 py-2">
                    <video src={clipUrl(c.id)} preload="metadata" controls playsInline className="h-20 rounded bg-black" />
                    <div className="text-sm mr-auto min-w-0">
                      <p className="font-medium truncate">{c.name}</p>
                      <p className="text-xs text-gray-400">
                        {c.duration.toFixed(1)} s · {c.width}x{c.height}
                      </p>
                    </div>
                    <SmallButton danger disabled={busy === 'intro'} onClick={() => run('intro', async () => {
                      showBrand(await deleteClip(c.id));
                      return tr('{0} är borttagen.', c.name);
                    })}>{tr('Ta bort')}</SmallButton>
                  </li>
                ))}
              </ul>
            )}
            <FileButton accept="video/*" busy={busy === 'intro'} onFile={(file) => run('intro', async () => {
              const { clip, brand: next } = await uploadClip(file);
              showBrand(next);
              return tr('{0} är uppladdad. Välj den som intro eller outro i redigeraren.', clip.name);
            })}>{tr('Ladda upp video')}</FileButton>
            {note('intro')}
          </Card>

          <Card
            id="logga"
            title={tr('Logga')}
            intro={tr('Läggs i ett hörn av klippen. Slå på den per klipp i redigeraren under Logga, eller spara den i Min stil.')}
          >
            <div className="flex flex-wrap items-center gap-4">
              {brand.logo ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={logoUrl(brand.logo.version)}
                    alt={tr('Din logga')}
                    className="h-20 w-32 object-contain rounded-lg bg-[repeating-conic-gradient(#2a2a35_0%_25%,#1f1f28_0%_50%)] bg-[length:14px_14px]"
                  />
                  <FileButton accept="image/png,image/jpeg,image/webp" busy={busy === 'logga'} onFile={(file) => run('logga', async () => {
                    showBrand(await uploadLogo(file));
                    return tr('Loggan är bytt.');
                  })}>{tr('Byt logga')}</FileButton>
                  <SmallButton danger disabled={busy === 'logga'} onClick={() => run('logga', async () => {
                    showBrand(await deleteLogo());
                    return tr('Loggan är borttagen.');
                  })}>{tr('Ta bort')}</SmallButton>
                </>
              ) : (
                <FileButton accept="image/png,image/jpeg,image/webp" busy={busy === 'logga'} onFile={(file) => run('logga', async () => {
                  showBrand(await uploadLogo(file));
                  return tr('Loggan är uppladdad.');
                })}>{tr('Ladda upp logga')}</FileButton>
              )}
            </div>
            <p className="text-xs text-gray-500">{tr('PNG, JPEG eller WebP. En PNG med genomskinlig bakgrund blir snyggast.')}</p>
            {note('logga')}
          </Card>

          <Card
            id="musik"
            title={tr('Musik')}
            intro={tr('Låtar att lägga under klippen. Välj låt per klipp i redigeraren under Ljud, eller när du skapar klipp. Musiken sänks automatiskt när någon pratar.')}
          >
            {(brand.music ?? []).length > 0 && (
              <ul className="divide-y divide-base-800 rounded-lg bg-base-800/40">
                {(brand.music ?? []).map((t) => (
                  <li key={t.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                    <div className="min-w-0 mr-auto">
                      <p className="truncate">{t.name}</p>
                      <p className="text-xs text-gray-400">
                        {Math.floor(t.duration / 60)}:{String(Math.round(t.duration % 60)).padStart(2, '0')}
                      </p>
                    </div>
                    <audio controls preload="none" src={musicUrl(t.id)} className="h-8 max-w-[220px]" />
                    <SmallButton danger disabled={busy === 'musik'} onClick={() => run('musik', async () => {
                      showBrand(await deleteMusic(t.id));
                      return tr('{0} är borttagen. Klipp som hade den blir utan musik nästa gång de renderas.', t.name);
                    })}>{tr('Ta bort')}</SmallButton>
                  </li>
                ))}
              </ul>
            )}
            <FileButton accept="audio/*,.mp3,.m4a,.wav,.ogg,.aac,.flac" busy={busy === 'musik'} onFile={(file) => run('musik', async () => {
              const { track, brand: next } = await uploadMusic(file);
              showBrand(next);
              return tr('{0} är uppladdad.', track.name);
            })}>{tr('+ Ladda upp musik')}</FileButton>
            <p className="text-xs text-gray-500">{tr('MP3, M4A, WAV eller OGG, högst 40 MB. Använd bara musik du har rätt att använda, till exempel från YouTubes ljudbibliotek eller annan royaltyfri musik.')}</p>
            {note('musik')}
          </Card>
        </>
      )}

      <Card
        id="broll"
        title={tr('B-roll från Pexels')}
        intro={tr('Gratis videoklipp att lägga över dina klipp, sökta och valda av AI:n eller av dig i redigeraren. Skapa en gratis nyckel på pexels.com/api och klistra in den här.')}
      >
        {pexels?.fromEnv ? (
          <p className="text-sm text-gray-300">{tr('Nyckeln kommer från PEXELS_API_KEY i serverns inställningar.')}</p>
        ) : pexels?.configured ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-accent-300 mr-auto">{tr('En nyckel är sparad.')}</p>
            <SmallButton danger disabled={busy === 'broll'} onClick={() => run('broll', async () => {
              setPexels(await deletePexelsKey());
              return tr('Nyckeln är borttagen.');
            })}>{tr('Ta bort')}</SmallButton>
          </div>
        ) : (
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              run('broll', async () => {
                setPexels(await savePexelsKey(pexelsKey));
                setPexelsKey('');
                return tr('Nyckeln är sparad. Nu finns B-roll i redigeraren.');
              });
            }}
          >
            <input
              type="password"
              value={pexelsKey}
              onChange={(e) => setPexelsKey(e.target.value)}
              placeholder={tr('Pexels API-nyckel')}
              aria-label={tr('Pexels API-nyckel')}
              autoComplete="off"
              className="min-w-0 flex-1 rounded-lg bg-base-800 px-3 py-2 text-sm"
            />
            <button type="submit" disabled={busy === 'broll' || !pexelsKey.trim()} className="rounded-lg bg-accent-500 hover:bg-accent-400 disabled:opacity-50 px-4 py-2 text-sm font-semibold">{tr('Spara')}</button>
          </form>
        )}
        <p className="text-xs text-gray-500">{tr('Pexels-videor är gratis att använda. Den som filmat krediteras i redigeraren och i klipp.txt.')}</p>
        {note('broll')}
      </Card>

      <Card
        id="publicera"
        title={tr('Publicera på YouTube')}
        intro={tr('Ladda upp klipp direkt till din kanal, eller schemalägg dem. Det kräver en egen Google-app (gratis), som du gör en gång.')}
      >
        {youtube?.app.configured ? (
          <>
            {youtube.account.connected ? (
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-sm text-accent-300 mr-auto">{tr('Kopplad till {0}', youtube.account.channel?.title ?? tr('din kanal'))}
                  {youtube.account.connectedAt ? <span className="text-gray-500"> · {date(youtube.account.connectedAt, locale)}</span> : null}
                </p>
                <SmallButton danger disabled={busy === 'publicera'} onClick={() => run('publicera', async () => {
                  const account = await disconnectYoutube();
                  setYoutube((y) => (y ? { ...y, account } : y));
                  return tr('Kontot är frånkopplat.');
                })}>{tr('Koppla från')}</SmallButton>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-sm text-gray-400 mr-auto">{tr('Inget konto kopplat än.')}</p>
                <a href="/api/youtube/connect" className="rounded-lg bg-accent-500 hover:bg-accent-400 px-4 py-2 text-sm font-semibold">{tr('Koppla YouTube-konto')}</a>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-3 text-xs text-gray-500">
              <span className="mr-auto break-all">{tr('Google-app: {0}', youtube.app.clientId ?? '')}</span>
              {!youtube.app.fromEnv && (
                <SmallButton danger disabled={busy === 'publicera'} onClick={() => run('publicera', async () => {
                  const app = await deleteYoutubeApp();
                  setYoutube((y) => (y ? { ...y, app, account: { connected: false } } : y));
                  return tr('Google-appen är borttagen.');
                })}>{tr('Byt app')}</SmallButton>
              )}
            </div>
          </>
        ) : (
          <>
            <ol className="text-sm text-gray-300 list-decimal pl-5 space-y-1">
              <li>{tr('Gå till console.cloud.google.com och skapa ett projekt.')}</li>
              <li>{tr('Slå på "YouTube Data API v3" under APIs & Services.')}</li>
              <li>{tr('Ställ in OAuth consent screen: External, och lägg till din egen e-post som testanvändare.')}</li>
              <li>{tr('Skapa Credentials, OAuth client ID, typ Web application, och lägg till den här adressen under Authorized redirect URIs:')}</li>
            </ol>
            {youtube && (
              <p className="font-mono text-xs bg-base-800 rounded-md px-3 py-2 break-all select-all">{youtube.redirectUri}</p>
            )}
            <p className="text-sm text-gray-300">{tr('5. Klistra in klient-id och klienthemlighet här.')}</p>
            <form
              className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]"
              onSubmit={(e) => {
                e.preventDefault();
                run('publicera', async () => {
                  const app = await saveYoutubeApp(googleApp.clientId, googleApp.clientSecret);
                  setYoutube((y) => (y ? { ...y, app, account: { connected: false } } : y));
                  setGoogleApp({ clientId: '', clientSecret: '' });
                  return tr('Google-appen är sparad. Koppla nu ditt YouTube-konto.');
                });
              }}
            >
              <input
                value={googleApp.clientId}
                onChange={(e) => setGoogleApp((g) => ({ ...g, clientId: e.target.value }))}
                placeholder={tr('Klient-id')}
                aria-label={tr('Klient-id')}
                autoComplete="off"
                className="min-w-0 rounded-lg bg-base-800 px-3 py-2 text-sm"
              />
              <input
                type="password"
                value={googleApp.clientSecret}
                onChange={(e) => setGoogleApp((g) => ({ ...g, clientSecret: e.target.value }))}
                placeholder={tr('Klienthemlighet')}
                aria-label={tr('Klienthemlighet')}
                autoComplete="off"
                className="min-w-0 rounded-lg bg-base-800 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={busy === 'publicera' || !googleApp.clientId.trim() || !googleApp.clientSecret.trim()}
                className="rounded-lg bg-accent-500 hover:bg-accent-400 disabled:opacity-50 px-4 py-2 text-sm font-semibold"
              >{tr('Spara')}</button>
            </form>
          </>
        )}
        <p className="text-xs text-gray-500">{tr('En ny Google-app får ladda upp ungefär sex videor per dag. Tills Google har granskat appen blir uppladdade videor låsta som privata, så då kan du publicera dem själv i YouTube Studio.')}</p>
        {note('publicera')}
      </Card>

      <Card
        id="tiktok"
        title={tr('Publicera på TikTok')}
        intro={tr('Ladda upp klipp direkt till ditt TikTok-konto. Det kräver en egen app hos TikTok (gratis), som du gör en gång.')}
      >
        {tiktok?.app.configured ? (
          <>
            {tiktok.account.connected ? (
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-sm text-accent-300 mr-auto">{tr('Kopplad till {0}', tiktok.account.nickname ?? tr('ditt konto'))}
                  {tiktok.account.connectedAt ? <span className="text-gray-500"> · {date(tiktok.account.connectedAt, locale)}</span> : null}
                </p>
                <SmallButton danger disabled={busy === 'tiktok'} onClick={() => run('tiktok', async () => {
                  const account = await disconnectTiktok();
                  setTiktok((t) => (t ? { ...t, account } : t));
                  return tr('Kontot är frånkopplat.');
                })}>{tr('Koppla från')}</SmallButton>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-sm text-gray-400 mr-auto">{tr('Inget konto kopplat än.')}</p>
                <a href="/api/tiktok/connect" className="rounded-lg bg-accent-500 hover:bg-accent-400 px-4 py-2 text-sm font-semibold">{tr('Koppla TikTok-konto')}</a>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-3 text-xs text-gray-500">
              <span className="mr-auto break-all">{tr('TikTok-app: {0}', tiktok.app.clientKey ?? '')}</span>
              {!tiktok.app.fromEnv && (
                <SmallButton danger disabled={busy === 'tiktok'} onClick={() => run('tiktok', async () => {
                  const app = await deleteTiktokApp();
                  setTiktok((t) => (t ? { ...t, app, account: { connected: false } } : t));
                  return tr('TikTok-appen är borttagen.');
                })}>{tr('Byt app')}</SmallButton>
              )}
            </div>
          </>
        ) : (
          <>
            <ol className="text-sm text-gray-300 list-decimal pl-5 space-y-1">
              <li>{tr('Gå till developers.tiktok.com, logga in och skapa en app.')}</li>
              <li>{tr('Lägg till Login Kit och Content Posting API, och slå på Direct Post.')}</li>
              <li>{tr('Be om rättigheterna user.info.basic och video.publish.')}</li>
              <li>{tr('Lägg till den här adressen som Redirect URI (den måste börja med https):')}</li>
            </ol>
            {tiktok && (
              <p className="font-mono text-xs bg-base-800 rounded-md px-3 py-2 break-all select-all">{tiktok.redirectUri}</p>
            )}
            <p className="text-sm text-gray-300">{tr('5. Klistra in client key och client secret här.')}</p>
            <form
              className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]"
              onSubmit={(e) => {
                e.preventDefault();
                run('tiktok', async () => {
                  const app = await saveTiktokApp(tiktokApp.clientKey, tiktokApp.clientSecret);
                  setTiktok((t) => (t ? { ...t, app, account: { connected: false } } : t));
                  setTiktokApp({ clientKey: '', clientSecret: '' });
                  return tr('TikTok-appen är sparad. Koppla nu ditt konto.');
                });
              }}
            >
              <input
                value={tiktokApp.clientKey}
                onChange={(e) => setTiktokApp((t) => ({ ...t, clientKey: e.target.value }))}
                placeholder={tr('Client key')}
                aria-label={tr('Client key')}
                autoComplete="off"
                className="min-w-0 rounded-lg bg-base-800 px-3 py-2 text-sm"
              />
              <input
                type="password"
                value={tiktokApp.clientSecret}
                onChange={(e) => setTiktokApp((t) => ({ ...t, clientSecret: e.target.value }))}
                placeholder={tr('Client secret')}
                aria-label={tr('Client secret')}
                autoComplete="off"
                className="min-w-0 rounded-lg bg-base-800 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={busy === 'tiktok' || !tiktokApp.clientKey.trim() || !tiktokApp.clientSecret.trim()}
                className="rounded-lg bg-accent-500 hover:bg-accent-400 disabled:opacity-50 px-4 py-2 text-sm font-semibold"
              >{tr('Spara')}</button>
            </form>
          </>
        )}
        <p className="text-xs text-gray-500">{tr('Tills TikTok har granskat din app kan bara privata konton kopplas, och videorna läggs upp som "Bara jag". Du kan sedan göra dem offentliga i TikTok-appen.')}</p>
        {note('tiktok')}
      </Card>

      <Card
        id="youtube"
        title={tr('Hämta från YouTube')}
        intro={tr('YouTube stoppar ofta nedladdningar från servrar, och alltid för videor med åldersgräns. Med cookies från ett inloggat konto går det oftast ändå.')}
      >
        {cookies && (
          <p className="text-sm">
            {cookies.present ? (
              <>
                <span className={cookies.expired ? 'text-amber-300' : 'text-accent-300'}>
                  {cookies.expired ? tr('Cookies finns men har gått ut.') : tr('Cookies är sparade.')}
                </span>{' '}
                <span className="text-gray-400">
                  {tr('{0} för YouTube/Google{1}{2}', cookies.youtube ?? 0, cookies.signedIn ? tr(', inloggad') : tr(', verkar inte vara inloggad'), cookies.updatedAt ? ` · ${date(cookies.updatedAt, locale)}` : '')}
                </span>
              </>
            ) : (
              <span className="text-gray-400">{tr('Inga cookies sparade.')}</span>
            )}
          </p>
        )}
        {cookies?.fromEnv ? (
          <p className="text-sm text-gray-400">{tr('Cookies kommer från miljövariabeln YTDLP_COOKIES och ändras där.')}</p>
        ) : (
          <>
            <ol className="text-sm text-gray-300 list-decimal pl-5 space-y-1">
              <li>{tr('Logga in på YouTube i din webbläsare (gärna med ett konto bara för det här).')}</li>
              <li>{tr('Exportera cookies för youtube.com som en')}{' '}<span className="font-mono text-xs">cookies.txt</span>{tr(', till exempel med tillägget "Get cookies.txt LOCALLY".')}</li>
              <li>{tr('Klistra in innehållet här, eller välj filen.')}</li>
            </ol>
            <textarea
              value={cookieText}
              onChange={(e) => setCookieText(e.target.value)}
              rows={4}
              spellCheck={false}
              placeholder="# Netscape HTTP Cookie File"
              aria-label={tr('Innehållet i cookies.txt')}
              className="w-full rounded-lg bg-base-800 border border-base-700 px-3 py-2 text-xs font-mono focus:outline-none focus:border-accent-500"
            />
            <div className="flex flex-wrap gap-2">
              <SmallButton disabled={!cookieText.trim() || busy === 'youtube'} onClick={() => run('youtube', async () => {
                setCookies(await saveCookies(cookieText));
                setCookieText('');
                return tr('Cookies är sparade. De används nästa gång en video laddas ner.');
              })}>{tr('Spara')}</SmallButton>
              <FileButton accept=".txt,text/plain" busy={busy === 'youtube'} onFile={(file) => run('youtube', async () => {
                setCookies(await saveCookies(await file.text()));
                return tr('Cookies är sparade. De används nästa gång en video laddas ner.');
              })}>{tr('Välj fil')}</FileButton>
              {cookies?.present && (
                <SmallButton danger disabled={busy === 'youtube'} onClick={() => run('youtube', async () => {
                  setCookies(await deleteCookies());
                  return tr('Cookies är borttagna.');
                })}>{tr('Ta bort')}</SmallButton>
              )}
            </div>
            <p className="text-xs text-gray-500">{tr('Cookies ger tillgång till kontot. De visas aldrig igen här, men alla som kan öppna appen kan ladda ner videor med dem. Därför bör appen ligga bakom lösenord.')}</p>
          </>
        )}
        {note('youtube')}
      </Card>
    </main>
  );
}
