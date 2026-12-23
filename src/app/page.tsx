import { getTr } from '@/lib/i18n/server';
import Link from 'next/link';
import { UploadForm } from '@/components/UploadForm';
import { RecentJobs } from '@/components/RecentJobs';
import { LogoutButton } from '@/components/LogoutButton';

export default async function HomePage() {
  const tr = await getTr();
  return (
    <main className="relative flex flex-col items-center px-4 py-16 md:py-24">
      <div className="absolute top-4 right-4 flex gap-4">
        <Link href="/kalender" className="text-sm text-gray-400 hover:text-white">{tr('Kalender')}</Link>
        <Link href="/settings" className="text-sm text-gray-400 hover:text-white">{tr('Inställningar')}</Link>
        <LogoutButton />
      </div>
      <div className="text-center mb-12 max-w-2xl">
        <h1 className="text-3xl md:text-5xl font-bold mb-4 tracking-tight">
          Auto <span className="text-accent-400">Clipper</span>
        </h1>
        <p className="text-gray-400 text-base md:text-lg leading-relaxed">{tr('Ladda upp en lång video eller klistra in en YouTube-länk. AI:n hittar de bästa ögonblicken, klipper ut dem, följer talaren i bild och lägger på animerade texter automatiskt - redo för TikTok, Reels och Shorts. Finjustera sen varje klipp i redigeraren.')}</p>
      </div>
      <UploadForm />
      <RecentJobs />
    </main>
  );
}
