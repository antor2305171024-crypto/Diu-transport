import { Navigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import Index from '@/pages/Index';
import { getDefaultRouteForRole } from '@/lib/authRouting';

const RootRoute = () => {
  const { user, role, loading } = useAuth();

  if (loading || (user && role === null)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }

  if (!user) {
    return <Index />;
  }

  return <Navigate to={getDefaultRouteForRole(role ?? 'student')} replace />;
};

export default RootRoute;