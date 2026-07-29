'use client';

import { useState } from 'react';
import PublicShell, { type Lang } from '@/components/PublicShell';

// Shared layout for the static information pages a government portal is
// expected to carry: About, Privacy, Terms.
export default function InfoPage({
  titleEn, titleTa, children
}: { titleEn: string; titleTa: string; children: (t: (en: string, ta: string) => string) => React.ReactNode }) {
  const [lang, setLang] = useState<Lang>('en');
  const t = (en: string, ta: string) => (lang === 'ta' ? ta : en);
  return (
    <PublicShell lang={lang} setLang={setLang}>
      <section className="pub-section">
        <div className="pub-wrap pub-prose">
          <h1>{t(titleEn, titleTa)}</h1>
          {children(t)}
        </div>
      </section>
    </PublicShell>
  );
}
