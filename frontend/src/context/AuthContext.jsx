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

  const loginWithGoogle = async () => {
    if (!isFirebaseConfigured || !firebaseAuth) {
      return {
        success: false,
        message: 'Google Sign-In requires Firebase Authentication to be configured.',
      };
    }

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
  };

  const forgotPassword = async (email) => {
    const cleanEmail = String(email || '').toLowerCase().trim();
    if (isFirebaseConfigured && firebaseAuth) {
      await sendPasswordResetEmail(firebaseAuth, cleanEmail);
      await api.post('/auth/forgot-password', { email: cleanEmail }).catch(() => {});
      return {
        success: true,
        message: 'Password reset email sent. Please check your inbox.',
      };
    }
    const res = await api.post('/auth/forgot-password', { email: cleanEmail });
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
