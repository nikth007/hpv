'use client';

import Link from 'next/link';
import {
  ArrowRight, ClipboardCheck, FlaskConical, HeartPulse, Lock,
  LogIn, PackageCheck, Phone, ScanLine, ShieldCheck, Stethoscope
} from 'lucide-react';
import { useEffect, useState } from 'react';
import PublicShell, { type Lang } from '@/components/PublicShell';
import { Counter } from '@/components/charts';
import { fetchJson } from '@/lib/fetch-json';
import { BRAND } from '@/lib/brand';

// The public front door. Previously `/` redirected straight to the dashboard,
// so an unauthenticated visitor -- a district officer, an auditor, a woman who
// heard about the programme -- had nowhere to land but a login box.
export default function HomePage() {
  const [lang, setLang] = useState<Lang>('en');
  const [stats, setStats] = useState<any>(null);

  useEffect(() => {
    fetchJson('/api/public/stats').then(({ data }) => setStats(data));
  }, []);

  const t = (en: string, ta: string) => (lang === 'ta' ? ta : en);

  const steps = [
    {
      icon: Stethoscope,
      en: ['Screened at your local clinic', 'A health worker registers you and collects one sample. It takes a few minutes.'],
      ta: ['அருகிலுள்ள மையத்தில் பரிசோதனை', 'சுகாதாரப் பணியாளர் உங்களைப் பதிவு செய்து ஒரு மாதிரி எடுப்பார். சில நிமிடங்களே ஆகும்.']
    },
    {
      icon: ScanLine,
      en: ['Labelled with a unique barcode', 'Every sample gets its own barcode, so it can never be mixed up with another.'],
      ta: ['தனித்துவமான பார்கோடு', 'ஒவ்வொரு மாதிரிக்கும் தனி பார்கோடு — மாறிப்போவதற்கு வாய்ப்பில்லை.']
    },
    {
      icon: PackageCheck,
      en: ['Sent to the hub laboratory', 'Samples travel to IOG Egmore with a digital manifest. Every handover is recorded.'],
      ta: ['மைய ஆய்வகத்திற்கு அனுப்பப்படும்', 'எழும்பூர் IOG-க்கு டிஜிட்டல் பட்டியலுடன் செல்லும். ஒவ்வொரு பரிமாற்றமும் பதிவாகும்.']
    },
    {
      icon: FlaskConical,
      en: ['Tested for high-risk HPV', 'The laboratory runs an HPV DNA test and records the result against that barcode.'],
      ta: ['அதிக ஆபத்துள்ள HPV பரிசோதனை', 'ஆய்வகம் HPV DNA பரிசோதனை செய்து முடிவைப் பதிவு செய்யும்.']
    },
    {
      icon: HeartPulse,
      en: ['Followed up if needed', 'If the result is positive you are referred for further care, and that referral is tracked to closure.'],
      ta: ['தேவைப்பட்டால் தொடர் சிகிச்சை', 'முடிவு நேர்மறையாக இருந்தால் மேல் சிகிச்சைக்கு பரிந்துரைக்கப்படும், அது முடியும் வரை கண்காணிக்கப்படும்.']
    }
  ];

  const forStaff = [
    { icon: ClipboardCheck, en: ['Spoke coordinators', 'Register a woman and print her sample barcode in under a minute. Build a dispatch manifest by scanning.'], ta: ['மைய ஒருங்கிணைப்பாளர்கள்', 'ஒரு நிமிடத்திற்குள் பதிவு செய்து பார்கோடு அச்சிடலாம். ஸ்கேன் செய்து அனுப்பும் பட்டியல் உருவாக்கலாம்.'] },
    { icon: PackageCheck, en: ['Hub staff', 'Scan each vial in as the box is opened. Anything missing is flagged, not lost.'], ta: ['மைய ஊழியர்கள்', 'பெட்டி திறக்கும்போது ஒவ்வொரு மாதிரியையும் ஸ்கேன் செய்யவும். காணாமல் போனவை குறிக்கப்படும்.'] },
    { icon: FlaskConical, en: ['Laboratory', 'Work the queue oldest first, with the waiting time on every row.'], ta: ['ஆய்வகம்', 'பழையது முதலில் — ஒவ்வொரு வரிசையிலும் காத்திருப்பு நேரம் தெரியும்.'] },
    { icon: ShieldCheck, en: ['Programme managers', 'Daily operations, results, follow-up and turnaround, exportable as CSV.'], ta: ['திட்ட மேலாளர்கள்', 'தினசரி செயல்பாடு, முடிவுகள், தொடர்நடவடிக்கை மற்றும் கால அளவு — CSV ஆக பதிவிறக்கலாம்.'] }
  ];

  return (
    <PublicShell lang={lang} setLang={setLang}>
      {/* ------------------------------------------------------------ hero */}
      <section className="pub-hero">
        <div className="pub-wrap pub-hero-inner">
          <div>
            <p className="pub-eyebrow">{t(BRAND.programme, BRAND.programmeTa)}</p>
            <h1>
              {t('Every sample accounted for, from the clinic to the laboratory and back.',
                 'ஒவ்வொரு மாதிரியும் கணக்கில் — மையத்திலிருந்து ஆய்வகம் வரை, மீண்டும் திரும்ப.')}
            </h1>
            <p className="pub-lede">
              {t(`${BRAND.name} is the digital backbone of the hub-and-spoke cervical cancer screening programme run from ${BRAND.hub}. It records every sample from collection to result, and every positive result through to follow-up.`,
                 `${BRAND.name} என்பது ${BRAND.hub} மையமாகச் செயல்படும் கருப்பைவாய் புற்றுநோய் பரிசோதனைத் திட்டத்தின் டிஜிட்டல் அடித்தளம். ஒவ்வொரு மாதிரியையும் சேகரிப்பு முதல் முடிவு வரை பதிவு செய்கிறது.`)}
            </p>
            <div className="pub-hero-actions">
              <Link className="btn btn-lg" href="/login">
                <LogIn size={20} aria-hidden="true" />{t('Staff login', 'ஊழியர் உள்நுழைவு')}
              </Link>
              <Link className="btn secondary btn-lg" href="/about">
                {t('About the programme', 'திட்டம் பற்றி')}<ArrowRight size={18} aria-hidden="true" />
              </Link>
            </div>
            <p className="pub-note">
              <Lock size={14} aria-hidden="true" />
              {t('This system is for authorised health staff. Aadhaar numbers are never stored in full.',
                 'இது அங்கீகரிக்கப்பட்ட சுகாதாரப் பணியாளர்களுக்கானது. ஆதார் எண் முழுமையாக சேமிக்கப்படுவதில்லை.')}
            </p>
          </div>

          {/* Programme reach. Aggregate only -- no clinical rates in public. */}
          <aside className="pub-stats" aria-label={t('Programme reach', 'திட்ட அளவு')}>
            <h2>{t('Programme reach', 'திட்ட அளவு')}</h2>
            {!stats || stats.available === false ? (
              <p className="pub-muted">{t('Figures are being updated.', 'புள்ளிவிவரங்கள் புதுப்பிக்கப்படுகின்றன.')}</p>
            ) : (
              <dl>
                <div><dt>{t('Women screened', 'பரிசோதிக்கப்பட்ட பெண்கள்')}</dt><dd><Counter value={stats.womenScreened || 0} /></dd></div>
                <div><dt>{t('Samples collected', 'சேகரிக்கப்பட்ட மாதிரிகள்')}</dt><dd><Counter value={stats.samplesCollected || 0} /></dd></div>
                <div><dt>{t('Results delivered', 'வழங்கப்பட்ட முடிவுகள்')}</dt><dd><Counter value={stats.resultsDelivered || 0} /></dd></div>
                <div><dt>{t('Centres live', 'செயல்படும் மையங்கள்')}</dt><dd><Counter value={stats.centresLive || 0} /></dd></div>
              </dl>
            )}
            <p className="pub-muted pub-stats-note">
              {t('Aggregate figures only. No individual information is published.',
                 'மொத்த எண்ணிக்கை மட்டும். தனிநபர் தகவல் வெளியிடப்படுவதில்லை.')}
            </p>
          </aside>
        </div>
      </section>

      {/* ------------------------------------------------- what happens */}
      <section className="pub-section">
        <div className="pub-wrap">
          <h2>{t('What happens to your sample', 'உங்கள் மாதிரிக்கு என்ன நடக்கிறது')}</h2>
          <p className="pub-section-lede">
            {t('Five steps, each one recorded with a time and the person who did it.',
               'ஐந்து படிகள் — ஒவ்வொன்றும் நேரத்துடனும் செய்தவரின் பெயருடனும் பதிவாகும்.')}
          </p>
          <ol className="pub-steps">
            {steps.map((s, i) => {
              const Icon = s.icon;
              const [title, body] = lang === 'ta' ? s.ta : s.en;
              return (
                <li key={i}>
                  <span className="pub-step-num" aria-hidden="true">{i + 1}</span>
                  <Icon size={22} aria-hidden="true" />
                  <strong>{title}</strong>
                  <p>{body}</p>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      {/* ------------------------------------------------------ for staff */}
      <section className="pub-section pub-section-alt">
        <div className="pub-wrap">
          <h2>{t('Who uses it', 'யார் பயன்படுத்துகிறார்கள்')}</h2>
          <div className="pub-cards">
            {forStaff.map((r, i) => {
              const Icon = r.icon;
              const [title, body] = lang === 'ta' ? r.ta : r.en;
              return (
                <div className="pub-card" key={i}>
                  <Icon size={24} aria-hidden="true" />
                  <strong>{title}</strong>
                  <p>{body}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ---------------------------------------------------------- help */}
      <section className="pub-section">
        <div className="pub-wrap pub-help-band">
          <div>
            <h2>{t('Need help?', 'உதவி தேவையா?')}</h2>
            <p>
              {t('If you are a health worker and cannot sign in, or you need a new account for your centre, contact the programme helpline.',
                 'உள்நுழைய முடியவில்லையா, அல்லது உங்கள் மையத்திற்கு புதிய கணக்கு தேவையா? உதவி எண்ணைத் தொடர்பு கொள்ளவும்.')}
            </p>
          </div>
          <a className="btn btn-lg" href={`tel:${BRAND.helpline.replace(/\D/g, '')}`}>
            <Phone size={20} aria-hidden="true" />{BRAND.helpline}
          </a>
        </div>
      </section>
    </PublicShell>
  );
}
