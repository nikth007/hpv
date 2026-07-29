'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { BarChart3, ClipboardList, FlaskConical, Home, LogOut, Menu, PackageCheck, Printer, Search, Settings, UserPlus, UsersRound, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { Role, SessionUser } from '@/lib/types';
import { fetchJson } from '@/lib/fetch-json';
import ConnectionBanner from '@/components/ConnectionBanner';
import { isPublicPath } from '@/lib/brand';

type NavItem = {
  label: string;
  href: string;
  roles: Role[];
  icon: LucideIcon;
};

const nav: NavItem[] = [
  { label: 'Dashboard', href: '/dashboard', roles: ['admin', 'hub', 'lab', 'spoke'], icon: Home },
  { label: 'Register', href: '/register/quick', roles: ['admin', 'hub', 'spoke'], icon: UserPlus },
  { label: 'Search / Full form', href: '/register', roles: ['admin', 'hub', 'spoke'], icon: Search },
  { label: 'Samples', href: '/samples', roles: ['admin', 'hub', 'lab', 'spoke'], icon: Printer },
  { label: 'Dispatch', href: '/batches', roles: ['admin', 'hub', 'spoke'], icon: ClipboardList },
  { label: 'Hub Receive', href: '/hub', roles: ['admin', 'hub'], icon: PackageCheck },
  { label: 'Lab', href: '/lab', roles: ['admin', 'lab'], icon: FlaskConical },
  { label: 'Referrals', href: '/referrals', roles: ['admin', 'hub', 'spoke'], icon: UsersRound },
  { label: 'Reports', href: '/reports', roles: ['admin', 'hub'], icon: BarChart3 },
  { label: 'Admin', href: '/admin', roles: ['admin'], icon: Settings }
];

function labelForRole(role?: Role) {
  if (role === 'admin') return 'Admin';
  if (role === 'hub') return 'Hub';
  if (role === 'lab') return 'Lab';
  if (role === 'spoke') return 'Spoke';
  return 'User';
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [navOpen, setNavOpen] = useState(false);

  // The homepage, login and the information pages render outside this shell and
  // must not trigger a session check -- a visitor who has never logged in would
  // otherwise be bounced to /login from the front door.
  const isPublic = isPublicPath(pathname);

  useEffect(() => {
    if (isPublic) return;
    fetchJson('/api/auth/me').then((r) => r.data || {}).then((data) => {
      if (!data.user) router.replace('/login');
      setUser(data.user);
    });
  }, [isPublic, pathname, router]);

  // Navigating on a phone should close the menu and return to the page content.
  useEffect(() => { setNavOpen(false); }, [pathname]);

  const visibleNav = useMemo(() => nav.filter((item) => user?.role && item.roles.includes(user.role)), [user?.role]);

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.replace('/login');
  }

  if (isPublic) return <>{children}</>;

  return (
    <div className="shell">
      {/* Phone-only bar: the sidebar is collapsed below 960px so the page content
          starts at the top of the screen instead of below a nine-item nav list. */}
      <div className="mobile-bar no-print">
        <div className="brand">
          <div className="logo">HPV</div>
          <div>
            <h1>Screening Backbone</h1>
            <p>{user?.centerName || 'IOG hub and spokes'}</p>
          </div>
        </div>
        <button
          className="btn secondary icon-btn"
          onClick={() => setNavOpen((open) => !open)}
          aria-expanded={navOpen}
          aria-controls="app-nav"
          aria-label={navOpen ? 'Close menu' : 'Open menu'}
        >
          {navOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
        </button>
      </div>
      <aside id="app-nav" className={`sidebar${navOpen ? ' open' : ''}`}>
        <div className="brand desktop-only">
          <div className="logo">HPV</div>
          <div>
            <h1>Screening Backbone</h1>
            <p>IOG hub and spokes</p>
          </div>
        </div>
        <nav className="nav">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            return (
              <Link key={item.href} className={pathname === item.href ? 'active' : ''} href={item.href}>
                <Icon size={18} aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
        <div className="sidebar-foot">
          <strong>{user?.centerName || 'Loading center...'}</strong>
          <span>{user?.fullName || 'Authorised user'} / {labelForRole(user?.role)}</span>
          <button className="btn secondary icon-btn" onClick={logout} aria-label="Logout">
            <LogOut size={16} aria-hidden="true" />
            Logout
          </button>
        </div>
      </aside>
      <main className="main">
        <ConnectionBanner />
        {children}
      </main>
    </div>
  );
}
