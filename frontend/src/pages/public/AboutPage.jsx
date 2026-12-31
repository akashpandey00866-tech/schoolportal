import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, GraduationCap, Award, Compass, BookOpen, Flag } from 'lucide-react';
import PublicLayout from '../../components/public/PublicLayout';
import Campus from '../../components/public/Campus';
import { useLandingData } from '../../hooks/useLandingData';
import { getPublicLegalDetails } from '../../config/legal';

function Record({ fields }) {
  return <dl className="about-record">{fields.filter(([, value]) => value).map(([label,value]) =>
    <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

export default function AboutPage() {
  const { site, items, pending, failedSources, retry } = useLandingData();
  const school = site.school || {};
  const name = school.schoolName || 'School';
  const legal = getPublicLegalDetails(school);
  const loading = pending.includes('/public') || pending.includes('/public-content');
  const failure = failedSources.some(path => path !== '/public/announcements');
  const illustrations = !loading && !failure && !school.homeHidden?.includes('illustrations');
  const ofType = type => items.filter(item => item.type === type);
  const [overview] = ofType('overview');
  const [principal] = ofType('principal_message');
  const highlights = [...ofType('achievement'), ...ofType('faculty')];
  const cover = overview?.imageUrl || school.coverImageUrl || ofType('gallery').find(item => item.imageUrl)?.imageUrl;
  const [failedImage, setFailedImage] = React.useState('');
  const real = cover && failedImage !== cover;
  const facts = [
    ['Principal',school.principalName], ['School code',school.schoolCode],
    ['Affiliation',school.affiliationCode], ['Established',school.establishmentYear],
    ['Active session',site.session?.name], ['Address',school.address],
    ['Phone',school.phone && <a href={'tel:'+school.phone}>{school.phone}</a>],
    ['Email',school.email && <a href={'mailto:'+school.email}>{school.email}</a>],
    ['Recognition',school.recognitionDetails], ['Office hours',[school.workingDays,school.schoolTimings].filter(Boolean).join(' / ')],
  ];
  const chapters = [[BookOpen,'Our history',school.history],[Compass,'Our vision',school.vision],[Flag,'Our mission',school.mission]]
    .filter(([, ,text]) => text);
  return <PublicLayout active="about" school={school}>
    {failure && <div role="alert" className="home-wrap home-alert">Some details are unavailable.<button onClick={retry}>Try again</button></div>}
    <section className="home-wrap home-hero about-lead">
      <div>
        <span className="home-kicker">About the school</span>
        <h1>{name}</h1>
        <p>{school.tagline || 'Meet our school community, explore classes and get in touch with the office.'}</p>
        <div className="landing-actions">
          <Link to="/admissions" className="home-button">Admission enquiry <ArrowRight size={18}/></Link>
          <Link to="/contact">Contact us</Link>
        </div>
      </div>
      {(real || illustrations) && <figure className="home-image">
        {real ? <img src={cover} alt={name} onError={() => setFailedImage(cover)}/> :
          <><img src="/landing/playground-1200.webp" srcSet="/landing/playground-640.webp 640w, /landing/playground-1200.webp 1200w"
            sizes="(max-width:767px) 95vw, 50vw" alt="Illustration of a school playing field"/><small>AI illustration</small></>}
      </figure>}
    </section>
    {loading && <p className="home-wrap py-4" role="status">Loading school profile...</p>}
    <div className="about-band">
      <section className="home-wrap about-columns">
        <div><span className="home-kicker">School profile</span><h2>{overview?.title || 'Our school'}</h2>
          <p>{overview?.body || school.introduction}</p>
          {overview?.body && school.introduction && overview.body !== school.introduction && <p>{school.introduction}</p>}
          <Link to="/academics">Explore academics <ArrowRight size={18}/></Link>
        </div>
        <div><h3>School at a glance</h3><Record fields={facts}/>
          {!loading && !facts.some(([,v]) => v) && <Link to="/contact">Ask the office for details</Link>}
        </div>
      </section>
    </div>
    {!!chapters.length && <section className="home-wrap about-grid">
      {chapters.map(([Icon,title,text]) => <article key={title}><Icon aria-hidden="true"/><h2>{title}</h2><p>{text}</p></article>)}
    </section>}
    {(principal || school.principalMessage) && <section className="home-wrap about-message">
      {principal?.imageUrl && <img src={principal.imageUrl} alt={school.principalName || ''} loading="lazy" onError={e => e.currentTarget.hidden = true}/>}
      <div><span className="home-kicker">From the principal</span><h2>{principal?.title || "Principal's message"}</h2>
        <p>{principal?.body || school.principalMessage}</p><strong>{school.principalName}</strong></div>
    </section>}
    <section className="home-wrap about-classes">
      <div className="home-row"><h2>Classes</h2><Link to="/academics">Academics <ArrowRight size={18}/></Link></div>
      {site.classes?.length ? <ul>{site.classes.map(item => <li key={item.id || item.name}>
        <GraduationCap size={19}/>{item.name}</li>)}</ul> : !loading && <p>No classes published yet.</p>}
    </section>
    <Campus items={ofType('facility')} illustrations={illustrations}/>
    {!!highlights.length && <section className="home-wrap about-grid">{highlights.map(item => <article key={item.id || item.title}>
      {item.imageUrl ? <img src={item.imageUrl} alt="" loading="lazy" onError={e => e.currentTarget.hidden = true}/> : <Award/>}
      <span className="home-kicker">{item.type}</span><h2>{item.title}</h2><p>{item.body}</p>
    </article>)}</section>}
    <section className="home-wrap about-columns">
      <div><h2>About this portal</h2>
        <p>The school office publishes notices and accepts admission enquiries here. Authorised users can sign in to manage academic, attendance and fee records.</p>
        <Link to="/login">Portal login <ArrowRight size={18}/></Link>
      </div>
      <Record fields={[['Legal entity',legal.legalEntityName],['Registered address',legal.registeredAddress],
        ['Registration / affiliation',legal.registrationInfo],['Support hours',legal.supportHours]]}/>
    </section>
    <div className="home-admissions"><div className="home-wrap about-classes"><h2>Considering the school?</h2>
      <div className="landing-actions"><Link className="home-button" to="/admissions">Admission enquiry <ArrowRight size={18}/></Link>
      <Link to="/contact">Contact the office</Link></div>
    </div></div>
  </PublicLayout>;
}
