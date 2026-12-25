import React from 'react';
import '@fontsource/inter/400.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import { ArrowUpRight } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export function AttendanceHeader({ eyebrow, title, description, actions }) {
  const { user } = useAuth();
  const name = user?.fullName || user?.name || 'Attendance';
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase();
  return <header className="att-header"><div className="att-mobile-identity"><span className="att-mobile-avatar" aria-hidden="true">{initials}</span><span><strong>{name}</strong><small>{eyebrow.split('/')[0].trim()}</small></span></div><div><div className="att-eyebrow"><span />{eyebrow}</div><h1>{title}</h1><p>{description}</p></div><div className="att-header-actions">{actions}</div></header>;
}

export function AttendanceMetric({ label, value, detail, icon: Icon, tone = 'blue' }) {
  return <article className={`att-metric att-tone-${tone}`}><div className="att-metric-top"><span>{label}</span><span className="att-metric-icon">{Icon && <Icon size={19} strokeWidth={1.8} />}</span></div><strong>{value}</strong><div className="att-metric-detail"><ArrowUpRight size={13} /> {detail}</div></article>;
}

export function AttendanceSectionHeading({ eyebrow, title, description, action }) {
  return <div className="att-section-heading"><div>{eyebrow && <span className="att-section-eyebrow">{eyebrow}</span>}<h2>{title}</h2>{description && <p>{description}</p>}</div>{action}</div>;
}
