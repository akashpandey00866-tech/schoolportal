import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, ChevronDown, Loader2 } from 'lucide-react';
import PublicLayout from '../../components/public/PublicLayout';
import { Folio, PageHero, SectionHeading } from '../../components/public/PublicUI';
import { getApiBaseUrl } from '../../config';

const emptySite = { school: {}, classes: [], session: null };

const STEPS = [
  { number: '01', title: 'Enquiry', desc: 'Submit your details through the form below.' },
  { number: '02', title: 'Review', desc: 'The school office reviews your enquiry.' },
  { number: '03', title: 'Contact', desc: 'The school may contact you using the details you provide.' },
  { number: '04', title: 'Decision', desc: 'Admission is confirmed by the school, not by this form.' },
];

const FAQS = [
  {
    q: 'What happens after I submit an enquiry?',
    a: 'The school office reviews the details you provide and may contact you using the phone number or email address you enter.',
  },
  {
    q: 'Does submitting an enquiry create a student account?',
    a: 'No. An enquiry is stored for the school team to review; it does not create a student account or confirm admission.',
  },
  {
    q: 'Can I choose a class?',
    a: 'If the school has published active classes, you can select one in the form. The field is optional.',
  },
  {
    q: 'Where will updates appear?',
    a: 'Published announcements appear on the Notice Board. The school may also contact you directly using the details you provide.',
  },
];

export default function AdmissionsPage() {
  const [site, setSite] = useState(emptySite);
  const [form, setForm] = useState({
    studentName: '',
    guardianName: '',
    phone: '',
    email: '',
    classId: '',
    message: '',
    consent: false,
  });
  const [submitState, setSubmitState] = useState({ loading: false, message: '', error: false });

  useEffect(() => {
    const fetchData = async () => {
      try {
        const siteRes = await fetch(`${getApiBaseUrl()}/public`);
        const siteData = siteRes.ok ? await siteRes.json() : { data: emptySite };
        setSite(siteData.data || emptySite);
      } catch (error) {
        console.error('Failed to fetch admissions page data:', error);
      }
    };

    fetchData();
  }, []);

  const school = site.school || {};
  const classes = site.classes || [];

  const update = (event) =>
    setForm((current) => ({
      ...current,
      [event.target.name]:
        event.target.type === 'checkbox' ? event.target.checked : event.target.value,
    }));

  async function submitAdmission(event) {
    event.preventDefault();
    setSubmitState({ loading: true, message: '', error: false });
    try {
      const response = await fetch(`${getApiBaseUrl()}/public/admissions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || 'Unable to send your enquiry.');
      setForm({
        studentName: '',
        guardianName: '',
        phone: '',
        email: '',
        classId: '',
        message: '',
        consent: false,
      });
      setSubmitState({ loading: false, message: payload.message, error: false });
    } catch (error) {
      setSubmitState({ loading: false, message: error.message, error: true });
    }
  }

  return (
    <PublicLayout school={school} active="admissions">
      <PageHero
        index="06"
        eyebrow="Admissions"
        title="Admission enquiry"
        lede="Send your details to the school office. Submitting an enquiry does not create a student account."
      >
        <button
          type="button"
          className="ps-btn ps-btn-primary"
          onClick={() => document.getElementById('enquiry')?.scrollIntoView({ behavior: 'smooth' })}
        >
          Start an enquiry
          <ArrowRight size={16} strokeWidth={1.5} />
        </button>
      </PageHero>

      <section className="ps-section" style={{ borderBottom: '1px solid var(--rule)' }}>
        <div className="ps-container">
          <SectionHeading index="Process" title="What happens to an enquiry" />
          <div className="mt-8 grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step) => (
              <div key={step.number} className="border-t pt-4" style={{ borderColor: 'var(--rule)' }}>
                <span className="text-xs tabular-nums" style={{ color: 'var(--brass-ink)' }}>
                  {step.number}
                </span>
                <h3 className="mt-2 text-lg font-medium" style={{ color: 'var(--ink)' }}>
                  {step.title}
                </h3>
                <p className="mt-1.5 text-sm leading-6" style={{ color: 'var(--ink-soft)' }}>
                  {step.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="enquiry" className="ps-section ps-inverse" style={{ background: 'var(--pine)' }}>
        <div className="ps-container grid gap-10 lg:grid-cols-[.9fr_1.1fr] lg:gap-16">
          <div>
            <Folio>Enquiry form</Folio>
            <h2 className="ps-h2 mt-4" style={{ color: 'var(--on-pine)' }}>
              Tell the school about your child
            </h2>
            <p className="mt-4 max-w-md text-[15px] leading-7" style={{ color: 'rgba(255,255,255,.76)' }}>
              Share the essential details. The school office will use them to respond to your enquiry.
            </p>
            <ul className="mt-6 space-y-3 text-[15px]" style={{ color: 'rgba(255,255,255,.76)' }}>
              <li className="flex gap-3">
                <CheckCircle2 size={18} strokeWidth={1.5} className="shrink-0" style={{ color: 'var(--brass)' }} />
                Choose from the published classes when available.
              </li>
              <li className="flex gap-3">
                <CheckCircle2 size={18} strokeWidth={1.5} className="shrink-0" style={{ color: 'var(--brass)' }} />
                The school responds using the contact details you provide.
              </li>
            </ul>
          </div>

          <form onSubmit={submitAdmission} className="ps-card p-6 sm:p-8">
            <div className="grid gap-4 sm:grid-cols-2">
              <label>
                <span className="ps-label">Student name</span>
                <input name="studentName" value={form.studentName} onChange={update} required className="ps-input" />
              </label>
              <label>
                <span className="ps-label">Parent / guardian name</span>
                <input name="guardianName" value={form.guardianName} onChange={update} required className="ps-input" />
              </label>
              <label>
                <span className="ps-label">Phone number</span>
                <input type="tel" name="phone" value={form.phone} onChange={update} required className="ps-input" />
              </label>
              <label>
                <span className="ps-label">Email address (optional)</span>
                <input type="email" name="email" value={form.email} onChange={update} className="ps-input" />
              </label>
              <label className="sm:col-span-2">
                <span className="ps-label">Class of interest</span>
                <select name="classId" value={form.classId} onChange={update} className="ps-input">
                  <option value="">Select a class (optional)</option>
                  {classes.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="sm:col-span-2">
                <span className="ps-label">Message (optional)</span>
                <textarea
                  name="message"
                  value={form.message}
                  onChange={update}
                  rows="3"
                  maxLength={1000}
                  className="ps-input resize-y"
                  placeholder="Anything that will help the school contact you."
                />
              </label>
            </div>

            <div className="mt-4 flex items-start gap-3 text-sm leading-6" style={{ color: 'var(--ink-soft)' }}>
              <input
                id="admission-consent"
                name="consent"
                checked={form.consent}
                onChange={update}
                required
                type="checkbox"
                className="mt-1 h-4 w-4"
                style={{ accentColor: 'var(--pine)' }}
              />
              <span>
                <label htmlFor="admission-consent" className="cursor-pointer">
                  I consent to the school using these details to respond to my admission
                  enquiry.
                </label>{' '}
                <Link
                  to="/privacy-policy"
                  className="font-medium underline underline-offset-2"
                  style={{ color: 'var(--pine)' }}
                >
                  Read the Privacy Policy
                </Link>
                .
              </span>
            </div>

            {submitState.message && (
              <p role="alert" className="mt-4 text-sm" style={{ color: submitState.error ? 'var(--negative)' : 'var(--positive)' }}>
                {submitState.message}
              </p>
            )}

            <button disabled={submitState.loading} className="ps-btn ps-btn-brass mt-6 w-full">
              {submitState.loading ? (
                <>
                  <Loader2 className="animate-spin" size={18} strokeWidth={1.5} />
                  Submitting
                </>
              ) : (
                <>
                  Send admission enquiry
                  <ArrowRight size={18} strokeWidth={1.5} />
                </>
              )}
            </button>
          </form>
        </div>
      </section>

      <section className="ps-section">
        <div className="ps-container grid gap-10 lg:grid-cols-[.85fr_1.15fr] lg:gap-16">
          <SectionHeading index="FAQ" title="Questions about the enquiry" />
          <div>
            {FAQS.map((faq) => (
              <details key={faq.q} className="group border-t py-4" style={{ borderColor: 'var(--rule)' }}>
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[15px] font-medium" style={{ color: 'var(--ink)' }}>
                  {faq.q}
                  <ChevronDown size={18} strokeWidth={1.5} className="shrink-0 transition-transform group-open:rotate-180" />
                </summary>
                <p className="mt-2 text-[15px] leading-7" style={{ color: 'var(--ink-soft)' }}>
                  {faq.a}
                </p>
              </details>
            ))}
            <div className="border-t" style={{ borderColor: 'var(--rule)' }} />
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
