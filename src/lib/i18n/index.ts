// The interface in Swedish (as written in the code) or English. The Swedish
// text itself is the key: `translate('en', 'Spara')`. Values go in {0}, {1}
// ... placeholders. Messages the server made with values in them (job log,
// errors) are matched against the placeholder keys. Anything without a
// translation is shown in Swedish, so nothing ever breaks. Plain functions,
// used in the browser and on the server.
import { EN } from './en';

export type Lang = 'sv' | 'en';
/** The cookie that remembers the choice. */
export const LANG_COOKIE = 'ac_lang';

export function isLang(value: unknown): value is Lang {
  return value === 'sv' || value === 'en';
}

interface Pattern {
  regex: RegExp;
  /** Which placeholder each capture group is. */
  order: number[];
  en: string;
}

let patterns: Pattern[] | null = null;

/** The keys with placeholders, as regexes, the longest fixed text first so the most exact one wins. */
function patternList(): Pattern[] {
  if (patterns) return patterns;
  patterns = Object.entries(EN)
    .filter(([sv]) => /\{\d\}/.test(sv) && sv.replace(/\{\d\}/g, '').trim().length >= 3)
    .sort(([a], [b]) => b.replace(/\{\d\}/g, '').length - a.replace(/\{\d\}/g, '').length)
    .map(([sv, en]) => {
      const order: number[] = [];
      const source = sv
        .split(/\{(\d)\}/)
        .map((part, i) => {
          if (i % 2) {
            order.push(Number(part));
            return '([\\s\\S]*?)';
          }
          return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        })
        .join('');
      return { regex: new RegExp(`^${source}$`), order, en };
    });
  return patterns;
}

const fill = (text: string, vars: (string | number)[]) => text.replace(/\{(\d)\}/g, (m, i) => (Number(i) < vars.length ? String(vars[Number(i)]) : m));

function lookup(text: string, depth: number): string | undefined {
  if (Object.prototype.hasOwnProperty.call(EN, text)) return EN[text];
  if (depth > 2) return undefined;
  for (const p of patternList()) {
    const match = p.regex.exec(text);
    if (!match) continue;
    const vars: string[] = [];
    p.order.forEach((n, i) => {
      // A value can be a message of its own (an error inside a log line).
      vars[n] = lookup(match[i + 1], depth + 1) ?? match[i + 1];
    });
    return fill(p.en, vars);
  }
  return undefined;
}

/** The translator for one language. */
export type Tr = (text: string, ...vars: (string | number)[]) => string;
export const translator = (lang: Lang): Tr => (text, ...vars) => translate(lang, text, ...vars);

export function translate(lang: Lang, text: string, ...vars: (string | number)[]): string {
  if (lang !== 'en') return vars.length ? fill(text, vars) : text;
  const own = Object.prototype.hasOwnProperty.call(EN, text) ? EN[text] : undefined;
  if (own !== undefined) return vars.length ? fill(own, vars) : own;
  // A finished message (no values given): match it against the placeholder keys.
  if (vars.length) return fill(text, vars);
  return lookup(text, 0) ?? text;
}
