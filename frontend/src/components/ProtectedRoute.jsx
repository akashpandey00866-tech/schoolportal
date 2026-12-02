import React from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function getHomePathForUser(user) {
  if (!user) return '/login';
  if (user.isOwner || user.role === 'super_admin' || user.role === 'admin') return '/admin';
  if (user.role === 'accounts_admin' || user.role === 'accounts_staff') return '/accounts';
  if (user.role === 'teacher') return '/teacher';
  return '/student';
}

export default function ProtectedRoute({ allowedRoles = null, children }) {
  const { user, isAuthenticated, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-[40vh] flex items-center justify-center text-slate-500">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div>
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !user.isOwner && user.role !== 'super_admin') {
    if (!allowedRoles.includes(user.role)) {
      return <Navigate to={getHomePathForUser(user)} replace />;
    }
  }

  return children || <Outlet />;
}
