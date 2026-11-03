import React, { createContext, useContext, useState, useEffect } from 'react';
import api from '../services/api';

const AuthContext = createContext();

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem('user');
    return saved ? JSON.parse(saved) : null;
  });
  const [token, setToken] = useState(() => localStorage.getItem('token') || null);
  const [loading, setLoading] = useState(true);
  const [activePortal, setActivePortal] = useState(() => {
    return localStorage.getItem('active_portal') || 'admin';
  });

  // Verify authentication on mount
  useEffect(() => {
    async function loadUser() {
      if (token) {
        try {
          const res = await api.get('/auth/me');
          if (res.data.success && res.data.user) {
            setUser(res.data.user);
            localStorage.setItem('user', JSON.stringify(res.data.user));

            // Default active portal based on role if not set or invalid
            const defaultPortal = res.data.user.isOwner || res.data.user.role === 'super_admin'
              ? 'admin'
              : (res.data.user.role === 'teacher' ? 'teacher' : 'student');
            
            const currentPortal = localStorage.getItem('active_portal') || defaultPortal;
            setActivePortal(currentPortal);
          }
        } catch (err) {
          console.warn('[AuthContext] Session expired or invalid:', err.message);
          logout();
        }
      }
      setLoading(false);
    }
    loadUser();
  }, [token]);

  const login = async (identifier, password) => {
    const res = await api.post('/auth/login', { identifier, password });
    if (res.data.success) {
      const { token: receivedToken, user: receivedUser } = res.data;
      setToken(receivedToken);
      setUser(receivedUser);
      localStorage.setItem('token', receivedToken);
      localStorage.setItem('user', JSON.stringify(receivedUser));

      // Determine initial portal
      let initialPortal = 'student';
      if (receivedUser.isOwner || receivedUser.role === 'super_admin' || receivedUser.role === 'admin') {
        initialPortal = 'admin';
      } else if (receivedUser.role === 'teacher') {
        initialPortal = 'teacher';
      }
      setActivePortal(initialPortal);
      localStorage.setItem('active_portal', initialPortal);
      return { success: true, user: receivedUser, initialPortal };
    }
    return { success: false, message: res.data.message };
  };

  const setupOwner = async ({ email, password, name }) => {
    const res = await api.post('/auth/setup-owner', { email, password, name });
    if (res.data.success) {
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

  const logout = async () => {
    try {
      if (token) {
        await api.post('/auth/logout').catch(() => {});
      }
    } finally {
      setUser(null);
      setToken(null);
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      localStorage.removeItem('active_portal');
    }
  };

  const switchPortal = (portalName) => {
    // Only authorized users (super_admin / owner) can switch to any portal
    if (user?.isOwner || user?.role === 'super_admin') {
      setActivePortal(portalName);
      localStorage.setItem('active_portal', portalName);
      return;
    }
    // Check if user has permission in portalAccess
    if (user?.portalAccess?.includes(portalName)) {
      setActivePortal(portalName);
      localStorage.setItem('active_portal', portalName);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        activePortal,
        isAuthenticated: Boolean(user && token),
        isSuperAdmin: Boolean(user?.isOwner || user?.role === 'super_admin'),
        isAdmin: Boolean(user?.isOwner || user?.role === 'super_admin' || user?.role === 'admin'),
        isTeacher: Boolean(user?.role === 'teacher'),
        isStudent: Boolean(user?.role === 'student'),
        login,
        setupOwner,
        logout,
        switchPortal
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
