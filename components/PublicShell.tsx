'use client';

import Link from 'next/link';
import { Menu, Phone, Type, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { BRAND } from '@/lib/brand';

export type Lang = 'en' | 'ta';

// Chrome for the pages a member of the public or an unauthenticated health
// worker can reach. Modelled on what Ni-kshay and TN-HMIS carry, because those
// conventions are what a government reviewer looks for:
//
//  * the emblem row and owning department, stated plainly;
//  * a helpline in the header, not buried in a footer;
//  * About / Privacy / Terms reachable without logging in;
//  * accessibility controls (skip link, text size) that actually work;
//  * an English/Tamil toggle -- this is a Tamil Nadu programme.
export default function PublicShell({
  children,
  lang,
  setLang
}: {
  children: React.ReactNode;
  lang: Lang;
  setLang: (l: Lang) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [textScale, setTextScale] = useState(0);

  // Text sizing is a stated requirement of Indian government web guidelines and
  // genuinely matters for older staff on small screens.
  useEffect(() => {
    document.documentElement.style.fontSize = `${100 + textScale * 12.5}%`;
    return () => { document.documentElement.style.fontSize = ''; };
  }, [textScale]);

  const t = (en: string, ta: string) => (lang === 'ta' ? ta : en);

  const nav = [
    { href: '/', en: 'Home', ta: 'முகப்பு' },
    { href: '/about', en: 'About the programme', ta: 'திட்டம் பற்றி' },
    { href: '/privacy', en: 'Privacy', ta: 'தனியுரிமை' },
    { href: '/terms', en: 'Terms of use', ta: 'பயன்பாட்டு விதிகள்' }
  ];

  return (
    <div className="pub">
      <a href="#main" className="skip-link">{t('Skip to main content', 'முதன்மை உள்ளடக்கத்திற்குச் செல்')}</a>

      {/* Government identity strip, above the product's own branding. */}
      <div className="pub-govbar">
        <div className="pub-wrap pub-govbar-inner">
          <span>{t(BRAND.government, BRAND.governmentTa)} · {t(BRAND.department, BRAND.departmentTa)}</span>
          <div className="pub-govbar-tools">
            <div className="pub-textsize" role="group" aria-label={t('Text size', 'எழுத்து அளவு')}>
              <Type size={13} aria-hidden="true" />
              <button onClick={() => setTextScale((s) => Math.max(-1, s - 1))} aria-label={t('Decrease text size', 'எழுத்தை சிறிதாக்கு')}>A−</button>
              <button onClick={() => setTextScale(0)} aria-label={t('Reset text size', 'இயல்பு அளவு')}>A</button>
              <button onClick={() => setTextScale((s) => Math.min(2, s + 1))} aria-label={t('Increase text size', 'எழுத்தை பெரிதாக்கு')}>A+</button>
            </div>
            <div className="pub-lang" role="group" aria-label="Language">
              <button aria-pressed={lang === 'en'} className={lang === 'en' ? 'is-on' : ''} onClick={() => setLang('en')}>English</button>
              <button aria-pressed={lang === 'ta'} className={lang === 'ta' ? 'is-on' : ''} onClick={() => setLang('ta')}>தமிழ்</button>
            </div>
          </div>
        </div>
      </div>

      <header className="pub-header">
        <div className="pub-wrap pub-header-inner">
          <Link href="/" className="pub-brand">
            <span className="pub-logo" aria-hidden="true">{BRAND.initials}</span>
            <span>
              <strong>{BRAND.name}</strong>
              <em>{t(BRAND.programme, BRAND.programmeTa)}</em>
            </span>
          </Link>

          <nav className={`pub-nav${menuOpen ? ' is-open' : ''}`} aria-label={t('Main', 'முதன்மை')}>
            {nav.map((item) => (
              <Link key={item.href} href={item.href} onClick={() => setMenuOpen(false)}>
                {t(item.en, item.ta)}
              </Link>
            ))}
            <Link className="btn" href="/login" onClick={() => setMenuOpen(false)}>
              {t('Staff login', 'ஊழியர் உள்நுழைவு')}
            </Link>
          </nav>

          <button
            className="pub-menu-toggle"
            onClick={() => setMenuOpen((o) => !o)}
            aria-expanded={menuOpen}
            aria-label={menuOpen ? t('Close menu', 'மூடு') : t('Open menu', 'பட்டியல்')}
          >
            {menuOpen ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}
          </button>
        </div>
      </header>

      <main id="main" className="pub-main">{children}</main>

      <footer className="pub-footer">
        <div className="pub-wrap pub-footer-grid">
          <div>
            <strong>{BRAND.name}</strong>
            <p>{t(BRAND.tagline, BRAND.taglineTa)}</p>
            <p className="pub-muted">{BRAND.hub}</p>
          </div>
          <div>
            <strong>{t('Help', 'உதவி')}</strong>
            <p className="pub-help">
              <Phone size={14} aria-hidden="true" />
              <a href={`tel:${BRAND.helpline.replace(/\D/g, '')}`}>{BRAND.helpline}</a>
            </p>
            <p className="pub-muted">{BRAND.helplineHours}</p>
            <p className="pub-muted">{BRAND.supportEmail}</p>
          </div>
          <div>
            <strong>{t('Information', 'தகவல்')}</strong>
            <ul>
              {nav.slice(1).map((item) => (
                <li key={item.href}><Link href={item.href}>{t(item.en, item.ta)}</Link></li>
              ))}
            </ul>
          </div>
        </div>
        <div className="pub-wrap pub-footer-bar">
          <span>
            {t(BRAND.government, BRAND.governmentTa)} · {BRAND.mission}
          </span>
          <span>
            {t('This site is best viewed in a current browser. Content owned and maintained by the programme.',
               'இந்த தளம் நவீன உலாவியில் சிறப்பாகச் செயல்படும். உள்ளடக்கம் திட்டத்தால் பராமரிக்கப்படுகிறது.')}
          </span>
        </div>
      </footer>
    </div>
  );
}
