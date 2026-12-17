import React from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { getHomePathForUser, hasAllowedRole } from './erp/portalRoutes';

export { getHomePathForUser };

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

  if (!hasAllowedRole(user, allowedRoles)) {
    return <Navigate to={getHomePathForUser(user)} replace />;
  }

  return children || <Outlet />;
}
