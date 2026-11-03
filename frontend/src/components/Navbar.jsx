import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import ThemeToggle from './ThemeToggle';
import {
  GraduationCap,
  LogOut,
  ChevronDown,
  Shield,
  Layers,
  BookOpen,
  UserCheck,
  Award,
  Menu
} from 'lucide-react';

export default function Navbar({ onToggleSidebar }) {
  const { user, isSuperAdmin, activePortal, switchPortal, logout } = useAuth();
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const portalLabels = {
    admin: { name: 'Admin Portal', icon: Shield, color: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-950 dark:text-indigo-400' },
    teacher: { name: 'Teacher Portal', icon: BookOpen, color: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950 dark:text-emerald-400' },
    student: { name: 'Student Portal', icon: GraduationCap, color: 'text-blue-600 bg-blue-50 dark:bg-blue-950 dark:text-blue-400' },
    result_publication: { name: 'Result Publication Portal', icon: Award, color: 'text-purple-600 bg-purple-50 dark:bg-purple-950 dark:text-purple-400' }
  };

  const currentPortalConfig = portalLabels[activePortal] || portalLabels.admin;
  const PortalIcon = currentPortalConfig.icon;

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between h-16 px-4 sm:px-6 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 transition-colors">
      <div className="flex items-center space-x-3">
        <button
          onClick={onToggleSidebar}
          className="p-2 rounded-lg text-slate-500 hover:text-slate-700 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-200 dark:hover:bg-slate-800 lg:hidden"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="flex items-center space-x-2">
          <div className="w-9 h-9 rounded-lg bg-indigo-600 text-white flex items-center justify-center font-bold shadow-sm">
            <GraduationCap className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-bold text-sm sm:text-base leading-tight text-slate-900 dark:text-white">
              St. Xavier Senior Secondary
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 hidden sm:block">
              School Management & Result Publication Portal
            </p>
          </div>
        </div>
      </div>

      <div className="flex items-center space-x-3">
        {/* Portal Switcher for Super Admin / Owner */}
        {isSuperAdmin && (
          <div className="relative">
            <button
              onClick={() => setDropdownOpen(!dropdownOpen)}
              type="button"
              className="flex items-center space-x-2 px-3 py-1.5 text-xs sm:text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-750 transition"
              title="Super Admin Portal Switcher"
            >
              <PortalIcon className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <span className="hidden md:inline">{currentPortalConfig.name}</span>
              <span className="inline-block md:hidden">Portal</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            </button>

            {dropdownOpen && (
              <div
                className="absolute right-0 mt-2 w-64 bg-white dark:bg-slate-900 rounded-xl shadow-lg border border-slate-200 dark:border-slate-800 py-2 z-50 animate-in fade-in slide-in-from-top-2 duration-150"
                onClick={() => setDropdownOpen(false)}
              >
                <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800">
                  <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                    Super Admin Portal Switcher
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Switch views seamlessly without re-logging in
                  </p>
                </div>

                {Object.entries(portalLabels).map(([key, item]) => {
                  const ItemIcon = item.icon;
                  const isActive = activePortal === key;
                  return (
                    <button
                      key={key}
                      onClick={() => switchPortal(key)}
                      className={`w-full flex items-center px-3 py-2.5 text-xs text-left transition ${
                        isActive
                          ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-400 font-medium'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <ItemIcon className="w-4 h-4 mr-2.5 shrink-0" />
                      <div className="flex-1">
                        <p>{item.name}</p>
                        {key === 'teacher' && <span className="text-[10px] text-slate-400">Preview teacher marks & submission</span>}
                        {key === 'student' && <span className="text-[10px] text-slate-400">Preview student marksheet download</span>}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Current Active Badge for Non-Super-Admins */}
        {!isSuperAdmin && (
          <div className="hidden sm:flex items-center space-x-1.5 px-2.5 py-1 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
            <PortalIcon className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            <span>{currentPortalConfig.name}</span>
          </div>
        )}

        <ThemeToggle />

        {/* User Pill & Logout */}
        <div className="flex items-center pl-2 border-l border-slate-200 dark:border-slate-800 space-x-3">
          <div className="text-right hidden sm:block">
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 leading-tight">
              {user?.name || user?.email}
            </p>
            <div className="flex items-center justify-end space-x-1">
              {user?.isOwner && (
                <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 uppercase tracking-wider">
                  PRIMARY OWNER
                </span>
              )}
              {!user?.isOwner && (
                <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  {user?.role}
                </span>
              )}
            </div>
          </div>

          <button
            onClick={logout}
            className="p-2 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:text-slate-400 dark:hover:text-rose-400 dark:hover:bg-rose-950/40 transition"
            title="Sign Out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
}
