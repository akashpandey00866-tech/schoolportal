import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { GraduationCap, LogIn, Menu, X, Home, ChevronDown, BookOpen, Images, Building2, IndianRupee, Bell, FileText, Phone } from 'lucide-react';
import { PUBLIC_POLICY_LINKS } from '../../config/legal';
import PublicMobileNav from './PublicMobileNav';
import Appearance, { readAppearance, appearanceVars } from './Appearance';
import '../../pages/landing.css';
import './school.css';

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

const sections = [
  { title: 'Our school', links: [
    ['about', 'About School', 'Story, leadership and school profile', GraduationCap],
    ['academics', 'Academics', 'Classes and academic session', BookOpen],
    ['facilities', 'Facilities', 'Learning spaces and activities', Building2],
    ['gallery', 'Gallery', 'Photos from school life', Images],
  ] },
  { title: 'Admissions', links: [
    ['admissions', 'Admissions', 'Send an enquiry to the office', FileText],
    ['fee-structure', 'Fee structure', 'Review published fees', IndianRupee],
  ] },
];
const shortcuts = [
  ['notices', 'Notices', 'Latest school announcements', Bell],
  ['contact', 'Contact', 'Office hours and directions', Phone],
];

function SchoolNavigation({ active }) {
  const [open, setOpen] = useState(null);
  const root = useRef(null);
  const triggers = useRef([]);
  const location = useLocation();
  useEffect(() => { setOpen(null); }, [location.pathname]);
  useEffect(() => {
    if (open === null) return;
    function outside(event) {
      if (!root.current?.contains(event.target)) setOpen(null);
    }
    function close(event) {
      if (event.key === 'Escape') {
        triggers.current[open]?.focus();
        setOpen(null);
      }
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', close);
    };
  }, [open]);
  function entry([path,label,note,Icon]) {
    return <Link key={path} to={'/'+path} aria-current={location.pathname === '/'+path ? 'page' : undefined}
      aria-label={label} onClick={() => setOpen(null)}>
      <Icon size={19} aria-hidden="true"/>
      <span>{label}<small>{note}</small></span>
    </Link>;
  }
  return <nav aria-label="Main navigation" className="school-nav" ref={root}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(null); }}>
    <Link to="/" aria-current={active === 'home' ? 'page' : undefined}>Home</Link>
    {sections.map(({title,links},index) => <div key={title}>
      <button ref={node => { triggers.current[index] = node; }} aria-expanded={open === index}
        aria-controls={'nav-'+index} onClick={() => setOpen(old => old === index ? null : index)}
        className={links.some(([path]) => location.pathname === '/'+path) ? 'is-active' : ''}>
        {title} <ChevronDown size={16} aria-hidden="true"/>
      </button>
      <div className="school-dropdown" id={'nav-'+index} hidden={open !== index}>{links.map(entry)}</div>
    </div>)}
    {shortcuts.map(([path,label]) => <Link key={path} to={'/'+path} aria-current={active === path ? 'page' : undefined}>{label}</Link>)}
  </nav>;
}

function MobileLinks({ close }) {
  const { pathname } = useLocation();
  return <nav className="home-wrap home-menu" aria-label="Mobile navigation" id="school-mobile-links">
    <Link to="/" onClick={close}><Home size={18}/> Home</Link>
    {[...sections, { title:'School office', links: shortcuts }].map(({title,links}) =>
      <section key={title}>
        <h2>{title === 'Admissions' ? 'Admissions & fees' : title}</h2>
        {links.map(([path,label,note,Icon]) =>
          <Link key={path} to={'/'+path} onClick={close} aria-label={label} aria-current={pathname === '/'+path ? 'page' : undefined}>
            <Icon size={18} aria-hidden="true"/><span>{label}<small>{note}</small></span>
          </Link>)}
      </section>)}
  </nav>;
}

export default function PublicLayout({ school = {}, active = 'home', children, minimal = false }) {
  const [choice, change] = useState(() => readAppearance(null));
  const appearance = choice || { color: school.homePalette || 'emerald', layout: school.homeLayout || 'split' };
  const layout = active === 'about' ? school.aboutLayout || 'editorial'
    : active === 'gallery' ? school.galleryLayout || 'panorama' : appearance.layout;
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  useEffect(() => {
    setMenuOpen(false);
    if (!location.hash) window.scrollTo({ top: 0, behavior: 'instant' });
  }, [location.pathname]);
  const name = school.schoolName || 'School';
  const logoUrl = school.logoUrl;
  const phoneHref = school.phone ? `tel:${String(school.phone).split(' ').join('')}` : null;

  const policyLinks = PUBLIC_POLICY_LINKS.filter((item) =>
    ['privacy', 'terms', 'refund', 'fees'].includes(item.key)
  );

  const menuButton = useRef(null);
  useEffect(() => {
    if (!menuOpen) return;
    const close = event => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        menuButton.current?.focus();
      }
    };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [menuOpen]);


  return <div className="school-home public-site--mobile-dock" data-layout={layout} data-depth={school.siteDepth !== false} data-screen={active} style={appearanceVars(appearance)}>
      <a className="home-skip" href="#school-main">Skip to main content</a>
      <header>
        <div className="home-wrap home-top">
          <Link to="/" className="home-brand" aria-label={name + ' home'}>
            {logoUrl && <img src={logoUrl} alt="" onError={event => event.currentTarget.hidden = true} />}
            <GraduationCap aria-hidden="true" size={38} />
            <span>{name}</span>
          </Link>
          <SchoolNavigation active={active} />
          <Appearance onOpen={() => setMenuOpen(false)} value={appearance} change={next => { change(next); setMenuOpen(false); }} />
          <Link className="home-button" to="/login">Login <LogIn size={17}/></Link>
          <button className="home-menu-toggle" ref={menuButton} type="button" aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-controls={menuOpen ? "school-mobile-links" : undefined} aria-expanded={menuOpen} onClick={() => setMenuOpen(value => !value)}>
            {menuOpen ? <X/> : <Menu/>}
          </button>
        </div>
        {menuOpen && <MobileLinks close={() => setMenuOpen(false)} />}
      </header>
      <main id="school-main" className={minimal ? '' : 'public-site school-inner'}>

        {children}
      </main>
      <footer><div className="home-wrap">
        <div><h2>{name}</h2><p>{school.address}</p>
          {phoneHref && <a href={phoneHref}>{school.phone}</a>}
          {school.email && <a href={'mailto:' + school.email}>{school.email}</a>}
          <p>{[school.workingDays, school.schoolTimings].filter(Boolean).join(' / ')}</p>
          {/^https?:\/\//i.test(school.locationUrl) && <a href={school.locationUrl} target="_blank" rel="noreferrer">Get directions</a>}
        </div>
        <nav aria-label="Footer navigation">{NAV_LINKS.map(item => <Link key={item.key} to={item.to}>{item.label}</Link>)}</nav>
        <nav aria-label="School policies">{policyLinks.map(item => <Link key={item.key} to={item.to}>{item.label}</Link>)}</nav>
        <small>&copy; {new Date().getFullYear()} {name}. All rights reserved.</small>
      </div></footer>
      <PublicMobileNav />
    </div>;
}
