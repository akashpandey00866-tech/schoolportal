import React, { createContext, useContext, useState, useEffect } from 'react';
import {
  signInWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  signOut as fbSignOut,
  sendPasswordResetEmail,
  onIdTokenChanged,
} from 'firebase/auth';
import api from '../services/api';
import { firebaseAuth, isFirebaseConfigured } from '../config/firebase';

const AuthContext = createContext();

function resolveDefaultPortal(user) {
  if (!user) return 'student';
  if (user.isOwner || user.role === 'super_admin' || user.role === 'admin') return 'admin';
  if (user.role === 'accounts_admin' || user.role === 'accounts_staff') return 'accounts';
  if (user.role === 'teacher') return 'teacher';
  return 'student';
}

function friendlyFirebaseAuthError(err) {
  const code = err?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email/enrollment number or password.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a few minutes and try again.';
    case 'auth/network-request-failed':
      return 'Network error. Please check your connection and try again.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Google sign-in was cancelled.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google sign-in popup. Please allow popups and try again.';
    case 'auth/account-exists-with-different-credential':
      return 'This email is already registered with a password. Sign in with your password instead.';
    case 'auth/operation-not-allowed':
      return 'This sign-in method is not enabled for the project. Contact the administrator.';
    default:
      return err?.response?.data?.message || err?.message || 'Authentication failed. Please try again.';
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [token, setToken] = useState(() => localStorage.getItem('token') || null);
  const [loading, setLoading] = useState(true);
  const [activePortal, setActivePortal] = useState(() => {
    return localStorage.getItem('active_portal') || 'admin';
  });

  // Sync Firebase ID token refreshes automatically when Firebase Auth is active
  useEffect(() => {
    if (!isFirebaseConfigured || !firebaseAuth) return undefined;

    const unsubscribe = onIdTokenChanged(firebaseAuth, async (fbUser) => {
      if (fbUser) {
        const freshToken = await fbUser.getIdToken();
        localStorage.setItem('token', freshToken);
        setToken(freshToken);
      }
    });
    return () => unsubscribe();
  }, []);

  // Verify authentication on mount
  useEffect(() => {
    let cancelled = false;
    async function loadUser() {
      const currentToken = localStorage.getItem('token');
      if (currentToken) {
        try {
          const res = await api.get('/auth/me');
          if (!cancelled && res.data.success && res.data.user) {
            setUser(res.data.user);
            localStorage.setItem('user', JSON.stringify(res.data.user));
            const defaultPortal = resolveDefaultPortal(res.data.user);
            const savedPortal = localStorage.getItem('active_portal');
            const allowed = res.data.user.portalAccess || [defaultPortal];
            const nextPortal =
              savedPortal && (res.data.user.isOwner || res.data.user.role === 'super_admin' || allowed.includes(savedPortal))
                ? savedPortal
                : defaultPortal;
            setActivePortal(nextPortal);
            localStorage.setItem('active_portal', nextPortal);
          }
        } catch (err) {
          console.warn('[AuthContext] Session expired or invalid:', err.message);
          if (!cancelled) {
            await clearSessionState();
          }
        }
      }
      if (!cancelled) setLoading(false);
    }
    loadUser();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const clearSessionState = async () => {
    if (isFirebaseConfigured && firebaseAuth?.currentUser) {
      await fbSignOut(firebaseAuth).catch(() => {});
    }
    setUser(null);
    setToken(null);
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    localStorage.removeItem('active_portal');
  };

  const login = async (identifier, password) => {
    const cleanIdentifier = String(identifier || '').trim();

    if (isFirebaseConfigured && firebaseAuth) {
      try {
        // Resolve email from enrollment number if needed
        let emailToSignIn = cleanIdentifier;
        if (!cleanIdentifier.includes('@')) {
          const resolveRes = await api.post('/auth/resolve-identifier', { identifier: cleanIdentifier });
          if (!resolveRes.data?.success || !resolveRes.data?.data?.email) {
            return { success: false, message: 'Enrollment number not found.' };
          }
          emailToSignIn = resolveRes.data.data.email;
        }

        const cred = await signInWithEmailAndPassword(firebaseAuth, emailToSignIn, password);
        const idToken = await cred.user.getIdToken();
        localStorage.setItem('token', idToken);

        const sessionRes = await api.post(
          '/auth/session',
          {},
          { headers: { Authorization: `Bearer ${idToken}` } }
        );
        if (sessionRes.data?.success && sessionRes.data?.user) {
          const receivedUser = sessionRes.data.user;
          setToken(idToken);
          setUser(receivedUser);
          localStorage.setItem('user', JSON.stringify(receivedUser));
          const initialPortal = resolveDefaultPortal(receivedUser);
          setActivePortal(initialPortal);
          localStorage.setItem('active_portal', initialPortal);
          return { success: true, user: receivedUser, initialPortal };
        }
        await clearSessionState();
        return { success: false, message: sessionRes.data?.message || 'Session exchange failed.' };
      } catch (err) {
        // Never leave a Firebase session alive after a failed portal exchange.
        await clearSessionState();
        return { success: false, message: friendlyFirebaseAuthError(err), errorCode: err?.response?.data?.errorCode };
      }
    }

    // Local JWT fallback when Firebase client credentials are not configured
    const res = await api.post('/auth/login', { identifier: cleanIdentifier, password });
    if (res.data.success) {
      const { token: receivedToken, user: receivedUser } = res.data;
      setToken(receivedToken);
      setUser(receivedUser);
      localStorage.setItem('token', receivedToken);
      localStorage.setItem('user', JSON.stringify(receivedUser));

      const initialPortal = resolveDefaultPortal(receivedUser);
      setActivePortal(initialPortal);
      localStorage.setItem('active_portal', initialPortal);
      return { success: true, user: receivedUser, initialPortal };
    }
    return { success: false, message: res.data.message };
  };

  const loginWithGoogle = async () => {
    if (!isFirebaseConfigured || !firebaseAuth) {
      return {
        success: false,
        message: 'Google Sign-In requires Firebase Authentication to be configured.',
      };
    }

    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });

      const cred = await signInWithPopup(firebaseAuth, provider);
      const idToken = await cred.user.getIdToken();
      localStorage.setItem('token', idToken);

      const sessionRes = await api.post(
        '/auth/session',
        {},
        { headers: { Authorization: `Bearer ${idToken}` } }
      );
      if (sessionRes.data?.success && sessionRes.data?.user) {
        const receivedUser = sessionRes.data.user;
        setToken(idToken);
        setUser(receivedUser);
        localStorage.setItem('user', JSON.stringify(receivedUser));
        const initialPortal = resolveDefaultPortal(receivedUser);
        setActivePortal(initialPortal);
        localStorage.setItem('active_portal', initialPortal);
        return { success: true, user: receivedUser, initialPortal };
      }
      await clearSessionState();
      return { success: false, message: sessionRes.data?.message || 'Google session exchange failed.' };
    } catch (err) {
      await clearSessionState();
      return { success: false, message: friendlyFirebaseAuthError(err), errorCode: err?.response?.data?.errorCode };
    }
  };

  const setupOwner = async ({ email, password, name }) => {
    const res = await api.post('/auth/setup-owner', { email, password, name });
    if (res.data.success) {
      if (res.data.requiresFirebaseSignIn && isFirebaseConfigured && firebaseAuth) {
        return login(email, password);
      }
      const { token: receivedToken, user: receivedUser } = res.data;
      setToken(receivedToken);
      setUser(receivedUser);
      localStorage.setItem('token', receivedToken);
      localStorage.setItem('user', JSON.stringify(receivedUser));
      setActivePortal('admin');
      localStorage.setItem('active_portal', 'admin');
      return { success: true, user: receivedUser };
    }
    return { success: false, message: res.data.message };
  };

  const forgotPassword = async (email) => {
    const cleanEmail = String(email || '').toLowerCase().trim();
    if (isFirebaseConfigured && firebaseAuth) {
      try {
        await sendPasswordResetEmail(firebaseAuth, cleanEmail, {
          url: `${window.location.origin}/login`,
          handleCodeInApp: false,
        });
      } catch (err) {
        // Do not reveal whether the account exists.
        if (err?.code !== 'auth/user-not-found') {
          throw err;
        }
      }
      await api.post('/auth/forgot-password', { email: cleanEmail }).catch(() => {});
      return {
        success: true,
        message: 'If an active account matches that email, password reset instructions have been issued.',
      };
    }
    const res = await api.post('/auth/forgot-password', { email: cleanEmail });
    return res.data;
  };

  // OTP-based password reset functions
  const sendOtp = async (email) => {
    const cleanEmail = String(email || '').toLowerCase().trim();
    const res = await api.post('/auth/forgot-password/send-otp', { email: cleanEmail });
    return res.data;
  };

  const verifyOtp = async (email, otp) => {
    const cleanEmail = String(email || '').toLowerCase().trim();
    const cleanOtp = String(otp || '').trim();
    const res = await api.post('/auth/forgot-password/verify-otp', { email: cleanEmail, otp: cleanOtp });
    return res.data;
  };

  const resetPassword = async (email, newPassword, confirmPassword, resetToken) => {
    const cleanEmail = String(email || '').toLowerCase().trim();
    const res = await api.post('/auth/forgot-password/reset-password', { 
      email: cleanEmail, 
      newPassword, 
      confirmPassword, 
      resetToken 
    });
    return res.data;
  };

  // Email Link password reset functions (DEFAULT METHOD)
  const sendResetLink = async (email) => {
    const cleanEmail = String(email || '').toLowerCase().trim();
    const res = await api.post('/auth/forgot-password/send-link', { email: cleanEmail });
    return res.data;
  };

  const resetPasswordWithLink = async (email, newPassword, confirmPassword, token) => {
    const cleanEmail = String(email || '').toLowerCase().trim();
    const res = await api.post('/auth/forgot-password/reset-with-link', { 
      email: cleanEmail, 
      newPassword, 
      confirmPassword, 
      token 
    });
    return res.data;
  };

  const logout = async () => {
    try {
      if (token) {
        await api.post('/auth/logout').catch(() => {});
      }
    } finally {
      await clearSessionState();
    }
  };

  const switchPortal = (portalName) => {
    if (user?.isOwner || user?.role === 'super_admin') {
      setActivePortal(portalName);
      localStorage.setItem('active_portal', portalName);
      return;
    }
    if (user?.portalAccess?.includes(portalName)) {
      setActivePortal(portalName);
      localStorage.setItem('active_portal', portalName);
    }
  };

  const isSuperAdmin = Boolean(user?.isOwner || user?.role === 'super_admin');
  const isAdmin = Boolean(isSuperAdmin || user?.role === 'admin');
  const isTeacher = Boolean(user?.role === 'teacher');
  const isStudent = Boolean(user?.role === 'student');
  const isAccountsAdmin = Boolean(isSuperAdmin || user?.role === 'accounts_admin');
  const isAccounts = Boolean(isAdmin || user?.role === 'accounts_admin' || user?.role === 'accounts_staff');

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        activePortal,
        isFirebaseConfigured,
        isAuthenticated: Boolean(user && token),
        isSuperAdmin,
        isAdmin,
        isTeacher,
        isStudent,
        isAccountsAdmin,
        isAccounts,
        login,
        loginWithGoogle,
        setupOwner,
        forgotPassword,
        sendOtp,
        verifyOtp,
        resetPassword,
        sendResetLink,
        resetPasswordWithLink,
        logout,
        switchPortal,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
