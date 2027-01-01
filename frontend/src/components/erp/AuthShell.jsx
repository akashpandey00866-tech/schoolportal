import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { GraduationCap } from 'lucide-react';
import { appearanceVars, schoolAppearance } from '../public/Appearance';
import ThemeToggle from '../ThemeToggle';
import { getApiBaseUrl } from '../../config';
import { PUBLIC_POLICY_LINKS, getPublicLegalDetails } from '../../config/legal';

/**
 * Shared editorial shell for the unauthenticated screens (sign in, password
 * reset). It mirrors the Prospectus tokens used inside the portals without
 * requiring a session, and reads the school name from the public endpoint.
 */
export default function AuthShell({ children, icon: Icon = GraduationCap }) {
  const [school, setSchool] = useState({});

  useEffect(() => {
    let cancelled = false;
    fetch(`${getApiBaseUrl()}/public`)
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (!cancelled) setSchool(payload?.data?.school || {});
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const schoolName = school.schoolName || '';
  const legal = getPublicLegalDetails(school);

  return (
    <div style={appearanceVars(schoolAppearance(school))} className="erp erp-auth relative min-h-screen bg-slate-50 px-4 py-10 sm:px-6 lg:py-16">
      <div className="absolute right-4 top-4 z-10">
        <ThemeToggle />
      </div>

      <div className="mx-auto grid w-full max-w-5xl items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,430px)]">
        <section className="text-center lg:text-left">
          <div
            className="mx-auto mb-5 grid h-12 w-12 place-items-center rounded-xl lg:mx-0"
            style={{ background: 'var(--e-pine)', color: 'var(--e-on-pine)' }}
            aria-hidden="true"
          >
            <Icon className="h-6 w-6" strokeWidth={1.5} />
          </div>

          <p className="erp-eyebrow justify-center lg:justify-start">School portal</p>
          <h1 className="mt-3 text-3xl leading-tight sm:text-4xl">
            {schoolName || 'School ERP'}
          </h1>
          <p
            className="mx-auto mt-3 max-w-md text-sm leading-6 lg:mx-0"
            style={{ color: 'var(--e-ink-muted)' }}
          >
            One workspace for administration, accounts, teaching and student
            records.
          </p>

          <div
            className="mx-auto mt-8 hidden max-w-sm pt-6 text-left lg:block"
            style={{ borderTop: '1px solid var(--e-rule)' }}
          >
            <p className="erp-stat-label">Portal access</p>
            <p className="mt-2 text-[12.5px] leading-6" style={{ color: 'var(--e-ink-soft)' }}>
              Administration &amp; enrolment · Fees &amp; accounts · Teaching
              &amp; attendance · Student records
            </p>
          </div>
        </section>

        <section className="w-full">
          <div className="erp-card p-6 sm:p-8">{children}</div>
          <p
            className="mt-4 text-center text-[11px]"
            style={{ color: 'var(--e-ink-muted)' }}
          >
            Authorised school users only. Contact the school office if you need access.
          </p>
          <p
            className="mt-2 text-center text-[11px] leading-5"
            style={{ color: 'var(--e-ink-muted)' }}
          >
            By signing in, you agree to our{' '}
            <Link to="/terms" className="underline hover:no-underline" style={{ color: 'var(--e-pine)' }}>
              Terms &amp; Conditions
            </Link>{' '}
            and acknowledge our{' '}
            <Link to="/privacy-policy" className="underline hover:no-underline" style={{ color: 'var(--e-pine)' }}>
              Privacy Policy
            </Link>
            .
          </p>
        </section>
      </div>

      <footer
        className="mx-auto mt-10 w-full max-w-5xl border-t pt-5 text-center text-[11px] leading-5"
        style={{ borderColor: 'var(--e-rule)', color: 'var(--e-ink-muted)' }}
      >
        <nav aria-label="Legal and policy pages" className="flex flex-wrap justify-center gap-x-4 gap-y-1">
          {PUBLIC_POLICY_LINKS.map((item) => (
            <Link
              key={item.key}
              to={item.to}
              className="underline-offset-2 hover:underline"
              style={{ color: 'var(--e-ink-soft)' }}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <p className="mt-2">
          School / legal entity: {legal.legalEntityName} · {legal.schoolAddress || legal.registeredAddress}
        </p>
        <p className="mt-1">
          Grievance Officer: {legal.grievanceOfficerName} ({legal.grievanceOfficerDesignation}) ·
          Email: {legal.grievanceOfficerEmail} · Phone: {legal.grievanceOfficerPhone} ·
          Support hours: {legal.supportHours}
        </p>
      </footer>
    </div>
  );
}
