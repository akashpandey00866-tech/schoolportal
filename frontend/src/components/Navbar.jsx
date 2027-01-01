import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

import { getPortalFromPath, getAllowedPortals } from './erp/portalRoutes';
import ThemeToggle from './ThemeToggle';
import {
  MonitorSmartphone,
  GraduationCap,
  LogOut,
  ChevronDown,
  Shield,
  BookOpen,
  Award,
  Wallet,
  Menu
} from 'lucide-react';

const PORTALS = {
  admin: { name: 'Admin Portal', route: '/admin', icon: Shield },
  accounts: { name: 'Accounts Portal', route: '/accounts', icon: Wallet },
  teacher: { name: 'Teacher Portal', route: '/teacher', icon: BookOpen },
  student: { name: 'Student Portal', route: '/student', icon: GraduationCap },
  result_publication: { name: 'Result Publication', route: '/publication', icon: Award }
};

export default function Navbar({ settings, onToggleSidebar, hideNavigation = false }) {
  const [devices,setDevices] = useState(false);
  const { user, activePortal, switchPortal, logout } = useAuth();

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const wrapRef = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();
  const allowedPortals = getAllowedPortals(user);
  const portalEntries = Object.entries(PORTALS).filter(([key]) => allowedPortals.includes(key));
  const pathPortal = getPortalFromPath(location.pathname);
  const currentPortalKey = allowedPortals.includes(pathPortal)
    ? pathPortal
    : allowedPortals.includes(activePortal)
      ? activePortal
      : allowedPortals[0] || 'admin';
  const canSwitchPortals = portalEntries.length > 1;

  const currentPortalConfig = PORTALS[currentPortalKey] || PORTALS.admin;
  const PortalIcon = currentPortalConfig.icon;

  const schoolName = settings?.schoolName || 'School ERP';
  const displayName = user?.fullName || user?.name || user?.email || 'Signed in';
  const roleLabel = user?.isOwner ? 'Primary owner' : String(user?.role || 'member').replace(/_/g, ' ');
  const initials = displayName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();

  useEffect(() => {
    if (!dropdownOpen) return undefined;
    const onPointerDown = (event) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target)) {
        setDropdownOpen(false);
      }
    };
    const onKey = (event) => {
      if (event.key === 'Escape') setDropdownOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [dropdownOpen]);

  const handlePortalSwitch = (key) => {
    if (!switchPortal(key)) return;
    if (PORTALS[key]?.route) {
      navigate(PORTALS[key].route);
    }
  };

  return (
    <header className="erp-topbar sticky top-0 z-30 flex h-16 items-center justify-between gap-3 px-3 sm:px-5">
      <div className="flex min-w-0 items-center gap-2.5">
        {!hideNavigation && <button
          type="button"
          onClick={onToggleSidebar}
          className="erp-icon-btn lg:hidden"
          aria-label="Open navigation"
        >
          <Menu className="h-5 w-5" />
        </button>}

        <div
          className="grid h-9 w-9 shrink-0 place-items-center rounded-lg"
          style={{ background: 'var(--e-pine)', color: 'var(--e-on-pine)' }}
          aria-hidden="true"
        >
          <GraduationCap className="h-5 w-5" strokeWidth={1.5} />
        </div>

        <div className="min-w-0">
          <p className="erp-side-title truncate leading-tight">{schoolName}</p>
          <p
            className="hidden truncate text-[11px] leading-tight sm:block"
            style={{ color: 'var(--e-ink-muted)' }}
          >
            Academic management workspace
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {canSwitchPortals ? (
          <div className="relative" ref={wrapRef}>
            <button
              onClick={() => setDropdownOpen((open) => !open)}
              type="button"
              className="erp-portal-chip h-8"
              aria-haspopup="menu"
              aria-expanded={dropdownOpen}
              title="Switch portal"
            >
              <PortalIcon className="h-3.5 w-3.5" style={{ color: 'var(--e-brass-ink)' }} />
              <span className="hidden md:inline">{currentPortalConfig.name}</span>
              <span className="md:hidden">Portal</span>
              <ChevronDown className="h-3 w-3" style={{ color: 'var(--e-ink-muted)' }} />
            </button>

            {dropdownOpen && (
              <div className="erp-menu absolute right-0 z-50 mt-2 w-72 p-1.5" role="menu">
                <div
                  className="px-3 py-2.5"
                  style={{ borderBottom: '1px solid var(--e-rule)' }}
                >
                  <p className="erp-eyebrow">Switch workspace</p>
                  <p className="mt-1.5 text-[11px]" style={{ color: 'var(--e-ink-muted)' }}>
                    Move between portals without signing in again.
                  </p>
                </div>

                <div className="pt-1">
                  {portalEntries.map(([key, item]) => {
                    const ItemIcon = item.icon;
                    return (
                      <button
                        key={key}
                        type="button"
                        role="menuitem"
                        onClick={() => handlePortalSwitch(key)}
                        aria-current={currentPortalKey === key ? 'true' : undefined}
                        className="erp-menu-item"
                      >
                        <ItemIcon className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.6} />
                        <span className="flex-1">
                          <span className="block">{item.name}</span>
                          {key === 'accounts' && (
                            <span className="block text-[10px]" style={{ color: 'var(--e-ink-muted)' }}>
                              Fees, receipts, expenses and reports
                            </span>
                          )}
                          {key === 'teacher' && (
                            <span className="block text-[10px]" style={{ color: 'var(--e-ink-muted)' }}>
                              Marks entry and submissions
                            </span>
                          )}
                          {key === 'student' && (
                            <span className="block text-[10px]" style={{ color: 'var(--e-ink-muted)' }}>
                              Marksheet, fees and attendance
                            </span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="erp-portal-chip h-8">
            <PortalIcon className="h-3.5 w-3.5" style={{ color: 'var(--e-brass-ink)' }} />
            <span className="hidden sm:inline">{currentPortalConfig.name}</span>
          </div>
        )}

        <ThemeToggle />
        <button className="erp-icon-btn" type="button" aria-label="Signed-in devices" title="Signed-in devices" onClick={()=>setDevices(true)}>
          <MonitorSmartphone className="h-4 w-4"/>
        </button>
        {devices && <React.Suspense fallback={null}><Devices close={()=>setDevices(false)}/></React.Suspense>}

        <div
          className="mx-1 hidden h-7 w-px sm:block"
          style={{ background: 'var(--e-rule)' }}
          aria-hidden="true"
        />

        <div className="hidden items-center gap-2.5 sm:flex">
          <div className="text-right leading-tight">
            <p className="max-w-[160px] truncate text-xs font-medium" style={{ color: 'var(--e-ink)' }}>
              {displayName}
            </p>
            <p className="text-[10px] capitalize" style={{ color: 'var(--e-ink-muted)' }}>
              {roleLabel}
            </p>
          </div>
          <div
            className="grid h-8 w-8 place-items-center rounded-full text-[11px] font-semibold"
            style={{ background: 'var(--e-surface-2)', color: 'var(--e-pine)' }}
            aria-hidden="true"
          >
            {initials || 'ER'}
          </div>
        </div>

        <button
          onClick={logout}
          type="button"
          className="erp-icon-btn ml-0.5"
          title="Sign out"
          aria-label="Sign out"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
}

const Devices = React.lazy(()=>import('./Devices'));
