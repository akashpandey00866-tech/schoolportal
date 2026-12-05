import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import ThemeToggle from '../../components/ThemeToggle';
import { 
  Lock, Eye, EyeOff, KeyRound, CheckCircle2, AlertCircle, Loader2, Shield, MailCheck, RotateCcw, Send, Mail, X 
} from 'lucide-react';

export default function ResetPasswordPage() {
  const { 
    resetPasswordWithLink, 
    resetPassword, 
    sendOtp, 
    verifyOtp, 
    sendResetLink 
  } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // URL params
  const token = searchParams.get('token');
  const email = searchParams.get('email');
  const method = searchParams.get('method') || 'link'; // 'link' or 'otp'

  // State for link method
  const [linkSent, setLinkSent] = useState(false);
  const [linkEmail, setLinkEmail] = useState('');
  const [linkMessage, setLinkMessage] = useState('');
  const [linkLoading, setLinkLoading] = useState(false);

  // Shared state
  const [resetEmail, setResetEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  // OTP-specific state
  const [otpStep, setOtpStep] = useState('email'); // 'email' | 'otp' | 'password'
  const [resetMessage, setResetMessage] = useState('');
  const [resetLoading, setResetLoading] = useState(false);
  const [otpDigits, setOtpDigits] = useState(['', '', '', '', '', '']);
  const [otpFocusedIndex, setOtpFocusedIndex] = useState(0);
  const [resendCooldown, setResendCooldown] = useState(0);
  const otpInputsRef = useRef([]);

  // Track which reset method is selected (link or otp)
  const [resetMethod, setResetMethodState] = useState(method);

  // Pre-fill email from URL if available
  useEffect(() => {
    if (email && !resetEmail) {
      setResetEmail(email);
    }
  }, [email]);

  // Pre-fill token for link method
  useEffect(() => {
    if (token) {
      setResetToken(token);
    }
  }, [token]);

  // Focus first OTP input when OTP step is active
  useEffect(() => {
    if (otpStep === 'otp') {
      setTimeout(() => {
        if (otpInputsRef.current[0]) {
          otpInputsRef.current[0].focus();
        }
      }, 100);
    }
  }, [otpStep]);

  // Resend cooldown timer
  useEffect(() => {
    if (resendCooldown > 0) {
      const timer = setTimeout(() => {
        setResendCooldown(prev => prev - 1);
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, [resendCooldown]);

  // Toggle between link and OTP methods
  const setResetMethod = (method) => {
    setResetMethodState(method);
    if (method === 'link') {
      setSearchParams({ method: 'link' }, { replace: true });
    } else {
      setSearchParams({ method: 'otp' }, { replace: true });
    }
  };

  // Email Link Method - Send Reset Link
  const handleSendResetLink = async (e) => {
    e.preventDefault();
    setError('');
    setLinkMessage('');
    if (!resetEmail.trim()) {
      setError('Please enter your registered email address.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(resetEmail.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    try {
      setLinkLoading(true);
      const res = await sendResetLink(resetEmail.trim());
      if (res.success) {
        setLinkSent(true);
        setLinkEmail(resetEmail.trim());
        setLinkMessage(res.message || 'If an account with that email exists, a password reset link has been sent.');
      } else {
        setError(res.message || 'Unable to send reset link.');
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Unable to send reset link.');
    } finally {
      setLinkLoading(false);
    }
  };

  // OTP Flow - Step 1: Send OTP
  const handleSendOtp = async (e) => {
    e.preventDefault();
    setError('');
    setResetMessage('');
    if (!resetEmail.trim()) {
      setError('Please enter your registered email address.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(resetEmail.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    try {
      setResetLoading(true);
      const res = await sendOtp(resetEmail.trim());
      if (res.success) {
        setResetMessage(res.message || 'If an account with that email exists, a 6-digit OTP has been sent.');
        setOtpStep('otp');
        setOtpDigits(['', '', '', '', '', '']);
        setOtpFocusedIndex(0);
        startResendCooldown();
      } else {
        setError(res.message || 'Unable to send OTP.');
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Unable to send OTP.');
    } finally {
      setResetLoading(false);
    }
  };

  // Handle OTP input
  const handleOtpChange = (index, value) => {
    const numericValue = value.replace(/\D/g, '');
    const newDigits = [...otpDigits];
    newDigits[index] = numericValue;
    setOtpDigits(newDigits);
    
    if (numericValue && index < 5) {
      setOtpFocusedIndex(index + 1);
    } else if (!numericValue && index > 0) {
      setOtpFocusedIndex(index - 1);
    }
    
    if (newDigits.every(d => d !== '')) {
      setTimeout(() => handleVerifyOtp(), 100);
    }
  };

  const handleOtpKeyDown = (index, e) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      setOtpFocusedIndex(index - 1);
    } else if (e.key === 'ArrowLeft' && index > 0) {
      setOtpFocusedIndex(index - 1);
    } else if (e.key === 'ArrowRight' && index < 5) {
      setOtpFocusedIndex(index + 1);
    }
  };

  const handlePaste = (e) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (pasted.length === 6) {
      const newDigits = pasted.split('');
      setOtpDigits(newDigits);
      setOtpFocusedIndex(5);
      setTimeout(() => handleVerifyOtp(), 100);
    }
  };

  // Verify OTP
  const handleVerifyOtp = async (e) => {
    if (e && e.preventDefault) {
      e.preventDefault();
    }
    const otp = otpDigits.join('');
    if (otp.length !== 6) {
      setError('Please enter the complete 6-digit OTP.');
      return;
    }
    try {
      setResetLoading(true);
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
        setOtpDigits(['', '', '', '', '', '']);
        setOtpFocusedIndex(0);
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'OTP verification failed.');
    } finally {
      setResetLoading(false);
    }
  };

  // Resend OTP
  const handleResendOtp = async () => {
    if (resendCooldown > 0) return;
    try {
      setResetLoading(true);
      const res = await sendOtp(resetEmail.trim());
      if (res.success) {
        setResetMessage('A new OTP has been sent.');
        setOtpDigits(['', '', '', '', '', '']);
        setOtpFocusedIndex(0);
        startResendCooldown();
      } else {
        setError(res.message || 'Unable to resend OTP.');
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Unable to resend OTP.');
    } finally {
      setResetLoading(false);
    }
  };

  const startResendCooldown = () => {
    setResendCooldown(60);
    const timer = setInterval(() => {
      setResendCooldown(prev => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  // Reset Password with OTP
  const handleResetPassword = async (e) => {
    e.preventDefault();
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
      return;
    }
    try {
      setResetLoading(true);
      const res = await resetPassword(resetEmail.trim(), newPassword, confirmPassword, resetToken);
      if (res.success) {
        setSuccess('Password has been reset successfully. Redirecting to login...');
        setTimeout(() => navigate('/login'), 2000);
      } else {
        setError(res.message || 'Password reset failed.');
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Password reset failed.');
    } finally {
      setResetLoading(false);
    }
  };

  // Reset Password with Link
  const handleResetWithLink = async (e) => {
    e.preventDefault();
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
      return;
    }
    try {
      setLoading(true);
      const res = await resetPasswordWithLink(resetEmail.trim(), newPassword, confirmPassword, resetToken);
      if (res.success) {
        setSuccess('Password has been reset successfully. Redirecting to login...');
        setTimeout(() => navigate('/login'), 2000);
      } else {
        setError(res.message || 'Password reset failed.');
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Password reset failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-center py-12 sm:px-6 lg:px-8 bg-slate-50 dark:bg-slate-950 transition-colors">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>

      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        <div className="mx-auto w-12 h-12 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-md mb-3">
          <KeyRound className="w-7 h-7" />
        </div>
        <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          St. Xavier Public School
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Integrated School, Accounts &amp; Academic Result Portal
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md px-4 sm:px-0">
        <div className="bg-white dark:bg-slate-900 py-8 px-6 sm:px-10 shadow-sm rounded-2xl border border-slate-200 dark:border-slate-800">
          {/* Method Selection */}
          {!linkSent && otpStep === 'email' && !resetToken && (
            <div className="space-y-4">
              <div className="flex items-center space-x-2 text-slate-800 dark:text-slate-200 justify-center mb-2">
                <div className={`flex items-center justify-center w-8 h-8 rounded-full text-xs font-bold ${
                  resetMethod === 'link' ? 'bg-indigo-600 text-white' : 'bg-emerald-600 text-white'
                }`}>1</div>
                <div className={`w-16 h-0.5 rounded ${resetMethod !== 'link' ? 'bg-emerald-600' : 'bg-slate-200 dark:bg-slate-700'}`}></div>
                <div className={`flex items-center justify-center w-8 h-8 rounded-full text-xs font-bold ${
                  resetMethod === 'otp' ? 'bg-indigo-600 text-white' : resetMethod === 'password' ? 'bg-emerald-600 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-400'
                }`}>2</div>
                <div className={`w-16 h-0.5 rounded ${resetMethod === 'password' ? 'bg-emerald-600' : 'bg-slate-200 dark:bg-slate-700'}`}></div>
                <div className={`flex items-center justify-center w-8 h-8 rounded-full text-xs font-bold ${
                  resetMethod === 'password' ? 'bg-indigo-600 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-400'
                }`}>3</div>
              </div>

              <div className="flex items-center space-x-2 text-slate-800 dark:text-slate-200 justify-center mb-2">
                {resetMethod === 'link' && <Send className="w-4 h-4 text-indigo-600" />}
                {resetMethod === 'otp' && <Shield className="w-4 h-4 text-indigo-600" />}
                <h3 className="text-sm font-bold">
                  {resetMethod === 'link' && 'Reset via Email Link'}
                  {resetMethod === 'otp' && 'Reset Password via OTP'}
                </h3>
              </div>

              <p className="text-xs text-slate-500 dark:text-slate-400 text-center">
                {resetMethod === 'link' && 'Enter your registered email to receive a 6-digit OTP'}
                {resetMethod === 'otp' && 'Enter the 6-digit code sent to your email'}
                {resetMethod === 'password' && 'Create a new password for your account'}
              </p>

              {error && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {resetMessage && (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{resetMessage}</span>
                </div>
              )}

              {/* Email Link Method (DEFAULT/RECOMMENDED) */}
              <button
                type="button"
                onClick={() => { setResetMethod('link'); setError(''); setLinkMessage(''); }}
                disabled={linkLoading || resetLoading}
                className="w-full flex items-center gap-3 p-4 rounded-xl border-2 border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/30 hover:bg-indigo-100 dark:hover:bg-indigo-950/50 transition-all"
              >
                <div className="flex-shrink-0 w-10 h-10 rounded-xl bg-indigo-600 flex items-center justify-center">
                  <Send className="w-5 h-5 text-white" />
                </div>
                <div className="flex-1 text-left">
                  <p className="text-sm font-semibold text-indigo-700 dark:text-indigo-300">Email Reset Link <span className="text-xs text-indigo-500 dark:text-indigo-400 ml-2">(Recommended)</span></p>
                  <p className="text-xs text-indigo-500/80 dark:text-indigo-400/80 mt-0.5">Receive a secure link via email to reset your password</p>
                </div>
                <Shield className="w-5 h-5 text-indigo-600 shrink-0" />
              </button>

              {/* OTP Method (ALTERNATIVE) */}
              <button
                type="button"
                onClick={() => { setResetMethod('otp'); setError(''); setResetMessage(''); }}
                disabled={linkLoading || resetLoading}
                className="w-full flex items-center gap-3 p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 transition-all"
              >
                <div className="flex-shrink-0 w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                  <Shield className="w-5 h-5 text-slate-600 dark:text-slate-400" />
                </div>
                <div className="flex-1 text-left">
                  <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">OTP Verification</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Receive a 6-digit code via email</p>
                </div>
                <RotateCcw className="w-5 h-5 text-slate-400 shrink-0" />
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
                  <button
                    type="button"
                    onClick={() => { setResetMethod('link'); setLinkSent(false); setLinkEmail(''); setLinkMessage(''); setError(''); }}
                    className="mt-4 text-xs text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    Send Another Link
                  </button>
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
                      disabled={resetLoading}
                      className="flex-1 py-2 px-4 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 flex items-center justify-center gap-2"
                    >
                      {resetLoading ? (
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
                      onClick={() => { setResetMethod('link'); setLinkSent(false); setLinkEmail(''); setLinkMessage(''); setError(''); }}
                      className="py-2 px-4 rounded-xl text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                    >
                      Back to Login
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* OTP METHOD FLOW */}
          {resetMethod === 'otp' && (
            <div className="space-y-4">
              {/* Progress indicator */}
              <div className="flex items-center justify-center gap-2 mb-2">
                <div className={`flex items-center justify-center w-8 h-8 rounded-full text-xs font-bold ${
                  otpStep === 'email' ? 'bg-indigo-600 text-white' : 'bg-emerald-600 text-white'
                }`}>1</div>
                <div className={`w-16 h-0.5 rounded ${otpStep !== 'email' ? 'bg-emerald-600' : 'bg-slate-200 dark:bg-slate-700'}`}></div>
                <div className={`flex items-center justify-center w-8 h-8 rounded-full text-xs font-bold ${
                  otpStep === 'otp' ? 'bg-indigo-600 text-white' : otpStep === 'password' ? 'bg-emerald-600 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-400'
                }`}>2</div>
                <div className={`w-16 h-0.5 rounded ${otpStep === 'password' ? 'bg-emerald-600' : 'bg-slate-200 dark:bg-slate-700'}`}></div>
                <div className={`flex items-center justify-center w-8 h-8 rounded-full text-xs font-bold ${
                  otpStep === 'password' ? 'bg-indigo-600 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-400'
                }`}>3</div>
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
                {otpStep === 'otp' && 'Enter the 6-digit code sent to your email'}
                {otpStep === 'password' && 'Create a new password for your account'}
              </p>

              {error && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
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
                      onClick={() => { setResetMethod('link'); setError(''); setResetMessage(''); setOtpStep('email'); setResetEmail(''); }}
                      className="py-2 px-4 rounded-xl text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                    >
                      Back to Link Method
                    </button>
                  </div>
                </form>
              )}

              {/* STEP 2: OTP VERIFICATION */}
              {otpStep === 'otp' && (
                <form className="space-y-4" onSubmit={handleVerifyOtp}>
                  <div className="flex items-center justify-center gap-2">
                    {otpDigits.map((digit, index) => (
                      <input
                        key={index}
                        ref={(el) => { otpInputsRef.current[index] = el; }}
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={1}
                        value={digit}
                        onChange={(e) => handleOtpChange(index, e.target.value)}
                        onKeyDown={(e) => handleOtpKeyDown(index, e)}
                        onPaste={handlePaste}
                        onFocus={() => setOtpFocusedIndex(index)}
                        className={`w-10 h-12 text-center text-xl font-bold rounded-lg border-2 transition-all ${
                          digit ? 'bg-emerald-50 border-emerald-400 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200' : 
                          index === otpFocusedIndex ? 'bg-indigo-50 border-indigo-400 dark:bg-indigo-950' : 
                          'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700'
                        }`}
                        autoComplete="one-time-code"
                        aria-label={`OTP digit ${index + 1}`}
                      />
                    ))}
                  </div>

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
                      {resendCooldown > 0 ? (
                        <>
                          <RotateCcw className="w-3.5 h-3.5" />
                          Resend in {resendCooldown}s
                        </>
                      ) : (
                        <>
                          <RotateCcw className="w-3.5 h-3.5" />
                          Resend OTP
                        </>
                      )}
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={resetLoading || otpDigits.some(d => !d)}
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
                      onClick={() => { setOtpStep('email'); setError(''); setResetMessage(''); setOtpDigits(['', '', '', '', '', '']); }}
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
                        setResetMethod('link'); 
                        setError(''); 
                        setResetMessage(''); 
                        setNewPassword(''); 
                        setConfirmPassword(''); 
                        setShowNewPassword(false); 
                        setShowConfirmPassword(false);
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

        <div className="mt-4 text-center">
          <Link
            to="/login"
            className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline font-medium"
          >
            Back to Login
          </Link>
        </div>
      </div>
    </div>
  );
}