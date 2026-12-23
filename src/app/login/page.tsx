import { Suspense } from 'react';
import { LoginForm } from './LoginForm';

import { getTr } from '@/lib/i18n/server';

export async function generateMetadata() {
  const tr = await getTr();
  return { title: tr('Logga in · Auto Clipper') };
}

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <Suspense>
        <LoginForm />
      </Suspense>
    </main>
  );
}
