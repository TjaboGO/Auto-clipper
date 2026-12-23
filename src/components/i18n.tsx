'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { LANG_COOKIE, translator, type Lang, type Tr } from '@/lib/i18n';

export type { Tr };

const LanguageContext = createContext<Lang>('sv');

export function LanguageProvider({ lang, children }: { lang: Lang; children: ReactNode }) {
  return <LanguageContext.Provider value={lang}>{children}</LanguageContext.Provider>;
}

export function useLang(): Lang {
  return useContext(LanguageContext);
}

/** The translator for the chosen language (stable between renders). */
export function useTr(): Tr {
  const lang = useContext(LanguageContext);
  return useMemo(() => translator(lang), [lang]);
}

/** The locale for dates and times in the chosen language. */
export function useLocale(): string {
  return useContext(LanguageContext) === 'en' ? 'en-GB' : 'sv-SE';
}

/** "English / Svenska" at the bottom of every page. */
export function LanguageSwitch() {
  const lang = useLang();
  const choose = (next: Lang) => {
    document.cookie = `${LANG_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    window.location.reload();
  };
  return (
    <p className="text-center text-xs text-gray-600 py-6">
      {(['sv', 'en'] as const).map((l, i) => (
        <span key={l}>
          {i > 0 && ' · '}
          <button type="button" onClick={() => choose(l)} aria-pressed={lang === l} className={lang === l ? 'text-gray-400' : 'hover:text-gray-300 underline'}>
            {l === 'sv' ? 'Svenska' : 'English'}
          </button>
        </span>
      ))}
    </p>
  );
}
