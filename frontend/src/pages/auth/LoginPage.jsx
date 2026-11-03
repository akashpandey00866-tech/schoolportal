import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import ThemeToggle from '../../components/ThemeToggle';
import { GraduationCap, Lock, Mail, ArrowRight, ShieldCheck, UserCheck } from 'lucide-react';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [needsSetup, setNeedsSetup] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setNeedsSetup(false);

    if (!identifier.trim() || !password) {
      setError('Please enter your email or enrollment number and password.');
      return;
    }

    try {
      setLoading(true);
      const res = await login(identifier.trim(), password);
      if (res.success) {
        if (res.initialPortal === 'admin') navigate('/admin');
        else if (res.initialPortal === 'teacher') navigate('/teacher');
        else navigate('/student');
      } else {
        setError(res.message || 'Login failed. Please check credentials.');
      }
    } catch (err) {
      if (err.response?.data?.needsSetup) {
        setNeedsSetup(true);
        setError('Primary Owner account is configured but requires initial password setup.');
      } else {
        setError(err.response?.data?.message || 'Login failed. Please check your credentials.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleQuickLogin = (email, pass) => {
    setIdentifier(email);
    setPassword(pass);
  };

  return (
    <div className="min-h-screen flex flex-col justify-center py-12 sm:px-6 lg:px-8 bg-slate-50 dark:bg-slate-950 transition-colors">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>

      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        <div className="mx-auto w-12 h-12 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-md mb-3">
          <GraduationCap className="w-7 h-7" />
        </div>
        <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          St. Xavier Public School
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Integrated School & Academic Result Publication Portal
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md px-4 sm:px-0">
        <div className="bg-white dark:bg-slate-900 py-8 px-6 sm:px-10 shadow-sm rounded-2xl border border-slate-200 dark:border-slate-800">
          <form className="space-y-4" onSubmit={handleSubmit}>
            {error && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300">
                {error}
                {needsSetup && (
                  <div className="mt-2">
                    <Link
                      to="/setup-owner"
                      className="font-bold underline hover:text-rose-900 dark:hover:text-rose-100"
                    >
                      Click here to complete Super Admin Setup &rarr;
                    </Link>
                  </div>
                )}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Email Address or Enrollment Number
              </label>
              <div className="relative rounded-lg shadow-xs">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <Mail className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="e.g. akashpandey00866@gmail.com or ENR-2025-001"
                  className="block w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Password
              </label>
              <div className="relative rounded-lg shadow-xs">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="block w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full flex justify-center items-center py-2.5 px-4 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 shadow-xs transition disabled:opacity-50 mt-2"
            >
              {loading ? 'Authenticating...' : 'Sign In to Portal'}
              <ArrowRight className="w-4 h-4 ml-1.5" />
            </button>
          </form>

          {/* Quick Demo Credentials Access */}
          <div className="mt-6 pt-6 border-t border-slate-100 dark:border-slate-800">
            <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2.5">
              Quick Role Test Credentials (Click to fill):
            </p>
            <div className="grid grid-cols-1 gap-2 text-xs">
              <button
                type="button"
                onClick={() => handleQuickLogin('akashpandey00866@gmail.com', 'password123')}
                className="flex items-center justify-between p-2 rounded-lg border border-indigo-100 dark:border-indigo-900/60 bg-indigo-50/50 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-400 hover:bg-indigo-100/60 transition text-left"
              >
                <div className="flex items-center space-x-2">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <div>
                    <p className="font-bold">Super Admin / Primary Owner</p>
                    <p className="text-[10px] text-slate-500">akashpandey00866@gmail.com</p>
                  </div>
                </div>
                <span className="text-[10px] font-mono bg-white dark:bg-slate-900 px-1.5 py-0.5 rounded border border-indigo-200 dark:border-indigo-800">Fill</span>
              </button>

              <button
                type="button"
                onClick={() => handleQuickLogin('ramesh.gupta@school.edu', 'password123')}
                className="flex items-center justify-between p-2 rounded-lg border border-emerald-100 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100/60 transition text-left"
              >
                <div className="flex items-center space-x-2">
                  <UserCheck className="w-4 h-4 shrink-0" />
                  <div>
                    <p className="font-bold">Teacher Portal</p>
                    <p className="text-[10px] text-slate-500">ramesh.gupta@school.edu</p>
                  </div>
                </div>
                <span className="text-[10px] font-mono bg-white dark:bg-slate-900 px-1.5 py-0.5 rounded border border-emerald-200 dark:border-emerald-800">Fill</span>
              </button>

              <button
                type="button"
                onClick={() => handleQuickLogin('ENR-2025-001', 'password123')}
                className="flex items-center justify-between p-2 rounded-lg border border-blue-100 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-400 hover:bg-blue-100/60 transition text-left"
              >
                <div className="flex items-center space-x-2">
                  <GraduationCap className="w-4 h-4 shrink-0" />
                  <div>
                    <p className="font-bold">Student Portal (Enrollment ID)</p>
                    <p className="text-[10px] text-slate-500">ENR-2025-001 (Aarav Verma)</p>
                  </div>
                </div>
                <span className="text-[10px] font-mono bg-white dark:bg-slate-900 px-1.5 py-0.5 rounded border border-blue-200 dark:border-blue-800">Fill</span>
              </button>
            </div>
          </div>
        </div>

        <div className="mt-4 text-center">
          <Link
            to="/setup-owner"
            className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline font-medium"
          >
            First time Super Admin setup for akashpandey00866@gmail.com &rarr;
          </Link>
        </div>
      </div>
    </div>
  );
}
