import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { getApiBaseUrl } from '../config';

const pages = new Set(['/', '/about', '/academics', '/facilities', '/gallery', '/notices', '/admissions', '/contact', '/fee-structure', '/privacy-policy', '/terms', '/refund-policy', '/admin', '/admin/students', '/admin/teachers', '/admin/classes', '/admin/subjects', '/admin/sessions', '/admin/examinations', '/admin/marks', '/admin/results', '/admin/publication', '/admin/promotions', '/admin/users', '/admin/settings', '/admin/audit-logs', '/admin/activity', '/admin/attendance', '/admin/accounts', '/teacher', '/teacher/marks-entry', '/teacher/results', '/teacher/promotions', '/teacher/attendance', '/student', '/student/fees', '/student/attendance', '/student/online-payments', '/student/history', '/accounts', '/publication']);
for (const page of ['/admin/public-website', '/admin/school-profile', '/admin/attendance/mark', '/admin/attendance/reports', '/admin/attendance/history', '/teacher/attendance/mark', '/teacher/attendance/history', '/teacher/attendance/reports', '/student/marksheets']) pages.add(page);
for (const prefix of ['/accounts', '/admin/accounts']) {
  for (const suffix of ['/fee-structures', '/student-fees', '/fee-collection', '/receipts', '/expenses', '/salaries', '/discounts', '/reports']) pages.add(prefix + suffix);
}
const categories = new Set(['save', 'submit', 'search', 'filter', 'reset', 'download', 'print', 'refresh', 'open', 'close']);

function sendEvent(event) {
  if (import.meta.env.VITE_ACTIVITY_TRACKING_ENABLED !== 'true') return;
  const token = localStorage.getItem('token');
  const deviceHint = navigator.userAgentData?.mobile === true ? 'mobile' : navigator.maxTouchPoints > 1 ? 'touch' : undefined;
  fetch(`${getApiBaseUrl()}/activity/events`, {
    method: 'POST', keepalive: true,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ ...event, ...(deviceHint ? { deviceHint } : {}) }),
  }).catch(() => {});
}

export default function ActivityTracker() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (!pages.has(pathname) || import.meta.env.VITE_ACTIVITY_TRACKING_ENABLED !== 'true') return undefined;
    sendEvent({ type: 'page_view', page: pathname });
    const onClick = (event) => {
      if (!event.isTrusted || !(event.target instanceof Element)) return;
      const target = event.target.closest('button, a, [role="button"]');
      if (!target || target.closest('[data-activity-ignore]')) return;
      const label = (target.getAttribute('aria-label') || target.textContent || '').trim().toLowerCase();
      const firstWord = label.match(/^[a-z]+/)?.[0];
      const action = target.tagName === 'A' ? 'navigate' : categories.has(firstWord) ? firstWord : 'other';
      sendEvent({ type: 'click', page: pathname, action });
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [pathname]);
  return null;
}
