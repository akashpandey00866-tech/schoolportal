import React from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, FileText, Home, LogIn, Phone } from 'lucide-react';
import './public-mobile-nav.css';

const links = [
  { label: 'Home', to: '/', icon: Home },
  { label: 'Academics', to: '/academics', icon: BookOpen },
  { label: 'Login', to: '/login', icon: LogIn, primary: true },
  { label: 'Admissions', to: '/admissions', icon: FileText },
  { label: 'Contact', to: '/contact', icon: Phone },
];

export default function PublicMobileNav() {
  return <nav className="public-mobile-nav" aria-label="Quick navigation">
    {links.map(({ label, to, icon: Icon, primary }) => <Link key={to} to={to} className={`public-mobile-nav__link${primary ? ' is-primary' : ''}`} aria-current={to === '/' ? 'page' : undefined}>
      <span className="public-mobile-nav__icon"><Icon size={19} strokeWidth={1.8} aria-hidden="true" /></span><span>{label}</span>
    </Link>)}
  </nav>;
}
