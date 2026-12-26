import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, ChevronDown, GraduationCap, LogIn, Mail, MapPin, Menu, Phone, X } from 'lucide-react';
import { PUBLIC_POLICY_LINKS, getPublicLegalDetails } from '../../config/legal';
import PublicMobileNav from './PublicMobileNav';

export const PUBLIC_THEMES = {
  classic: 'Classic Academic',
  minimal: 'Modern Minimal',
  premium: 'Premium Institutional',
  nature: 'Nature & Education',
};

const NAV_LINKS = [
  { key: 'home', label: 'Home', to: '/' },
  { key: 'about', label: 'About School', to: '/about' },
  { key: 'academics', label: 'Academics', to: '/academics' },
  { key: 'facilities', label: 'Facilities', to: '/facilities' },
  { key: 'gallery', label: 'Gallery', to: '/gallery' },
  { key: 'notices', label: 'Notice Board', to: '/notices' },
  { key: 'admissions', label: 'Admissions', to: '/admissions' },
  { key: 'contact', label: 'Contact', to: '/contact' },
];

const PRIMARY_KEYS = ['home', 'about', 'academics', 'admissions', 'contact'];
const PRIMARY_LINKS = NAV_LINKS.filter((item) => PRIMARY_KEYS.includes(item.key));
const MORE_LINKS = NAV_LINKS.filter((item) => !PRIMARY_KEYS.includes(item.key));

export default function PublicLayout({ school = {}, active = 'home', children, minimal = false }) {
  const [theme, setTheme] = useState(() => {
    if (typeof window === 'undefined') return 'classic';
    return localStorage.getItem('public-site-theme') || 'classic';
  });
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const moreRef = useRef(null);

  useEffect(() => {
    localStorage.setItem('public-site-theme', theme);
  }, [theme]);

  useEffect(() => {
    setMenuOpen(false);
    if (moreRef.current) moreRef.current.open = false;
  }, [location.pathname]);

  const themeKey = PUBLIC_THEMES[theme] ? theme : 'classic';
  const name = school.schoolName || 'School';
  const logoUrl = school.logoUrl;
  const phoneHref = school.phone ? `tel:${String(school.phone).split(' ').join('')}` : null;
  const legal = getPublicLegalDetails(school);
  const policyLinks = PUBLIC_POLICY_LINKS.filter((item) =>
    ['privacy', 'terms', 'refund', 'fees'].includes(item.key)
  );

  if (minimal) {
    const legalLinks = policyLinks.filter((item) => ['privacy', 'terms'].includes(item.key));

    return (
      <div className={`public-site public-site--mobile-dock theme-${themeKey} min-h-screen`}>
        <header className="ps-header">
          <div className="ps-container">
            <div className="flex h-16 items-center justify-between gap-3">
              <Link to="/" className="flex min-w-0 items-center gap-2.5" aria-label={`${name} home`}>
                {logoUrl ? (
                  <img
                    src={logoUrl}
                    alt={`${name} logo`}
                    width="32"
                    height="32"
                    className="h-8 w-8 shrink-0 rounded-md object-cover"
                  />
                ) : (
                  <span
                    className="grid h-8 w-8 shrink-0 place-items-center rounded-md"
                    style={{ background: 'var(--pine)', color: 'var(--on-pine)' }}
                  >
                    <GraduationCap size={18} strokeWidth={1.5} />
                  </span>
                )}
                <span className="truncate text-[15px] font-medium" style={{ color: 'var(--ink)' }}>
                  {name}
                </span>
              </Link>
              <nav className="hidden items-center gap-1 lg:flex" aria-label="Main navigation">
                {PRIMARY_LINKS.map(item => <Link key={item.key} to={item.to} className="ps-nav-link" aria-current={active === item.key ? 'page' : undefined}>{item.label}</Link>)}
                <Link to="/notices" className="ps-nav-link">Notices</Link>
              </nav>
              <div className="flex shrink-0 items-center gap-2">
                <Link to="/login" className="ps-btn ps-btn-primary min-h-[44px] shrink-0 gap-1.5 px-4 text-sm"><LogIn size={16} strokeWidth={1.5} />Login</Link>
                <button type="button" className="grid h-11 w-11 place-items-center rounded-md lg:hidden" style={{ border: '1px solid var(--rule)', color: 'var(--ink)' }} onClick={() => setMenuOpen(value => !value)} aria-label={menuOpen ? 'Close menu' : 'Open menu'} aria-expanded={menuOpen}>{menuOpen ? <X size={18} /> : <Menu size={18} />}</button>
              </div>
            </div>
          </div>
          {menuOpen && <div className="ps-mobile-menu lg:hidden"><nav className="ps-container flex flex-col py-3" aria-label="Mobile navigation">{NAV_LINKS.map(item => <Link key={item.key} to={item.to} className="flex min-h-[44px] items-center rounded-md px-2 py-2.5 text-[15px]" style={{ color: 'var(--ink)' }} aria-current={active === item.key ? 'page' : undefined}>{item.label}</Link>)}</nav></div>}
        </header>

        <main>{children}</main>

        {active === 'home' && <footer style={{ background: 'var(--pine-deep)', color: 'var(--on-pine)' }}>
          <div className="ps-container py-10 sm:py-12">
            <div className="flex flex-col gap-8 md:flex-row md:items-start md:justify-between md:gap-12">
              <div className="min-w-0 md:max-w-xs">
                <div className="flex items-center gap-2.5">
                  {logoUrl ? (
                    <img
                      src={logoUrl}
                      alt={`${name} logo`}
                      width="32"
                      height="32"
                      className="h-8 w-8 shrink-0 rounded-md object-cover"
                    />
                  ) : (
                    <GraduationCap size={20} strokeWidth={1.5} className="shrink-0" style={{ color: 'var(--brass)' }} />
                  )}
                  <p className="min-w-0 break-words text-lg font-medium">{name}</p>
                </div>
                <p className="mt-3 text-sm leading-6" style={{ color: 'rgba(255,255,255,.66)' }}>
                  Published school information, notices and admission enquiries.
                </p>
              </div>

              <nav
                aria-label="Footer navigation"
                className="grid grid-cols-2 gap-x-6 sm:grid-cols-3 md:flex md:max-w-2xl md:flex-wrap md:justify-end md:gap-x-5"
              >
                {NAV_LINKS.map((item) => (
                  <Link
                    key={item.key}
                    to={item.to}
                    className="ps-footer-link inline-flex min-h-[40px] items-center text-sm"
                  >
                    {item.label}
                  </Link>
                ))}
              </nav>
            </div>

            <div
              className="mt-8 flex flex-col gap-2 border-t pt-5 text-xs sm:flex-row sm:items-center sm:justify-between"
              style={{ borderColor: 'rgba(255,255,255,.14)', color: 'rgba(255,255,255,.5)' }}
            >
              <p className="break-words">
                © {new Date().getFullYear()} {name}. All rights reserved.
              </p>
              <div className="flex flex-wrap items-center gap-x-5">
                {legalLinks.map((item) => (
                  <Link
                    key={item.key}
                    to={item.to}
                    className="ps-footer-link inline-flex min-h-[40px] items-center"
                  >
                    {item.label}
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </footer>}}
        <PublicMobileNav />
      </div>
    );
  }

  return (
    <div className={`public-site theme-${themeKey} min-h-screen`}>
      <header className="ps-header">
        <div className="ps-container">
          <div className="flex h-16 items-center justify-between gap-4">
            <Link to="/" className="flex min-w-0 items-center gap-2.5" aria-label={`${name} home`}>
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt={`${name} logo`}
                  width="32"
                  height="32"
                  className="h-8 w-8 shrink-0 rounded-md object-cover"
                />
              ) : (
                <span
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-md"
                  style={{ background: 'var(--pine)', color: 'var(--on-pine)' }}
                >
                  <GraduationCap size={18} strokeWidth={1.5} />
                </span>
              )}
              <span className="truncate text-[15px] font-medium" style={{ color: 'var(--ink)' }}>
                {name}
              </span>
            </Link>

            <nav className="hidden items-center gap-0.5 xl:flex" aria-label="Main navigation">
              {PRIMARY_LINKS.map((item) => (
                <Link
                  key={item.key}
                  to={item.to}
                  className="ps-nav-link"
                  aria-current={active === item.key ? 'page' : undefined}
                >
                  {item.label}
                </Link>
              ))}

              <details ref={moreRef} className="ps-more relative">
                <summary
                  className="ps-nav-link flex cursor-pointer list-none items-center gap-1"
                  aria-current={MORE_LINKS.some((item) => item.key === active) ? 'page' : undefined}
                >
                  More
                  <ChevronDown size={14} strokeWidth={1.5} className="ps-more-chevron" />
                </summary>
                <div
                  className="absolute right-0 top-full z-10 mt-2 w-48 rounded-lg p-1.5"
                  style={{
                    background: 'var(--paper-raised)',
                    border: '1px solid var(--rule)',
                    boxShadow: '0 16px 40px rgba(15, 47, 40, 0.14)',
                  }}
                >
                  {MORE_LINKS.map((item) => (
                    <Link
                      key={item.key}
                      to={item.to}
                      className="ps-nav-link block"
                      aria-current={active === item.key ? 'page' : undefined}
                    >
                      {item.label}
                    </Link>
                  ))}
                </div>
              </details>
            </nav>

            <div className="hidden items-center gap-3 xl:flex">
              <Link to="/login" className="ps-nav-link">
                Student / Staff Login
              </Link>
              <Link to="/admissions" className="ps-btn ps-btn-primary ps-btn-sm">
                Apply for admission
                <ArrowRight size={15} strokeWidth={1.5} />
              </Link>
            </div>

            <button
              type="button"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-md xl:hidden"
              style={{ border: '1px solid var(--rule)', color: 'var(--ink)' }}
              onClick={() => setMenuOpen((value) => !value)}
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
            >
              {menuOpen ? <X size={18} strokeWidth={1.5} /> : <Menu size={18} strokeWidth={1.5} />}
            </button>
          </div>
        </div>

        {menuOpen && (
          <div className="ps-mobile-menu xl:hidden">
            <nav className="ps-container flex flex-col py-3" aria-label="Mobile navigation">
              {NAV_LINKS.map((item) => (
                <Link
                  key={item.key}
                  to={item.to}
                  className="flex min-h-[44px] items-center justify-between rounded-md px-2 py-2.5 text-[15px]"
                  style={{ color: active === item.key ? 'var(--ink)' : 'var(--ink-soft)' }}
                  aria-current={active === item.key ? 'page' : undefined}
                >
                  {item.label}
                  {active === item.key && (
                    <span className="h-px w-6" style={{ background: 'var(--brass)' }} />
                  )}
                </Link>
              ))}
              <div className="mt-3 flex flex-col gap-2 pb-3 pt-3" style={{ borderTop: '1px solid var(--rule)' }}>
                <Link to="/admissions" className="ps-btn ps-btn-primary w-full">
                  Apply for admission
                </Link>
                <Link to="/login" className="ps-btn ps-btn-ghost w-full">
                  Student / Staff Login
                </Link>
              </div>
            </nav>
          </div>
        )}
      </header>

      <main>{children}</main>

      {active === 'home' && <footer style={{ background: 'var(--pine-deep)', color: 'var(--on-pine)' }}>
        <div className="ps-container py-12">
          <div className="grid gap-8 sm:gap-10 md:grid-cols-[1.4fr_.8fr_.9fr]">
            <div>
              <div className="flex items-center gap-2.5">
                {logoUrl ? (
                  <img
                    src={logoUrl}
                    alt={`${name} logo`}
                    width="32"
                    height="32"
                    className="h-8 w-8 shrink-0 rounded-md object-cover"
                  />
                ) : (
                  <GraduationCap size={20} strokeWidth={1.5} className="shrink-0" style={{ color: 'var(--brass)' }} />
                )}
                <p className="min-w-0 break-words text-lg font-medium">{name}</p>
              </div>
              <p className="mt-4 max-w-sm text-sm leading-6" style={{ color: 'rgba(255,255,255,.66)' }}>
                Published school information, notices and admission enquiries, maintained by the school office.
              </p>
            </div>

            <div>
              <p className="text-xs font-medium" style={{ color: 'rgba(255,255,255,.5)' }}>
                Explore
              </p>
              <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-0.5 text-sm">
                {NAV_LINKS.map((item) => (
                  <Link key={item.key} to={item.to} className="ps-footer-link inline-flex min-h-[40px] items-center">
                    {item.label}
                  </Link>
                ))}
              </div>
            </div>

            <div className="min-w-0">
              <p className="text-xs font-medium" style={{ color: 'rgba(255,255,255,.5)' }}>
                Contact
              </p>
              <div className="mt-3 space-y-3 text-sm">
                {school.address && (
                  <p className="flex gap-2.5">
                    <MapPin size={16} strokeWidth={1.5} className="mt-0.5 shrink-0" style={{ color: 'var(--brass)' }} />
                    <span className="min-w-0 break-words">{school.address}</span>
                  </p>
                )}
                {school.phone && (
                  <a className="flex gap-2.5 ps-footer-link" href={phoneHref}>
                    <Phone size={16} strokeWidth={1.5} className="mt-0.5 shrink-0" style={{ color: 'var(--brass)' }} />
                    <span className="min-w-0 break-words">{school.phone}</span>
                  </a>
                )}
                {school.email && (
                  <a className="flex gap-2.5 ps-footer-link" href={`mailto:${school.email}`}>
                    <Mail size={16} strokeWidth={1.5} className="mt-0.5 shrink-0" style={{ color: 'var(--brass)' }} />
                    <span className="min-w-0 break-all">{school.email}</span>
                  </a>
                )}
                {!school.address && !school.phone && !school.email && (
                  <p style={{ color: 'rgba(255,255,255,.6)' }}>Contact details are not published yet.</p>
                )}
              </div>

              <label className="mt-5 block">
                <span className="text-xs font-medium" style={{ color: 'rgba(255,255,255,.5)' }}>
                  Display theme
                </span>
                <select
                  value={themeKey}
                  onChange={(event) => setTheme(event.target.value)}
                  className="ps-select mt-2 min-h-[44px] w-full sm:min-h-0"
                  style={{
                    color: 'var(--ink)',
                    background: 'var(--paper-raised)',
                    borderColor: 'rgba(255,255,255,.24)',
                  }}
                  aria-label="Website theme"
                >
                  {Object.entries(PUBLIC_THEMES).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          <div
            className="mt-10 grid gap-8 border-t pt-8 text-sm md:grid-cols-3"
            style={{ borderColor: 'rgba(255,255,255,.14)' }}
          >
            <div>
              <p className="text-xs font-medium" style={{ color: 'rgba(255,255,255,.5)' }}>
                Legal &amp; policies
              </p>
              <div className="mt-3 grid gap-2">
                {policyLinks.map((item) => (
                  <Link key={item.key} to={item.to} className="ps-footer-link inline-flex min-h-[40px] items-center">
                    {item.label}
                  </Link>
                ))}
              </div>
            </div>

            <div className="min-w-0">
              <p className="text-xs font-medium" style={{ color: 'rgba(255,255,255,.5)' }}>
                School / legal entity
              </p>
              <div className="mt-3 space-y-1.5 break-words text-[13px] leading-5" style={{ color: 'rgba(255,255,255,.68)' }}>
                <p>{legal.legalEntityName}</p>
                <p>{legal.schoolAddress || legal.registeredAddress}</p>
                <p>{legal.registrationInfo}</p>
              </div>
            </div>

            <div className="min-w-0">
              <p className="text-xs font-medium" style={{ color: 'rgba(255,255,255,.5)' }}>
                Grievance Officer
              </p>
              <div className="mt-3 space-y-1.5 break-words text-[13px] leading-5" style={{ color: 'rgba(255,255,255,.68)' }}>
                <p>
                  {legal.grievanceOfficerName} · {legal.grievanceOfficerDesignation}
                </p>
                <p className="break-all">Email: {legal.grievanceOfficerEmail}</p>
                <p>Phone: {legal.grievanceOfficerPhone}</p>
                <p>Support hours: {legal.supportHours}</p>
              </div>
            </div>
          </div>

          <div
            className="mt-8 flex flex-col gap-2 border-t pt-5 text-xs sm:flex-row sm:items-center sm:justify-between"
            style={{ borderColor: 'rgba(255,255,255,.14)', color: 'rgba(255,255,255,.5)' }}
          >
            <p className="break-words">
              © {new Date().getFullYear()} {legal.legalEntityName} ({name}). All rights reserved.
            </p>
            <p className="break-words">Design direction adapted from Unslop by Damir Sokolovsky (CC BY 4.0).</p>
          </div>
        </div>
      </footer>}
    </div>
  );
}
