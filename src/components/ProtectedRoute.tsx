import { Navigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import type { AppRole } from '@/lib/types';
import { ReactNode } from 'react';
import { getDefaultRouteForRole } from '@/lib/authRouting';

interface ProtectedRouteProps {
  children: ReactNode;
  requiredRole?: AppRole;
}

const ProtectedRoute = ({ children, requiredRole }: ProtectedRouteProps) => {
  const { user, role, hasPassword, loading } = useAuth();

  if (loading || (user && requiredRole && role === null)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }

  if (!user) {
    const loginPath = requiredRole === 'driver' ? '/login?role=driver' : '/login';
    return <Navigate to={loginPath} replace />;
  }

  // If user hasn't set password yet, redirect to set-password (except if already on that page)
  if (hasPassword === false && requiredRole) {
    return <Navigate to="/set-password" replace />;
  }

  if (requiredRole && role !== requiredRole && role !== 'admin' && role !== 'super_admin') {
    return <Navigate to={getDefaultRouteForRole(role ?? 'student')} replace />;
  }

  return <>{children}</>;
};

export default ProtectedRoute;
