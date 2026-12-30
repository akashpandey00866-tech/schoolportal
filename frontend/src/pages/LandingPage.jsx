import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, Building2, Images, Megaphone, Phone, Plus } from 'lucide-react';
import PublicLayout from '../components/public/PublicLayout';
import { useLandingData } from '../hooks/useLandingData';
import './landing.css';

const shortcuts = [
  [BookOpen, 'Academics', '/academics'], [Building2, 'Facilities', '/facilities'],
  [Images, 'Gallery', '/gallery'], [Phone, 'Contact', '/contact'],
];

function Photo({ sources = [], illustration, hero = false }) {
  const [broken, setBroken] = useState([]);
  const source = sources.find(item => item?.imageUrl && !broken.includes(item.imageUrl));
  if (!source && !illustration) return null;
  const base = '/landing/' + illustration;
  const picture = source
    ? <img src={source.imageUrl} alt={!hero && source.type === 'gallery' ? '' : source.title || ''} loading={hero ? 'eager' : 'lazy'}
        onError={() => setBroken(old => [...old, source.imageUrl])} />
    : <><img src={base + '-640.webp'} srcSet={base + '-640.webp 640w, ' + base + '-1200.webp 1200w'}
        sizes="(max-width: 760px) 100vw, 50vw" loading={hero ? 'eager' : 'lazy'}
        alt={hero ? 'Illustration of students building a model wind turbine' : 'Illustration of a science lab'} />
        <small>AI illustration</small></>;
  return source?.type === 'gallery' && hero
    ? <Link className="home-image landing-photo" to="/gallery" aria-label="View school gallery">{picture}</Link>
    : <figure className="home-image">{picture}</figure>;
}

function DateLabel({ value }) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return null;
  return <time dateTime={date.toISOString()}>{date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', timeZone: 'Asia/Kolkata' })}</time>;
}

function Feature({ label, title, body, image, children }) {
  return <section className="home-wrap home-feature">
    <div><span className="home-kicker">{label}</span><h2>{title}</h2>
      {body && <p>{body}</p>}{children}
    </div>{image}
  </section>;
}

export default function LandingPage() {
  const { site, items, announcements, pending, failedSources, retry } = useLandingData();
  const school = site.school || {};
  const name = school.schoolName || 'School';
  const show = key => !school.homeHidden?.includes(key);
  const find = type => items.find(item => item.type === type);
  const gallery = items.filter(item => item.type === 'gallery' && item.imageUrl);
  const overview = find('overview');
  const principal = find('principal_message');
  const admission = find('admission_info');
  const facilities = items.filter(item => item.type === 'facility');
  const news = items.filter(item => ['achievement', 'event', 'faculty'].includes(item.type));
  const latest = announcements[0];
  const metrics = [
    ['Established', school.establishmentYear], ['Active session', site.session?.name],
    ['Classes', site.classes?.length], ['Affiliation', school.affiliationCode],
  ].filter(([, value]) => value);
  const cover = { imageUrl: school.coverImageUrl, title: name };
  const heroPhotos = [cover, ...(show('gallery') ? gallery : []), show('about') && overview];
  const showIllustrations = show('illustrations') && !pending.includes('/public') && !pending.includes('/public-content');
  const intro = overview?.body || school.introduction;
  const message = principal?.body || school.principalMessage;

  useEffect(() => {
    const previous = document.title;
    document.title = name + ' | Admissions, notices and school portal';
    return () => { document.title = previous; };
  }, [name]);

  return <PublicLayout school={school} active="home" minimal>
    {pending.length > 0 && <span className="sr-only" role="status" aria-label="Loading school information">Loading</span>}
    {!!failedSources.length && <div role="alert" className="home-wrap home-alert">
      {failedSources.includes('/public/announcements') ? 'Announcements could not be loaded.' : 'Some school information could not be loaded.'}
      <button onClick={retry}>Try again</button>
    </div>}
    {latest && show('banner') && <div className="home-banner">
      <Link className="home-wrap" to="/notices"><Megaphone aria-hidden="true" />
        <DateLabel value={latest.publishedAt} /><span>Latest: {latest.title}</span>
        <strong>All notices</strong><ArrowRight aria-hidden="true" /></Link>
    </div>}
    <section className="home-wrap home-hero">
      <div>
        <span className="home-kicker">Life at {name}</span>
        <h1>{school.homeTitle || 'Big ideas.'}<br /><em>{school.homeAccent || 'Busy hands.'}</em></h1>
        <p>{school.tagline || 'Explore our classrooms, discover school life and plan your first visit.'}</p>
        <div className="landing-actions">
          <Link className="home-button" to="/admissions">Admission enquiry <ArrowRight size={20} /></Link>
          <Link to="/fee-structure">Fee structure</Link>
        </div>
      </div>
      {!showIllustrations && pending.length > 0 && !heroPhotos.some(photo => photo?.imageUrl)
        ? <div className="home-image" aria-hidden="true" />
        : <Photo sources={heroPhotos} hero illustration={showIllustrations && 'workshop'} />}
    </section>

    {show('notices') && !!announcements.length && <section className="home-board">
      <div className="home-wrap">
        <div className="home-row"><h2>Notice board</h2><Link to="/notices">View all <ArrowRight size={19}/></Link></div>
        {announcements.slice(0, 3).map(item => <details key={item.id || item.title}>
          <summary><DateLabel value={item.publishedAt} />{item.title}<Plus size={19} /></summary>
          <p>{item.summary || <Link to="/notices">View all notices</Link>}</p>
        </details>)}
      </div>
    </section>}
    <nav className="home-wrap landing-shortcuts" aria-label="School links">
      {shortcuts.map(([Icon,label,path]) => <Link key={path} to={path}><Icon aria-hidden="true" />{label}</Link>)}
    </nav>

    {show('about') && <Feature label="About us" title={overview?.title || name} body={intro}
      image={<Photo sources={[overview]} />}>
      {!metrics.length && !intro && !pending.includes('/public') && !failedSources.includes('/public') &&
        <p>The school office has not published profile details yet.</p>}
      {!!metrics.length && <dl>{metrics.map(([label,value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
      <Link to="/about">School profile <ArrowRight size={18}/></Link>
    </Feature>}

    {show('principal') && (message || principal) && <Feature label="From the principal"
      title={principal?.title || school.principalName || "Principal's message"} body={message}
      image={<Photo sources={[principal]} />} />}
    {show('facilities') && <Feature label="Campus life" title="Facilities"
      image={<Photo sources={facilities.filter(item => /science|lab/i.test(item.title)).concat(facilities)}
        illustration={showIllustrations && 'lab'} />}>
      {facilities.slice(0, 4).map(item => <div key={item.id || item.title}><h3>{item.title}</h3><p>{item.body}</p></div>)}
      <Link to="/facilities">Explore facilities <ArrowRight size={18}/></Link>
    </Feature>}
    {show('gallery') && !!gallery.length && <section className="home-wrap home-collection">
      <div className="home-row"><h2>School gallery</h2><Link to="/gallery">View all <ArrowRight size={18}/></Link></div>
      <div>{gallery.slice(0, 3).map(item => <Link key={item.id || item.imageUrl} to="/gallery">
        <Photo sources={[item]} />{item.title}</Link>)}</div>
    </section>}
    {show('news') && !!news.length && <section className="home-wrap home-collection">
      <h2>School community</h2>
      <div>{news.map(item => <article key={item.id || item.title}><Photo sources={[item]} />
        <span className="home-kicker">{item.type}</span><h3>{item.title}</h3><p>{item.body}</p></article>)}</div>
    </section>}
    {show('admissions') && <div className="home-admissions">
      <Feature label="Admissions" title={admission?.title || 'Get in touch'}
        body={admission?.body || school.admissionInformation} image={<Photo sources={[admission]} />}>
        <div className="landing-actions"><Link className="home-button" to="/admissions">Admission enquiry <ArrowRight size={20}/></Link>
          <Link to="/contact">Contact the office</Link></div>
      </Feature>
    </div>}
  </PublicLayout>;
}
