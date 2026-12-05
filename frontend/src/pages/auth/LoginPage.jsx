import React, { useState, useRef, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import ThemeToggle from '../../components/ThemeToggle';
import { 
  GraduationCap, 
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
  Send
} from 'lucide-react';

export default function LoginPage() {
  const { login, loginWithGoogle, sendOtp, verifyOtp, resetPassword, sendResetLink, resetPasswordWithLink } = useAuth();
  const navigate = useNavigate();

  // Login form state
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [needsSetup, setNeedsSetup] = useState(false);
  const [forgotMode, setForgotMode] = useState(false);

  // Password reset method: 'link' (default) | 'otp'
  const [resetMethod, setResetMethod] = useState('link');
  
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
  const [otpFocusedIndex, setOtpFocusedIndex] = useState(0);
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const otpInputsRef = useRef([]);

  // Handle login submit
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
        else if (res.initialPortal === 'accounts') navigate('/accounts');
        else if (res.initialPortal === 'teacher') navigate('/teacher');
        else navigate('/student');
      } else {
        setError(res.message || 'Login failed. Please check credentials.');
      }
    } catch (err) {
      if (err.response?.data?.needsSetup) {
        setNeedsSetup(true);
        setError('Primary Owner account is configured but requires initial password setup.');
      } else if (err.code === 'auth/invalid-credential' || err.code === 'auth/wrong-password' || err.code === 'auth/user-not-found') {
        setError('Invalid email/enrollment number or password.');
      } else {
        setError(err.response?.data?.message || err.message || 'Login failed. Please check your credentials.');
      }
    } finally {
      setLoading(false);
    }
  };

  // Start password reset - send OTP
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

  // Send Reset Link (DEFAULT METHOD)
  const handleSendResetLink = async (e) => {
    e.preventDefault();
    setError('');
    setLinkMessage('');
    if (!linkEmail.trim()) {
      setError('Please enter your registered email address.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(linkEmail.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    try {
      setLinkLoading(true);
      const res = await sendResetLink(linkEmail.trim());
      if (res.success) {
        setLinkMessage(res.message || 'If an account with that email exists, a password reset link has been sent.');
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
    
    // Auto-verify when all 6 digits are filled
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
        // Clear OTP on failure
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

  // Reset password with new password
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
      setResetMode('email');
      return;
    }
    try {
      setResetLoading(true);
      const res = await resetPassword(resetEmail.trim(), newPassword, confirmPassword, resetToken);
      if (res.success) {
        setResetMessage('Password has been reset successfully. Redirecting to login...');
        setTimeout(() => {
          toggleForgotMode(false);
        }, 2000);
      } else {
        setError(res.message || 'Password reset failed.');
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Password reset failed.');
    } finally {
      setResetLoading(false);
    }
  };

  // Toggle between login and forgot password
  const toggleForgotMode = (show) => {
    setForgotMode(show);
    if (show) {
      setResetMethod('email');
      setResetEmail('');
      setOtpDigits(['', '', '', '', '', '']);
      setResetToken('');
      setNewPassword('');
      setConfirmPassword('');
      setResetMessage('');
      setError('');
      setResendCooldown(0);
    } else {
      setForgotMode(false);
      setResetMethod('link');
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
      setResendCooldown(0);
    }
  };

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
          Integrated School, Accounts & Academic Result Portal
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md px-4 sm:px-0">
        <div className="bg-white dark:bg-slate-900 py-8 px-6 sm:px-10 shadow-sm rounded-2xl border border-slate-200 dark:border-slate-800">
          {!forgotMode ? (
            // LOGIN FORM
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
                    autoComplete="username"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="Email address or Enrollment ID (e.g. ENR-2025-001)"
                    className="block w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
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
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                    Authenticating...
                  </>
                ) : (
                  <>
                    Sign In to Portal
                    <ArrowRight className="w-4 h-4 ml-1.5" />
                  </>
                )}
              </button>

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
                      navigate(`/${res.initialPortal || 'admin'}`, { replace: true });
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
            </form>
          ) : (
            // FORGOT PASSWORD FLOW - Method Selection + Two Methods
            <div className="space-y-4">
              {/* Method Selection (shown when no method chosen yet) */}
              {!linkSent && otpStep === 'email' && !resetToken && (
                <div className="space-y-4">
                  <div className="flex items-center space-x-2 text-slate-800 dark:text-slate-200 justify-center mb-2">
                    <KeyRound className="w-4 h-4 text-indigo-600" />
                    <h3 className="text-sm font-bold">Choose Reset Method</h3>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 text-center">
                    Choose how you'd like to reset your password
                  </p>

                  {error && (
                    <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{error}</span>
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
                          onClick={() => { setResetMethod('link'); setLinkSent(false); setLinkEmail(''); setLinkMessage(''); setError(''); }}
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
                          Back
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
          )}
        </div>
      </div>
    </div>
  );
}