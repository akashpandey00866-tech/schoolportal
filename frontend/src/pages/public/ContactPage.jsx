import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Clock, Mail, MapPin, Phone } from 'lucide-react';
import PublicLayout from '../../components/public/PublicLayout';
import { EmptyState, Folio, PageHero, SectionHeading } from '../../components/public/PublicUI';
import { getApiBaseUrl } from '../../config';
import { getPublicLegalDetails } from '../../config/legal';

const emptySite = { school: {}, classes: [], session: null };

export default function ContactPage() {
  const [site, setSite] = useState(emptySite);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const siteRes = await fetch(`${getApiBaseUrl()}/public`);
        const siteData = siteRes.ok ? await siteRes.json() : { data: emptySite };
        setSite(siteData.data || emptySite);
      } catch (error) {
        console.error('Failed to fetch contact page data:', error);
      } finally {
        setLoaded(true);
      }
    };

    fetchData();
  }, []);

  const school = site.school || {};
  const legal = getPublicLegalDetails(school);
  const mailto = school.email
    ? `mailto:${school.email}?subject=${encodeURIComponent('Enquiry from the school website')}`
    : null;

  const channels = [
    {
      icon: MapPin,
      label: 'Visit the school',
      value: school.address,
      href: null,
      note: 'Visits are arranged with the school office.',
    },
    {
      icon: Phone,
      label: 'Call the school',
      value: school.phone,
      href: school.phone ? `tel:${String(school.phone).split(' ').join('')}` : null,
      note: 'Use the number published by the school office.',
    },
    {
      icon: Mail,
      label: 'Email the school',
      value: school.email,
      href: mailto,
      note: 'Describe your question and the office will reply by email.',
    },
  ].filter((channel) => channel.value);

  return (
    <PublicLayout school={school} active="contact">
      <PageHero
        index="07"
        eyebrow="Contact"
        title="Contact the school office"
        lede="Reach the school office for admissions, academic information, or general questions."
      />

      <section className="ps-section" style={{ borderBottom: '1px solid var(--rule)' }}>
        <div className="ps-container grid gap-10 lg:grid-cols-[.8fr_1.2fr] lg:gap-16">
          <SectionHeading index="Details" title="Published contact details" />

          <div>
            {channels.length > 0 ? (
              <div className="grid gap-5 sm:grid-cols-2">
                {channels.map((channel) => {
                  const Icon = channel.icon;
                  return (
                    <article key={channel.label} className="ps-card p-5">
                      <Icon size={20} strokeWidth={1.5} style={{ color: 'var(--brass-ink)' }} />
                      <h3 className="mt-3 text-[15px] font-medium" style={{ color: 'var(--ink)' }}>
                        {channel.label}
                      </h3>
                      {channel.href ? (
                        <a
                          href={channel.href}
                          className="mt-1.5 block break-words text-[15px]"
                          style={{ color: 'var(--pine)' }}
                        >
                          {channel.value}
                        </a>
                      ) : (
                        <p className="mt-1.5 text-[15px]" style={{ color: 'var(--ink)' }}>
                          {channel.value}
                        </p>
                      )}
                      <p className="mt-2 text-[13px] leading-5" style={{ color: 'var(--ink-muted)' }}>
                        {channel.note}
                      </p>
                    </article>
                  );
                })}
              </div>
            ) : (
              <EmptyState icon={MapPin} title={loaded ? 'Contact details not published yet' : 'Loading contact details'}>
                {loaded
                  ? 'The school office has not published a phone number, email address or postal address yet.'
                  : 'Fetching the contact details published by the school office.'}
              </EmptyState>
            )}
          </div>
        </div>
      </section>

      <section className="ps-section" style={{ borderBottom: '1px solid var(--rule)' }}>
        <div className="ps-container grid gap-10 lg:grid-cols-[.8fr_1.2fr] lg:gap-16">
          <SectionHeading
            index="Support"
            title="Support hours & Grievance Officer"
            lede="For portal access, fee payment or privacy requests, contact the school office or the Grievance Officer."
          />
          <div className="grid gap-5 sm:grid-cols-2">
            <article className="ps-card p-5">
              <Clock size={20} strokeWidth={1.5} style={{ color: 'var(--brass-ink)' }} />
              <h3 className="mt-3 text-[15px] font-medium" style={{ color: 'var(--ink)' }}>
                Support hours
              </h3>
              <p className="mt-1.5 text-[15px]" style={{ color: 'var(--ink)' }}>
                {legal.supportHours}
              </p>
              <p className="mt-2 text-[13px] leading-5" style={{ color: 'var(--ink-muted)' }}>
                Support is available during the School&apos;s working hours. For urgent
                online fee payment issues, quote your Razorpay transaction reference.
              </p>
            </article>

            <article className="ps-card p-5">
              <Mail size={20} strokeWidth={1.5} style={{ color: 'var(--brass-ink)' }} />
              <h3 className="mt-3 text-[15px] font-medium" style={{ color: 'var(--ink)' }}>
                Grievance Officer
              </h3>
              <p className="mt-1.5 text-[15px]" style={{ color: 'var(--ink)' }}>
                {legal.grievanceOfficerName}
              </p>
              <p className="text-[13px]" style={{ color: 'var(--ink-muted)' }}>
                {legal.grievanceOfficerDesignation}
              </p>
              <p className="mt-2 text-[13px] leading-5" style={{ color: 'var(--ink-soft)' }}>
                Email: {legal.grievanceOfficerEmail}
                <br />
                Phone: {legal.grievanceOfficerPhone}
              </p>
            </article>

            <article className="ps-card p-5 sm:col-span-2">
              <h3 className="text-[15px] font-medium" style={{ color: 'var(--ink)' }}>
                School / legal entity details
              </h3>
              <p className="mt-1.5 text-[13px] leading-6" style={{ color: 'var(--ink-soft)' }}>
                {legal.legalEntityName}
                <br />
                Registered address: {legal.registeredAddress}
                <br />
                School address: {legal.schoolAddress || legal.registeredAddress}
                <br />
                {legal.registrationInfo}
              </p>
            </article>
          </div>
        </div>
      </section>

      <section className="ps-section" style={{ borderBottom: '1px solid var(--rule)' }}>
        <div className="ps-container grid gap-6 md:grid-cols-2">
          <article className="ps-card flex flex-col p-6 sm:p-8">
            <Folio>Admissions</Folio>
            <h2 className="ps-h2 mt-4 text-[1.6rem]">Admission enquiry</h2>
            <p className="ps-body mt-3">
              The admission enquiry form reaches the school office directly and is the
              quickest way to ask about joining a class.
            </p>
            <Link to="/admissions" className="ps-btn ps-btn-primary mt-6 self-start">
              Open the enquiry form
              <ArrowRight size={16} strokeWidth={1.5} />
            </Link>
          </article>

          <article className="ps-card flex flex-col p-6 sm:p-8">
            <Folio>Email</Folio>
            <h2 className="ps-h2 mt-4 text-[1.6rem]">Write to the office</h2>
            <p className="ps-body mt-3">
              {school.email
                ? 'Use your own email application to send a message to the published school address.'
                : 'A general email address has not been published yet. Use the admission form or call the school office.'}
            </p>
            {mailto ? (
              <a href={mailto} className="ps-btn ps-btn-ghost mt-6 self-start">
                Start an email
                <Mail size={16} strokeWidth={1.5} />
              </a>
            ) : (
              <Link to="/admissions" className="ps-btn ps-btn-ghost mt-6 self-start">
                Send an enquiry instead
                <ArrowRight size={16} strokeWidth={1.5} />
              </Link>
            )}
          </article>
        </div>
      </section>

      <section className="ps-section">
        <div className="ps-container flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="ps-h2">Before you call</h2>
            <p className="ps-body mt-2">
              Published notices may already answer your question. Read our{' '}
              <Link to="/privacy-policy" className="underline underline-offset-2" style={{ color: 'var(--pine)' }}>
                Privacy Policy
              </Link>{' '}
              and{' '}
              <Link to="/refund-policy" className="underline underline-offset-2" style={{ color: 'var(--pine)' }}>
                Refund &amp; Cancellation Policy
              </Link>
              .
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link to="/notices" className="ps-btn ps-btn-primary">
              Read the notice board
              <ArrowRight size={16} strokeWidth={1.5} />
            </Link>
            <Link to="/admissions" className="ps-btn ps-btn-ghost">
              Apply for admission
            </Link>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
