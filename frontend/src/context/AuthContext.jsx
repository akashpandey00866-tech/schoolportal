import { clearAdmissionDraft } from '../services/admissionDraft.mjs';
import { clearDayDraft } from '../attendance/utils/dayDraft.mjs';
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
import { queryClient } from '../queryClient.mjs';
import { firebaseAuth, isFirebaseConfigured } from '../config/firebase';
import { getAllowedPortals, getDefaultPortalForUser } from '../components/erp/portalRoutes';

const AuthContext = createContext();

function resolveDefaultPortal(user) {
  return getDefaultPortalForUser(user) || 'student';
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
    case 'auth/unauthorized-domain':
      return 'Google sign-in is not enabled for this website address. Contact the school administrator.';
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

async function resolveBackendFirebaseMode() {
  try {
    const res = await api.get('/health', { validateStatus: () => true });
    const mode = res.data?.services?.firebase?.mode;
    if (mode === 'firebase_admin') return 'firebase_admin';
    if (mode === 'jwt_fallback') return 'jwt_fallback';
    return 'unknown';
  } catch {
    return 'unknown';
  }
}

export function AuthProvider({ children }) {
  const googlePending = React.useRef(false);
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  useEffect(()=>{
    const challenge=()=>setUser(prev=>prev && {...prev,requiresAdminFactor:true});
    window.addEventListener('admin-factor-required',challenge);
    return ()=>window.removeEventListener('admin-factor-required',challenge);
  },[]);
  const [token, setToken] = useState(() => localStorage.getItem('token') || null);
  const [loading, setLoading] = useState(true);
  const [activePortal, setActivePortal] = useState(() => {
    return localStorage.getItem('active_portal') || 'admin';
  });

  // Sync Firebase ID token refreshes automatically when Firebase Auth is active
  useEffect(() => {
    if (!isFirebaseConfigured || !firebaseAuth) return undefined;

    const unsubscribe = onIdTokenChanged(firebaseAuth, async (fbUser) => {
      if (fbUser && !googlePending.current) {
        const freshToken = await fbUser.getIdToken();
        if (googlePending.current || firebaseAuth.currentUser?.uid !== fbUser.uid) return;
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
            const allowed = getAllowedPortals(res.data.user);
            const nextPortal =
              savedPortal && allowed.includes(savedPortal)
                ? savedPortal
                : defaultPortal;
            setActivePortal(nextPortal);
            localStorage.setItem('active_portal', nextPortal);
          }
        } catch (err) {
          const status = err?.response?.status;
          const errorCode = err?.response?.data?.errorCode;
          const sessionRejected =
            status === 401 ||
            status === 403 ||
            errorCode === 'AUTH_TOKEN_INVALID' ||
            errorCode === 'AUTH_TOKEN_MISSING' ||
            errorCode === 'USER_NOT_PROVISIONED';

          if (sessionRejected) {
            if(cancelled || (localStorage.getItem('token') && currentToken!==localStorage.getItem('token'))) return;
            // The API client handles expired credentials.
            if (!cancelled) {
              await clearSessionState(true);
            }
          } else {
            // A transient network/server failure must not sign the user out.
            // Keep the cached session and let the next request retry.
            // Shared diagnostics omit response bodies and credentials.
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

  const clearSessionState = async (expired=false) => {
    if(!expired) {clearDayDraft(); clearAdmissionDraft();}
    localStorage.removeItem('portal.lastActivity.'+(user?.id || user?.uid || user?._id));
    await queryClient.cancelQueries();
    queryClient.clear();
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

    const loginWithBackend = async () => {
      // Local JWT backend login. Also used when the browser has Firebase Web
      // config but the backend is running in local JWT mode.
      try {
        const res = await api.post('/auth/login', { identifier: cleanIdentifier, password });
        if (res.data.success) {
          // Never keep a previous session's identity around after a fresh sign-in.
          localStorage.removeItem('user');
          const { token: receivedToken, user: receivedUser } = res.data;
          queryClient.clear();
          setToken(receivedToken);
          setUser(receivedUser);
          localStorage.setItem('token', receivedToken);
          localStorage.setItem('user', JSON.stringify(receivedUser));

          const initialPortal = resolveDefaultPortal(receivedUser);
          setActivePortal(initialPortal);
          localStorage.setItem('active_portal', initialPortal);
          return { success: true, user: receivedUser, initialPortal };
        }
        await clearSessionState();
        return {
          success: false,
          message: res.data?.message || 'Login failed.',
          errorCode: res.data?.errorCode,
          needsSetup: Boolean(res.data?.needsSetup),
        };
      } catch (err) {
        // Clear any stale token so the next attempt starts clean.
        await clearSessionState();
        const status = err?.response?.status;
        const message =
          err?.response?.data?.message ||
          (status ? 'Login failed. Please check your credentials.' : 'Unable to reach the server. Please try again.');
        return {
          success: false,
          message,
          errorCode: err?.response?.data?.errorCode,
          needsSetup: Boolean(err?.response?.data?.needsSetup),
        };
      }
    };

    const backendFirebaseMode = await resolveBackendFirebaseMode();
    const useFirebaseClient =
      isFirebaseConfigured && firebaseAuth && backendFirebaseMode !== 'jwt_fallback';

    let firebaseFailure = null;
    if (useFirebaseClient) {
      try {
        // Resolve email from enrollment number if needed
        let emailToSignIn = cleanIdentifier;
        if (!cleanIdentifier.includes('@')) {
          const resolveRes = await api.post('/auth/resolve-identifier', { identifier: cleanIdentifier });
          if (!resolveRes.data?.success || !resolveRes.data?.data?.email) {
            await clearSessionState();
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
          queryClient.clear();
          setToken(idToken);
          setUser(receivedUser);
          localStorage.setItem('user', JSON.stringify(receivedUser));
          const initialPortal = resolveDefaultPortal(receivedUser);
          setActivePortal(initialPortal);
          localStorage.setItem('active_portal', initialPortal);
          return { success: true, user: receivedUser, initialPortal };
        }

        firebaseFailure = {
          success: false,
          message: sessionRes.data?.message || 'Session exchange failed.',
          errorCode: sessionRes.data?.errorCode,
        };
        await clearSessionState();
        if (backendFirebaseMode === 'firebase_admin' || firebaseFailure.errorCode === 'LOGIN_LIMIT_REACHED') {
          return firebaseFailure;
        }
      } catch (err) {
        // Never leave a Firebase session alive after a failed portal exchange.
        await clearSessionState();
        firebaseFailure = {
          success: false,
          message: friendlyFirebaseAuthError(err),
          errorCode: err?.response?.data?.errorCode,
        };
        if (backendFirebaseMode === 'firebase_admin') {
          return firebaseFailure;
        }
      }
    }

    // Backend JWT fallback when Firebase client auth is unavailable or when the
    // backend runs in local JWT mode despite frontend Firebase Web config.
    const backendResult = await loginWithBackend();
    if (firebaseFailure && backendResult.errorCode === 'FIREBASE_AUTH_REQUIRED') {
      return firebaseFailure;
    }
    return backendResult;
  };

  const loginWithGoogle = async () => {
    if (!isFirebaseConfigured || !firebaseAuth) {
      return {
        success: false,
        message: 'Google Sign-In requires Firebase Authentication to be configured.',
      };
    }

    try {
      googlePending.current = true;
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });

      const cred = await signInWithPopup(firebaseAuth, provider);
      const idToken = await cred.user.getIdToken();

      const sessionRes = await api.post(
        '/auth/session',
        {},
        { headers: { Authorization: `Bearer ${idToken}` } }
      );
      if (sessionRes.data?.success && sessionRes.data?.user) {
        const receivedUser = sessionRes.data.user;
        queryClient.clear();
        localStorage.setItem('token',idToken);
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
      if (err?.code === 'auth/operation-not-allowed') {
        return { success:false, errorCode:'GOOGLE_PROVIDER_DISABLED',
          message:'Google sign-in is disabled for this school. Use your school password or contact the administrator.' };
      }
      return { success: false, message: friendlyFirebaseAuthError(err), errorCode: err?.response?.data?.errorCode };
    } finally {
      googlePending.current = false;
    }
  };

  const setupOwner = async ({ email, password, name }) => {
    const res = await api.post('/auth/setup-owner', { email, password, name });
    if (res.data.success) {
      if (res.data.requiresFirebaseSignIn && isFirebaseConfigured && firebaseAuth) {
        return login(email, password);
      }
      const { token: receivedToken, user: receivedUser } = res.data;
      queryClient.clear();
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

  const logout = async (reason) => {
    try {
      if (token) {
        await api.post('/auth/logout').catch(() => {});
      }
    } finally {
      await clearSessionState(reason==='idle');
    }
  };

  // Count deliberate interactions, not background tabs or dashboard polling.
  useEffect(()=>{
    if (!user || !token) return;
    let lastAction = Date.now(), lastSent = 0;
    const activityKey='portal.lastActivity.'+(user.id || user.uid || user._id);
    const share=()=>{try {localStorage.setItem(activityKey,String(lastAction));} catch { /* private browsing */ }};
    const touch = e=>{ if (e.isTrusted && !document.hidden) lastAction = Date.now(); };
    const events = ['pointerdown','keydown','touchstart','wheel'];
    for (const name of events) window.addEventListener(name,touch,{passive:true});
    const timer = setInterval(()=>{
      if (lastAction>lastSent) share();
      let latest=lastAction;
      try {latest=Math.max(latest,Number(localStorage.getItem(activityKey)) || 0);} catch { /* private browsing */ }
      if (Date.now()-latest >= 30*60000) {
        clearInterval(timer);
        logout('idle');
        return;
      }
      if (user.requiresAdminFactor || !navigator.onLine || document.hidden || lastAction<=lastSent) return;
      lastSent=lastAction;
      api.get('/auth/heartbeat',{timeout:10000}).catch(()=>{lastSent=0;});
    },60000);
    return ()=>{
      clearInterval(timer);
      for(const name of events) window.removeEventListener(name,touch);
    };
  },[user?.id,user?.uid,user?.requiresAdminFactor,Boolean(token)]);

  const switchPortal = (portalName) => {
    if (!getAllowedPortals(user).includes(portalName)) return false;
    setActivePortal(portalName);
    localStorage.setItem('active_portal', portalName);
    return true;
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
