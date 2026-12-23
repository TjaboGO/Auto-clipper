// The language for server-rendered pages, from the cookie.
import { cookies } from 'next/headers';
import { isLang, LANG_COOKIE, translator, type Lang } from './index';

export async function getLang(): Promise<Lang> {
  const value = (await cookies()).get(LANG_COOKIE)?.value;
  return isLang(value) ? value : 'sv';
}

export async function getTr() {
  return translator(await getLang());
}
