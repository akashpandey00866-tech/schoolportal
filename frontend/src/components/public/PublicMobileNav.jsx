import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Bell, Home, IndianRupee, Phone } from 'lucide-react';
import './public-mobile-nav.css';

const links = [[Home, 'Home', '/'], [Bell, 'Notices', '/notices'], [IndianRupee, 'Fees', '/fee-structure'], [Phone, 'Contact', '/contact']];

export default function PublicMobileNav() {
  const { pathname } = useLocation();
  return <nav className="public-mobile-nav" aria-label="Quick navigation">
    {links.map(([Icon, label, path]) => <Link key={path} to={path} aria-current={path === pathname ? 'page' : undefined}>
      <Icon size={21} aria-hidden="true"/>{label}
    </Link>)}
  </nav>;
}
