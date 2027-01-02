import { PORTAL_HOME_PATHS } from '../../components/erp/portalRoutes';
import React, { useState, useRef, useEffect } from 'react';
import {studentHome} from '../../services/inbox.mjs';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { appearanceVars, readAppearance } from '../../components/public/Appearance';
import AuthShell from '../../components/erp/AuthShell';
import OtpInput from '../../components/OtpInput';
import { validateEmail } from '../../utils/emailValidation';
import {
  Lock,
  Mail,
  ArrowRight,
  Eye,
  EyeOff,
  KeyRound,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Shield,
  MailCheck,
  RotateCcw,
  Send,
} from 'lucide-react';

function shouldClearOtpOnError(errOrRes) {
  const status = errOrRes?.response?.status;
  const code = errOrRes?.response?.data?.errorCode || errOrRes?.errorCode;
  if (!status || status >= 500) return false;
  if (
    code === 'OTP_INVALID' ||
    code === 'OTP_INVALID_OR_EXPIRED' ||
    code === 'OTP_MAX_ATTEMPTS' ||
    code === 'INVALID_OTP_FORMAT'
  ) {
    return true;
  }
  return status === 400;
}

export default function LoginPage() {
  const {
    login,
    loginWithGoogle,
    sendOtp,
    verifyOtp,
    resetPassword,
    sendResetLink,
    isFirebaseConfigured,
  } = useAuth();
  const navigate = useNavigate();

  // Login form state
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [needsSetup, setNeedsSetup] = useState(false);
  const [forgotMode, setForgotMode] = useState(false);
  const [setupNotice, setSetupNotice] = useState(null);

  // Password reset method: 'choose' | 'link' | 'otp'
  const [resetMethod, setResetMethod] = useState('choose');

  // Email Link flow state
  const [linkEmail, setLinkEmail] = useState('');
  const [linkMessage, setLinkMessage] = useState('');
  const [linkLoading, setLinkLoading] = useState(false);
  const [linkSent, setLinkSent] = useState(false);

  // OTP flow state
  const [otpStep, setOtpStep] = useState('email'); // 'email' | 'otp' | 'password'
  const [resetEmail, setResetEmail] = useState('');
  const [resetMessage, setResetMessage] = useState('');
  const [resetLoading, setResetLoading] = useState(false);
  const [otpDigits, setOtpDigits] = useState(['', '', '', '', '', '']);
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const verifyingRef = useRef(false);

  useEffect(() => {
    if (resendCooldown <= 0) return undefined;
    const timer = setTimeout(() => setResendCooldown((prev) => Math.max(0, prev - 1)), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  const toggleForgotMode = (show) => {
    setForgotMode(show);
    setResetMethod('choose');
    setOtpStep('email');
    setLinkEmail('');
    setLinkMessage('');
    setLinkSent(false);
    setResetEmail('');
    setOtpDigits(['', '', '', '', '', '']);
    setResetToken('');
    setNewPassword('');
    setConfirmPassword('');
    setResetMessage('');
    setError('');
    setSetupNotice(null);
    setResendCooldown(0);
  };

  // Email-based reset is optional infrastructure. If the database is down we
  // say so; if email is not configured we show a clear non-delivery status
  // message and never render a direct reset link in the UI.
  const captureResetConfigIssue = (err) => {
    const data = err?.response?.data;
    if (!data?.databaseUnavailable && data?.errorCode !== 'MONGODB_UNAVAILABLE') {
      return false;
    }
    setSetupNotice({
      message: data.message,
      errorCode: data.errorCode,
    });
    setError('');
    return true;
  };

  // Handle login submit
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (loading) return;
    setError('');
    setNeedsSetup(false);

    // Read the submitted form as well as React state. Some browsers/password
    // managers autofill without dispatching the change events React listens
    // for, which previously looked like an "empty form" submission.
    const formData = e.currentTarget ? new FormData(e.currentTarget) : null;
    const identifierValue = String(formData?.get('identifier') ?? identifier ?? '').trim();
    const passwordValue = String(formData?.get('password') ?? password ?? '');
    if (identifierValue !== identifier) setIdentifier(identifierValue);
    if (passwordValue !== password) setPassword(passwordValue);

    if (!identifierValue || !passwordValue) {
      setError('Please enter your email or enrollment number and password.');
      return;
    }

    try {
      setLoading(true);
      const res = await login(identifierValue, passwordValue);
      if (res.success) {
        if (res.initialPortal === 'admin') navigate('/admin');
        else if (res.initialPortal === 'accounts') navigate('/accounts');
        else if (res.initialPortal === 'teacher') navigate('/teacher');
        else navigate(studentHome(window.location.search),{replace:true});
      } else {
        setNeedsSetup(Boolean(res.needsSetup));
        setError(res.message || 'Login failed. Please check credentials.');
      }
    } catch (err) {
      if (err.response?.data?.needsSetup) {
        setNeedsSetup(true);
        setError('Primary Owner account is configured but requires initial password setup.');
      } else if (
        err.code === 'auth/invalid-credential' ||
        err.code === 'auth/wrong-password' ||
        err.code === 'auth/user-not-found'
      ) {
        setError('Invalid email/enrollment number or password.');
      } else {
        setError(err.response?.data?.message || err.message || 'Login failed. Please check your credentials.');
      }
    } finally {
      setLoading(false);
    }
  };

  // Send Reset Link
  const handleSendResetLink = async (e) => {
    e.preventDefault();
    if (linkLoading) return;
    setError('');
    setLinkMessage('');
    setSetupNotice(null);
    const cleanEmail = linkEmail.trim();
    const emailValidation = validateEmail(cleanEmail);
    if (!emailValidation.valid) {
      setError(emailValidation.error || 'Please enter a valid registered email address.');
      return;
    }
    try {
      setLinkLoading(true);
      const res = (await sendResetLink(emailValidation.normalized)) || {};
      if (res.success && res.emailDelivered === false) {
        setLinkSent(false);
        setLinkMessage('');
        setSetupNotice({
          message:
            res.message ||
            'Email delivery is not configured, so no password reset email was sent.',
          errorCode: res.errorCode,
        });
      } else if (res.success) {
        setLinkMessage(
          res.message || 'If an account with that email exists, a password reset link has been sent.'
        );
        setLinkSent(true);
      } else if (res.databaseUnavailable || res.errorCode === 'MONGODB_UNAVAILABLE') {
        setSetupNotice({
          message: res.message,
          errorCode: res.errorCode,
        });
      } else {
        setError(res.message || 'Unable to send reset link.');
      }
    } catch (err) {
      if (!captureResetConfigIssue(err)) {
        setError(err.response?.data?.message || err.message || 'Unable to send reset link.');
      }
    } finally {
      setLinkLoading(false);
    }
  };

  // Start OTP password reset
  const handleSendOtp = async (e) => {
    e.preventDefault();
    if (resetLoading) return;
    setError('');
    setResetMessage('');
    setSetupNotice(null);
    const cleanEmail = resetEmail.trim();
    const emailValidation = validateEmail(cleanEmail);
    if (!emailValidation.valid) {
      setError(emailValidation.error || 'Please enter a valid registered email address.');
      return;
    }
    try {
      setResetLoading(true);
      const res = (await sendOtp(emailValidation.normalized)) || {};
      if (res.success && res.emailDelivered === false) {
        setOtpStep('email');
        setResetMessage('');
        setSetupNotice({
          message:
            res.message ||
            'Email delivery is not configured, so no password reset email was sent.',
          errorCode: res.errorCode,
        });
      } else if (res.success) {
        setResetMessage(res.message || 'If an account with that email exists, a 6-digit OTP has been sent.');
        setOtpStep('otp');
        setOtpDigits(['', '', '', '', '', '']);
        setResendCooldown(60);
      } else if (res.databaseUnavailable || res.errorCode === 'MONGODB_UNAVAILABLE') {
        setSetupNotice({
          message: res.message,
          errorCode: res.errorCode,
        });
      } else {
        setError(res.message || 'Unable to send OTP.');
      }
    } catch (err) {
      if (!captureResetConfigIssue(err)) {
        setError(err.response?.data?.message || err.message || 'Unable to send OTP.');
      }
    } finally {
      setResetLoading(false);
    }
  };

  // Verify OTP (single safe handler for both auto-submit & button submit)
  const submitVerifyOtp = async (explicitCode) => {
    if (verifyingRef.current || resetLoading) return;
    const otp = String(explicitCode ?? otpDigits.join('')).replace(/\D/g, '');
    if (otp.length !== 6) {
      setError('Please enter the complete 6-digit OTP.');
      return;
    }

    verifyingRef.current = true;
    setResetLoading(true);
    setError('');

    try {
      const res = await verifyOtp(resetEmail.trim(), otp);
      if (res.success) {
        setResetToken(res.data?.resetToken || '');
        setOtpStep('password');
        setNewPassword('');
        setConfirmPassword('');
        setResetMessage('');
        setError('');
      } else {
        setError(res.message || 'Invalid OTP. Please try again.');
        if (shouldClearOtpOnError(res)) {
          setOtpDigits(['', '', '', '', '', '']);
        }
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'OTP verification failed.');
      if (shouldClearOtpOnError(err)) {
        setOtpDigits(['', '', '', '', '', '']);
      }
    } finally {
      verifyingRef.current = false;
      setResetLoading(false);
    }
  };

  // Resend OTP
  const handleResendOtp = async () => {
    if (resendCooldown > 0 || resetLoading) return;
    setError('');
    setResetMessage('');
    setSetupNotice(null);
    try {
      setResetLoading(true);
      const res = (await sendOtp(resetEmail.trim())) || {};
      if (res.success && res.emailDelivered === false) {
        setSetupNotice({
          message:
            res.message ||
            'Email delivery is not configured, so no password reset email was sent.',
          errorCode: res.errorCode,
        });
      } else if (res.success) {
        setResetMessage('A new 6-digit OTP has been sent.');
        setOtpDigits(['', '', '', '', '', '']);
        setResendCooldown(60);
      } else {
        setError(res.message || 'Unable to resend OTP.');
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Unable to resend OTP.');
    } finally {
      setResetLoading(false);
    }
  };

  // Complete password reset with OTP verification token
  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (resetLoading) return;
    setError('');
    if (!newPassword || !confirmPassword) {
      setError('Please fill in both password fields.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (!resetToken) {
      setError('Session expired. Please start over.');
      setOtpStep('email');
      return;
    }
    try {
      setResetLoading(true);
      const res = await resetPassword(resetEmail.trim(), newPassword, confirmPassword, resetToken);
      if (res.success) {
        setResetMessage('Password has been reset successfully. Returning to login...');
        setTimeout(() => toggleForgotMode(false), 2000);
      } else {
        setError(res.message || 'Password reset failed.');
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Password reset failed.');
    } finally {
      setResetLoading(false);
    }
  };

  return (
    <div className="public-login" style={appearanceVars(readAppearance())}>
      <Link to="/" className="login-back">← School home</Link>
      <AuthShell>
      {!forgotMode ? (
            <form className="space-y-4" onSubmit={handleSubmit}>
              {error && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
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
                <label htmlFor="school-identifier" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Email Address or Enrollment Number
                </label>
                <div className="relative rounded-lg shadow-xs">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                    <Mail className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    id="school-identifier" name="identifier"
                    required
                    autoComplete="username"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="Email or enrollment number"
                    className="block w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="school-password" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => toggleForgotMode(true)}
                    className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative rounded-lg shadow-xs">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                    <Lock className="w-4 h-4" />
                  </div>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    id="school-password" name="password"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="block w-full pl-9 pr-9 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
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

              {isFirebaseConfigured && (
                <>
              <div className="relative my-3">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200 dark:border-slate-700" />
                </div>
                <div className="relative flex justify-center text-[11px]">
                  <span className="px-2 bg-white dark:bg-slate-900 text-slate-400">or</span>
                </div>
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={async () => {
                  setError('');
                  setNeedsSetup(false);
                  setLoading(true);
                  try {
                    const res = await loginWithGoogle();
                    if (res.success) {
                      navigate(res.initialPortal==='student'?studentHome(window.location.search):PORTAL_HOME_PATHS[res.initialPortal] || '/admin', { replace: true });
                    } else {
                      setError(res.message || 'Google sign-in failed.');
                    }
                  } catch (err) {
                    setError(
                      err.response?.data?.message ||
                        err.message ||
                        'Google sign-in was cancelled or failed.'
                    );
                  } finally {
                    setLoading(false);
                  }
                }}
                className="w-full flex justify-center items-center gap-2 py-2.5 px-4 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 transition disabled:opacity-50"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                </svg>
                Continue with Google
              </button>
                </>
              )}
            </form>
          ) : (
            <div className="space-y-4">
              {/* STEP 0: METHOD SELECTION */}
              {resetMethod === 'choose' && (
                <div className="space-y-4">
                  <div className="flex items-center space-x-2 text-slate-800 dark:text-slate-200 justify-center mb-2">
                    <KeyRound className="w-4 h-4 text-indigo-600" />
                    <h3 className="text-sm font-bold">Choose Reset Method</h3>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 text-center">
                    Choose how you&apos;d like to reset your password
                  </p>

                  {error && (
                    <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{error}</span>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setResetMethod('link');
                      setError('');
                      setSetupNotice(null);
                      setLinkMessage('');
                    }}
                    disabled={linkLoading || resetLoading}
                    className="w-full flex items-center gap-3 p-4 rounded-xl border-2 border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/30 hover:bg-indigo-100 dark:hover:bg-indigo-950/50 transition-all"
                  >
                    <div className="flex-shrink-0 w-10 h-10 rounded-xl bg-indigo-600 flex items-center justify-center">
                      <Send className="w-5 h-5 text-white" />
                    </div>
                    <div className="flex-1 text-left">
                      <p className="text-sm font-semibold text-indigo-700 dark:text-indigo-300">
                        Email Reset Link
                      </p>
                      <p className="text-xs text-indigo-500/80 dark:text-indigo-400/80 mt-0.5">
                        Receive a secure link via email to reset your password
                      </p>
                    </div>
                    <Shield className="w-5 h-5 text-indigo-600 shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setResetMethod('otp');
                      setOtpStep('email');
                      setError('');
                      setSetupNotice(null);
                      setResetMessage('');
                    }}
                    disabled={linkLoading || resetLoading}
                    className="w-full flex items-center gap-3 p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 transition-all"
                  >
                    <div className="flex-shrink-0 w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                      <Shield className="w-5 h-5 text-slate-600 dark:text-slate-400" />
                    </div>
                    <div className="flex-1 text-left">
                      <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">OTP Verification</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Receive a 6-digit code via email
                      </p>
                    </div>
                    <RotateCcw className="w-5 h-5 text-slate-400 shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleForgotMode(false)}
                    className="w-full py-2 px-4 rounded-xl text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                  >
                    Back to Sign In
                  </button>
                </div>
              )}

              {/* EMAIL LINK METHOD FLOW */}
              {resetMethod === 'link' && (
                <div className="space-y-4">
                  <div className="flex items-center space-x-2 text-slate-800 dark:text-slate-200 justify-center mb-2">
                    <Send className="w-4 h-4 text-indigo-600" />
                    <h3 className="text-sm font-bold">Reset via Email Link</h3>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 text-center">
                    Enter your registered email to receive a secure reset link
                  </p>

                  {error && (
                    <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{error}</span>
                    </div>
                  )}

                  {setupNotice && (
                    <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-200">
                      <div className="flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <p>{setupNotice.message}</p>
                      </div>
                    </div>
                  )}

                  {linkMessage && (
                    <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{linkMessage}</span>
                    </div>
                  )}

                  {linkSent ? (
                    <div className="text-center py-4">
                      <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto mb-3" />
                      <p className="text-sm text-slate-600 dark:text-slate-400">
                        If an account exists, a reset link has been sent to <strong>{linkEmail}</strong>
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
                        Check your inbox (and spam folder) and click the link to reset your password.
                      </p>
                      <div className="mt-4 flex items-center justify-center gap-4">
                        <button
                          type="button"
                          onClick={() => {
                            setLinkSent(false);
                            setLinkMessage('');
                            setError('');
                          }}
                          className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline font-medium"
                        >
                          Send Another Link
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleForgotMode(false)}
                          className="text-xs text-slate-500 hover:underline"
                        >
                          Back to Sign In
                        </button>
                      </div>
                    </div>
                  ) : (
                    <form className="space-y-4" onSubmit={handleSendResetLink}>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Registered Email Address
                        </label>
                        <div className="relative rounded-lg shadow-xs">
                          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                            <Mail className="w-4 h-4" />
                          </div>
                          <input
                            type="email"
                            required
                            value={linkEmail}
                            onChange={(e) => setLinkEmail(e.target.value)}
                            placeholder="name@school.edu"
                            className="block w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          />
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          disabled={linkLoading}
                          className="flex-1 py-2 px-4 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 flex items-center justify-center gap-2"
                        >
                          {linkLoading ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              Sending Link...
                            </>
                          ) : (
                            <>
                              <Send className="w-4 h-4" />
                              Send Reset Link
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setResetMethod('choose');
                            setError('');
                            setSetupNotice(null);
                            setLinkMessage('');
                          }}
                          className="py-2 px-4 rounded-xl text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                        >
                          Back
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              {/* OTP METHOD FLOW */}
              {resetMethod === 'otp' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-center gap-2 mb-2">
                    <div
                      className={`flex items-center justify-center w-8 h-8 rounded-full text-xs font-bold ${
                        otpStep === 'email' ? 'bg-indigo-600 text-white' : 'bg-emerald-600 text-white'
                      }`}
                    >
                      1
                    </div>
                    <div
                      className={`w-16 h-0.5 rounded ${
                        otpStep !== 'email' ? 'bg-emerald-600' : 'bg-slate-200 dark:bg-slate-700'
                      }`}
                    />
                    <div
                      className={`flex items-center justify-center w-8 h-8 rounded-full text-xs font-bold ${
                        otpStep === 'otp'
                          ? 'bg-indigo-600 text-white'
                          : otpStep === 'password'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-200 dark:bg-slate-700 text-slate-400'
                      }`}
                    >
                      2
                    </div>
                    <div
                      className={`w-16 h-0.5 rounded ${
                        otpStep === 'password' ? 'bg-emerald-600' : 'bg-slate-200 dark:bg-slate-700'
                      }`}
                    />
                    <div
                      className={`flex items-center justify-center w-8 h-8 rounded-full text-xs font-bold ${
                        otpStep === 'password'
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-200 dark:bg-slate-700 text-slate-400'
                      }`}
                    >
                      3
                    </div>
                  </div>

                  <div className="flex items-center space-x-2 text-slate-800 dark:text-slate-200 justify-center mb-2">
                    {otpStep === 'email' && <KeyRound className="w-4 h-4 text-indigo-600" />}
                    {otpStep === 'otp' && <Shield className="w-4 h-4 text-indigo-600" />}
                    {otpStep === 'password' && <Lock className="w-4 h-4 text-indigo-600" />}
                    <h3 className="text-sm font-bold">
                      {otpStep === 'email' && 'Reset Password via OTP'}
                      {otpStep === 'otp' && 'Verify OTP'}
                      {otpStep === 'password' && 'New Password'}
                    </h3>
                  </div>

                  <p className="text-xs text-slate-500 dark:text-slate-400 text-center">
                    {otpStep === 'email' && 'Enter your registered email to receive a 6-digit OTP'}
                    {otpStep === 'otp' && 'Enter or paste the 6-digit code sent to your email'}
                    {otpStep === 'password' && 'Create a new password for your account'}
                  </p>

                  {error && (
                    <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{error}</span>
                    </div>
                  )}

                  {setupNotice && (
                    <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-200">
                      <div className="flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <p>{setupNotice.message}</p>
                      </div>
                    </div>
                  )}

                  {resetMessage && (
                    <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{resetMessage}</span>
                    </div>
                  )}

                  {/* STEP 1: EMAIL INPUT */}
                  {otpStep === 'email' && (
                    <form className="space-y-4" onSubmit={handleSendOtp}>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Registered Email Address
                        </label>
                        <div className="relative rounded-lg shadow-xs">
                          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                            <Mail className="w-4 h-4" />
                          </div>
                          <input
                            type="email"
                            required
                            value={resetEmail}
                            onChange={(e) => setResetEmail(e.target.value)}
                            placeholder="name@school.edu"
                            className="block w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          />
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          disabled={resetLoading}
                          className="flex-1 py-2 px-4 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 flex items-center justify-center gap-2"
                        >
                          {resetLoading ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              Sending OTP...
                            </>
                          ) : (
                            <>
                              <MailCheck className="w-4 h-4" />
                              Send OTP
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setResetMethod('choose');
                            setError('');
                            setSetupNotice(null);
                            setResetMessage('');
                          }}
                          className="py-2 px-4 rounded-xl text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                        >
                          Back
                        </button>
                      </div>
                    </form>
                  )}

                  {/* STEP 2: OTP VERIFICATION */}
                  {otpStep === 'otp' && (
                    <form
                      className="space-y-4"
                      onSubmit={(e) => {
                        e.preventDefault();
                        submitVerifyOtp(otpDigits.join(''));
                      }}
                    >
                      <OtpInput
                        value={otpDigits}
                        onChange={(nextDigits) => {
                          setOtpDigits(nextDigits);
                          if (error) setError('');
                        }}
                        onComplete={(code) => submitVerifyOtp(code)}
                        disabled={resetLoading}
                        hasError={Boolean(error)}
                      />

                      <div className="text-center text-xs text-slate-500 dark:text-slate-400">
                        OTP sent to <strong className="text-slate-700 dark:text-slate-300">{resetEmail}</strong>
                      </div>

                      <div className="flex items-center justify-center gap-4">
                        <button
                          type="button"
                          disabled={resendCooldown > 0 || resetLoading}
                          onClick={handleResendOtp}
                          className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 disabled:opacity-50"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend OTP'}
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          disabled={resetLoading || otpDigits.some((d) => !d)}
                          className="flex-1 py-2 px-4 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 flex items-center justify-center gap-2"
                        >
                          {resetLoading ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              Verifying...
                            </>
                          ) : (
                            <>
                              <Shield className="w-4 h-4" />
                              Verify OTP
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOtpStep('email');
                            setError('');
                            setResetMessage('');
                            setOtpDigits(['', '', '', '', '', '']);
                          }}
                          className="py-2 px-4 rounded-xl text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                        >
                          Back
                        </button>
                      </div>
                    </form>
                  )}

                  {/* STEP 3: NEW PASSWORD */}
                  {otpStep === 'password' && (
                    <form className="space-y-4" onSubmit={handleResetPassword}>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          New Password
                        </label>
                        <div className="relative rounded-lg shadow-xs">
                          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                            <Lock className="w-4 h-4" />
                          </div>
                          <input
                            type={showNewPassword ? 'text' : 'password'}
                            required
                            autoComplete="new-password"
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            placeholder="Enter new password (min. 8 characters)"
                            className="block w-full pl-9 pr-9 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          />
                          <button
                            type="button"
                            onClick={() => setShowNewPassword((v) => !v)}
                            className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600"
                            aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                          >
                            {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Confirm New Password
                        </label>
                        <div className="relative rounded-lg shadow-xs">
                          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                            <Lock className="w-4 h-4" />
                          </div>
                          <input
                            type={showConfirmPassword ? 'text' : 'password'}
                            required
                            autoComplete="new-password"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            placeholder="Confirm new password"
                            className="block w-full pl-9 pr-9 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          />
                          <button
                            type="button"
                            onClick={() => setShowConfirmPassword((v) => !v)}
                            className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600"
                            aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                          >
                            {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          disabled={resetLoading}
                          className="flex-1 py-2 px-4 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 flex items-center justify-center gap-2"
                        >
                          {resetLoading ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              Resetting...
                            </>
                          ) : (
                            <>
                              <KeyRound className="w-4 h-4" />
                              Reset Password
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOtpStep('email');
                            setError('');
                            setResetMessage('');
                            setNewPassword('');
                            setConfirmPassword('');
                          }}
                          className="py-2 px-4 rounded-xl text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </div>
          )}
      </AuthShell>
    </div>
  );
}
