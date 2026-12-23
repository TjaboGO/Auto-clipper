import type { Metadata } from 'next';
import { LanguageProvider, LanguageSwitch } from '@/components/i18n';
import { getLang, getTr } from '@/lib/i18n/server';
import './globals.css';

export async function generateMetadata(): Promise<Metadata> {
  const tr = await getTr();
  return {
    title: 'Auto Clipper',
    description: tr('AI som hittar dina bästa klipp automatiskt, beskär i vertikalt format och lägger på texter - som Opus Clip, fast ditt eget.'),
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  return (
    <html lang={lang}>
      <body className="bg-base-950 text-white min-h-screen antialiased">
        <LanguageProvider lang={lang}>
          {children}
          <LanguageSwitch />
        </LanguageProvider>
      </body>
    </html>
  );
}
