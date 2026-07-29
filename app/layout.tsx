import type { Metadata } from 'next';
import './globals.css';
import AppShell from '@/components/AppShell';
import { BRAND } from '@/lib/brand';

export const metadata: Metadata = {
  title: { default: `${BRAND.name} — ${BRAND.programme}`, template: `%s — ${BRAND.name}` },
  description: `${BRAND.tagline}. ${BRAND.programme}, ${BRAND.government}.`
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
