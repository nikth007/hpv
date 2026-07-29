'use client';

import Link from 'next/link';
import { HelpCircle, Lock, LogIn, Phone, ShieldCheck, User } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import PublicShell, { type Lang } from '@/components/PublicShell';
import { postJson } from '@/lib/fetch-json';
import { BRAND } from '@/lib/brand';

// Demo credentials are shown ONLY when the app is running without a database.
// The previous page listed all seven usernames with the shared password as
// clickable buttons and pre-filled the password field -- fine for a laptop
// demo, indefensible on a public URL carrying patient data.
const showDemoHint = process.env.NEXT_PUBLIC_DEMO_MODE === 'true';

export default function LoginPage() {
  const router = useRouter();
  const [lang, setLang] = useState<Lang>('en');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const t = (en: string, ta: string) => (lang === 'ta' ? ta : en);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const { ok, error: err } = await postJson('/api/auth/login', { username, password });
      if (!ok) return setError(err || t('Sign in failed.', 'உள்நுழைவு தோல்வி.'));
      router.replace('/dashboard');
    } finally {
      setLoading(false);
    }
  }

  return (
    <PublicShell lang={lang} setLang={setLang}>
      <section className="pub-section">
        <div className="pub-wrap login-layout">
          {/* ------------------------------------------------ the form */}
          <div className="login-box">
            <span className="pub-eyebrow">{t('Authorised access', 'அங்கீகரிக்கப்பட்ட அணுகல்')}</span>
            <h1>{t('Staff sign in', 'ஊழியர் உள்நுழைவு')}</h1>
            <p className="pub-muted">
              {t('Use the account issued to you by the programme. Accounts are tied to one centre.',
                 'திட்டத்தால் வழங்கப்பட்ட கணக்கைப் பயன்படுத்தவும். ஒவ்வொரு கணக்கும் ஒரு மையத்துடன் இணைக்கப்பட்டுள்ளது.')}
            </p>

            <form className="form" onSubmit={submit} style={{ marginTop: 18 }}>
              <div className="field">
                <label htmlFor="username">{t('Username', 'பயனர் பெயர்')}</label>
                <div className="input-icon">
                  <User size={18} aria-hidden="true" />
                  <input
                    id="username"
                    className="input"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    required
                  />
                </div>
              </div>

              <div className="field">
                <label htmlFor="password">{t('Password', 'கடவுச்சொல்')}</label>
                <div className="input-icon">
                  <Lock size={18} aria-hidden="true" />
                  <input
                    id="password"
                    className="input"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    required
                  />
                </div>
              </div>

              {error && <div className="toast error" role="alert">{error}</div>}

              <button className="btn btn-lg" disabled={loading}>
                <LogIn size={20} aria-hidden="true" />
                {loading ? t('Signing in...', 'உள்நுழைகிறது...') : t('Sign in', 'உள்நுழை')}
              </button>
            </form>

            <div className="login-help">
              <p>
                <HelpCircle size={15} aria-hidden="true" />
                <span>
                  {t('Forgotten your password? Passwords are reset by the programme administrator — call the helpline below. There is no self-service reset, so no account can be taken over by phone alone.',
                     'கடவுச்சொல் மறந்துவிட்டதா? திட்ட நிர்வாகி மட்டுமே மீட்டமைக்க முடியும் — கீழே உள்ள எண்ணை அழைக்கவும்.')}
                </span>
              </p>
              <p>
                <Phone size={15} aria-hidden="true" />
                <span>
                  <a href={`tel:${BRAND.helpline.replace(/\D/g, '')}`}>{BRAND.helpline}</a>
                  <span className="pub-muted"> · {BRAND.helplineHours}</span>
                </span>
              </p>
            </div>

            {showDemoHint && (
              <div className="toast" style={{ marginTop: 16 }}>
                <strong>{t('Demonstration mode', 'செயல்விளக்க பயன்முறை')}</strong>
                <p className="mini" style={{ margin: '6px 0 0' }}>
                  {t('No database is connected. Sign in as admin, hub, lab, stanley, kmc, kgh or phc using the seeded password.',
                     'தரவுத்தளம் இணைக்கப்படவில்லை. விதைக்கப்பட்ட கடவுச்சொல்லுடன் உள்நுழையவும்.')}
                </p>
              </div>
            )}
          </div>

          {/* ------------------------------------------- security notice */}
          <aside className="login-aside">
            <h2><ShieldCheck size={20} aria-hidden="true" />{t('Before you sign in', 'உள்நுழைவதற்கு முன்')}</h2>
            <ul>
              <li>{t('This system holds patient health information. Use it only for programme work.',
                     'இதில் நோயாளர் சுகாதாரத் தகவல் உள்ளது. திட்டப் பணிக்கு மட்டுமே பயன்படுத்தவும்.')}</li>
              <li>{t('Do not share your account. Every action is recorded against the person signed in.',
                     'உங்கள் கணக்கைப் பகிர வேண்டாம். ஒவ்வொரு செயலும் உள்நுழைந்தவரின் பெயரில் பதிவாகும்.')}</li>
              <li>{t('Aadhaar numbers are never stored in full — only a secured value and the last four digits.',
                     'ஆதார் எண் முழுமையாக சேமிக்கப்படுவதில்லை — கடைசி நான்கு இலக்கங்கள் மட்டுமே.')}</li>
              <li>{t('Sign out when you leave a shared computer.',
                     'பொது கணினியை விட்டு செல்லும்போது வெளியேறவும்.')}</li>
            </ul>
            <p className="pub-muted">
              {t('Unauthorised access to health records is an offence.',
                 'அனுமதியின்றி சுகாதாரப் பதிவுகளை அணுகுவது குற்றமாகும்.')}
              {' '}
              <Link href="/terms">{t('Terms of use', 'பயன்பாட்டு விதிகள்')}</Link>
              {' · '}
              <Link href="/privacy">{t('Privacy', 'தனியுரிமை')}</Link>
            </p>
          </aside>
        </div>
      </section>
    </PublicShell>
  );
}
