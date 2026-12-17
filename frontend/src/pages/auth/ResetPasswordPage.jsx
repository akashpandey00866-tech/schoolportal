import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import AuthShell from '../../components/erp/AuthShell';
import OtpInput from '../../components/OtpInput';
import { validateEmail } from '../../utils/emailValidation';
import {
  Lock,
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
  Mail,
} from 'lucide-react';

function shouldClearOtpOnError(errOrRes) {
  const status = errOrRes?.response?.status;
  const code = errOrRes?.response?.data?.errorCode || errOrRes?.errorCode;
  if (!status || status >= 500) return false; // Preserve digits on network or server errors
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

export default function ResetPasswordPage() {
  const {
    resetPasswordWithLink,
    resetPassword,
    sendOtp,
    verifyOtp,
    sendResetLink,
  } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const urlToken = searchParams.get('token') || '';
  const urlEmail = searchParams.get('email') || '';
  const urlMethod = searchParams.get('method');

  // View state: 'choose' | 'link' | 'otp' | 'link-reset'
  const [viewMode, setViewMode] = useState(() => {
    if (urlToken) return 'link-reset';
    if (urlMethod === 'otp') return 'otp';
    if (urlMethod === 'link') return 'link';
    return 'choose';
  });

  // Shared email & password fields
  const [resetEmail, setResetEmail] = useState(urlEmail);
  const [resetToken, setResetToken] = useState(urlToken);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Feedback & loading
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [linkSent, setLinkSent] = useState(false);
  const [linkLoading, setLinkLoading] = useState(false);
  const [noticeMessage, setNoticeMessage] = useState('');

  // OTP state
  const [otpStep, setOtpStep] = useState('email'); // 'email' | 'otp' | 'password'
  const [otpDigits, setOtpDigits] = useState(['', '', '', '', '', '']);
  const [otpLoading, setOtpLoading] = useState(false);
  const [otpMessage, setOtpMessage] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const verifyingRef = useRef(false);

  useEffect(() => {
    if (urlEmail) setResetEmail(urlEmail);
  }, [urlEmail]);

  useEffect(() => {
    if (urlToken) {
      setResetToken(urlToken);
      setViewMode('link-reset');
      setError('');
    }
  }, [urlToken]);

  useEffect(() => {
    if (resendCooldown <= 0) return undefined;
    const timer = setTimeout(() => setResendCooldown((prev) => Math.max(0, prev - 1)), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  const switchMethod = (method) => {
    setError('');
    setSuccessMessage('');
    setOtpMessage('');
    setLinkSent(false);
    setNoticeMessage('');
    setViewMode(method);
    if (method === 'link' || method === 'otp') {
      setSearchParams({ method }, { replace: true });
    } else {
      setSearchParams({}, { replace: true });
    }
  };

  // Send Reset Link
  const handleSendResetLink = async (e) => {
    e.preventDefault();
    if (linkLoading) return;
    setError('');
    setSuccessMessage('');
    setNoticeMessage('');
    const cleanEmail = resetEmail.trim();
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
        setSuccessMessage('');
        setNoticeMessage(
          res.message ||
            'Email delivery is not configured, so no password reset email was sent.'
        );
      } else if (res.success) {
        setNoticeMessage('');
        setSuccessMessage(
          res.message || 'If an account with that email exists, a password reset link has been sent.'
        );
        setLinkSent(true);
      } else {
        setError(res.message || 'Unable to send reset link.');
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Unable to send reset link.');
    } finally {
      setLinkLoading(false);
    }
  };

  // Complete Reset via Email Link (?token=...)
  const handleResetWithLink = async (e) => {
    e.preventDefault();
    if (linkLoading) return;
    setError('');
    const cleanEmail = resetEmail.trim();
    const emailValidation = validateEmail(cleanEmail);

    if (!emailValidation.valid) {
      setError(emailValidation.error || 'Please enter your registered email address.');
      return;
    }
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
      setError('Reset link token is missing or expired. Please request a new link.');
      return;
    }

    try {
      setLinkLoading(true);
      const res = await resetPasswordWithLink(emailValidation.normalized, newPassword, confirmPassword, resetToken);
      if (res.success) {
        setSuccessMessage('Password has been reset successfully. Redirecting to login...');
        setTimeout(() => navigate('/login', { replace: true }), 2000);
      } else {
        setError(res.message || 'Password reset failed.');
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Password reset failed.');
    } finally {
      setLinkLoading(false);
    }
  };

  // OTP Step 1: Send OTP
  const handleSendOtp = async (e) => {
    e.preventDefault();
    if (otpLoading) return;
    setError('');
    setOtpMessage('');
    setSuccessMessage('');
    setNoticeMessage('');
    const cleanEmail = resetEmail.trim();
    const emailValidation = validateEmail(cleanEmail);

    if (!emailValidation.valid) {
      setError(emailValidation.error || 'Please enter a valid registered email address.');
      return;
    }

    try {
      setOtpLoading(true);
      const res = (await sendOtp(emailValidation.normalized)) || {};
      if (res.success && res.emailDelivered === false) {
        setOtpStep('email');
        setOtpMessage('');
        setNoticeMessage(
          res.message ||
            'Email delivery is not configured, so no password reset email was sent.'
        );
      } else if (res.success) {
        setNoticeMessage('');
        setOtpMessage(res.message || 'If an account with that email exists, a 6-digit OTP has been sent.');
        setOtpStep('otp');
        setOtpDigits(['', '', '', '', '', '']);
        setResendCooldown(60);
      } else {
        setError(res.message || 'Unable to send OTP.');
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Unable to send OTP.');
    } finally {
      setOtpLoading(false);
    }
  };

  // OTP Step 2: Verify OTP (single entry point for both auto-submit & manual submit)
  const submitVerifyOtp = async (explicitCode) => {
    if (verifyingRef.current || otpLoading) return;
    const otp = String(explicitCode ?? otpDigits.join('')).replace(/\D/g, '');
    if (otp.length !== 6) {
      setError('Please enter the complete 6-digit OTP.');
      return;
    }

    verifyingRef.current = true;
    setOtpLoading(true);
    setError('');

    try {
      const res = await verifyOtp(resetEmail.trim(), otp);
      if (res.success) {
        setResetToken(res.data?.resetToken || '');
        setOtpStep('password');
        setNewPassword('');
        setConfirmPassword('');
        setOtpMessage('');
        setError('');
      } else {
        setError(res.message || 'Invalid OTP. Please try again.');
        if (shouldClearOtpOnError(res)) {
          setOtpDigits(['', '', '', '', '', '']);
        }
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'OTP verification failed. Please try again.');
      if (shouldClearOtpOnError(err)) {
        setOtpDigits(['', '', '', '', '', '']);
      }
    } finally {
      verifyingRef.current = false;
      setOtpLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (resendCooldown > 0 || otpLoading) return;
    setError('');
    setOtpMessage('');
    setSuccessMessage('');
    setNoticeMessage('');
    try {
      setOtpLoading(true);
      const res = (await sendOtp(resetEmail.trim())) || {};
      if (res.success && res.emailDelivered === false) {
        setOtpMessage('');
        setNoticeMessage(
          res.message ||
            'Email delivery is not configured, so no password reset email was sent.'
        );
      } else if (res.success) {
        setOtpMessage('A new 6-digit OTP has been sent to your email.');
        setOtpDigits(['', '', '', '', '', '']);
        setResendCooldown(60);
      } else {
        setError(res.message || 'Unable to resend OTP.');
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Unable to resend OTP.');
    } finally {
      setOtpLoading(false);
    }
  };

  // OTP Step 3: Reset Password
  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (otpLoading) return;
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
      setError('Session expired. Please verify a new OTP.');
      setOtpStep('email');
      return;
    }

    try {
      setOtpLoading(true);
      const res = await resetPassword(resetEmail.trim(), newPassword, confirmPassword, resetToken);
      if (res.success) {
        setSuccessMessage('Password has been reset successfully. Redirecting to login...');
        setTimeout(() => navigate('/login', { replace: true }), 2000);
      } else {
        setError(res.message || 'Password reset failed.');
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Password reset failed.');
    } finally {
      setOtpLoading(false);
    }
  };

  return (
    <AuthShell icon={KeyRound}>
      {/* VIEW 1: METHOD SELECTION */}
          {viewMode === 'choose' && (
            <div className="space-y-4">
              <div className="flex items-center space-x-2 text-slate-800 dark:text-slate-200 justify-center mb-1">
                <KeyRound className="w-4 h-4 text-indigo-600" />
                <h3 className="text-sm font-bold">Reset Your Password</h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 text-center">
                Choose how you would like to verify your identity
              </p>

              <button
                type="button"
                onClick={() => switchMethod('link')}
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
                    Receive a one-time reset link via email
                  </p>
                </div>
                <Shield className="w-5 h-5 text-indigo-600 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => switchMethod('otp')}
                className="w-full flex items-center gap-3 p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 transition-all"
              >
                <div className="flex-shrink-0 w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                  <Shield className="w-5 h-5 text-slate-600 dark:text-slate-400" />
                </div>
                <div className="flex-1 text-left">
                  <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                    6-Digit OTP Verification
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Receive a 6-digit verification code via email
                  </p>
                </div>
                <RotateCcw className="w-5 h-5 text-slate-400 shrink-0" />
              </button>
            </div>
          )}

          {/* VIEW 2: SEND RESET LINK */}
          {viewMode === 'link' && (
            <div className="space-y-4">
              <div className="flex items-center space-x-2 text-slate-800 dark:text-slate-200 justify-center mb-1">
                <Send className="w-4 h-4 text-indigo-600" />
                <h3 className="text-sm font-bold">Reset via Email Link</h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 text-center">
                Enter your registered email address to receive a secure reset link
              </p>

              {error && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {successMessage && (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{successMessage}</span>
                </div>
              )}

              {noticeMessage && (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{noticeMessage}</span>
                </div>
              )}

              {linkSent ? (
                <div className="text-center py-4">
                  <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto mb-3" />
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    If an account exists, a reset link has been sent to <strong>{resetEmail}</strong>
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
                    Check your inbox and click the link to set a new password.
                  </p>
                  <div className="mt-4 flex items-center justify-center gap-4">
                    <button
                      type="button"
                      onClick={() => {
                        setLinkSent(false);
                        setSuccessMessage('');
                        setError('');
                        setNoticeMessage('');
                      }}
                      className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline font-medium"
                    >
                      Send Another Link
                    </button>
                    <button
                      type="button"
                      onClick={() => switchMethod('choose')}
                      className="text-xs text-slate-500 hover:underline"
                    >
                      Change Method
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
                      onClick={() => switchMethod('choose')}
                      className="py-2 px-4 rounded-xl text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                    >
                      Back
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* VIEW 3: COMPLETE RESET VIA LINK (?token=...) */}
          {viewMode === 'link-reset' && (
            <div className="space-y-4">
              <div className="flex items-center space-x-2 text-slate-800 dark:text-slate-200 justify-center mb-1">
                <Lock className="w-4 h-4 text-indigo-600" />
                <h3 className="text-sm font-bold">Set Your New Password</h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 text-center">
                Confirm your account email and choose a strong new password
              </p>

              {error && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {successMessage && (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{successMessage}</span>
                </div>
              )}

              <form className="space-y-4" onSubmit={handleResetWithLink}>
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
                      className="block w-full pl-9 pr-9 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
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
                      className="block w-full pl-9 pr-9 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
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

                <button
                  type="submit"
                  disabled={linkLoading}
                  className="w-full py-2.5 px-4 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {linkLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Resetting Password...
                    </>
                  ) : (
                    <>
                      <KeyRound className="w-4 h-4" />
                      Reset Password
                    </>
                  )}
                </button>
              </form>
            </div>
          )}

          {/* VIEW 4: OTP VERIFICATION FLOW */}
          {viewMode === 'otp' && (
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

              <div className="flex items-center space-x-2 text-slate-800 dark:text-slate-200 justify-center mb-1">
                {otpStep === 'email' && <KeyRound className="w-4 h-4 text-indigo-600" />}
                {otpStep === 'otp' && <Shield className="w-4 h-4 text-indigo-600" />}
                {otpStep === 'password' && <Lock className="w-4 h-4 text-indigo-600" />}
                <h3 className="text-sm font-bold">
                  {otpStep === 'email' && 'Reset Password via OTP'}
                  {otpStep === 'otp' && 'Enter 6-Digit OTP'}
                  {otpStep === 'password' && 'Create New Password'}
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

              {(otpMessage || successMessage) && (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{successMessage || otpMessage}</span>
                </div>
              )}

              {noticeMessage && (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{noticeMessage}</span>
                </div>
              )}

              {/* STEP 1: EMAIL */}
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
                      disabled={otpLoading}
                      className="flex-1 py-2 px-4 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 flex items-center justify-center gap-2"
                    >
                      {otpLoading ? (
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
                      onClick={() => switchMethod('choose')}
                      className="py-2 px-4 rounded-xl text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                    >
                      Back
                    </button>
                  </div>
                </form>
              )}

              {/* STEP 2: OTP INPUT */}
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
                    disabled={otpLoading}
                    hasError={Boolean(error)}
                  />

                  <div className="text-center text-xs text-slate-500 dark:text-slate-400">
                    OTP sent to <strong className="text-slate-700 dark:text-slate-300">{resetEmail}</strong>
                  </div>

                  <div className="flex items-center justify-center">
                    <button
                      type="button"
                      disabled={resendCooldown > 0 || otpLoading}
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
                      disabled={otpLoading || otpDigits.some((d) => !d)}
                      className="flex-1 py-2 px-4 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 flex items-center justify-center gap-2"
                    >
                      {otpLoading ? (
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
                        setOtpMessage('');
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
                      disabled={otpLoading}
                      className="flex-1 py-2 px-4 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 flex items-center justify-center gap-2"
                    >
                      {otpLoading ? (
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
                        setOtpMessage('');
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

        <div className="mt-5 pt-5 text-center" style={{ borderTop: '1px solid var(--e-rule)' }}>
          <Link
            to="/login"
            className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline font-medium"
          >
            Back to Login
          </Link>
        </div>
    </AuthShell>
  );
}
