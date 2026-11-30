import React from 'react';
import { Navigate } from 'react-router-dom';
import { defaultRouteForRole, useAuth } from '../auth/AuthContext';
import { UserRole } from '../types/spec';

interface RoleRouteProps {
  allowedRoles: UserRole[];
  children: React.ReactElement;
}

export const RoleRoute: React.FC<RoleRouteProps> = ({ allowedRoles, children }) => {
  const { user } = useAuth();

  if (!user) {
    return <Navigate to="/login" replace />;
  }
  if (!allowedRoles.includes(user.role)) {
    return <Navigate to={defaultRouteForRole(user.role)} replace />;
  }
  return children;
};
