import { Loader2 } from 'lucide-react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

export default function ProtectedRoute({ children }) {
  const { isAuthenticated, isInitializing } = useAuth();
  const location = useLocation();

  if (isInitializing) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg-main px-4 text-text-primary">
        <div className="flex items-center gap-2.5 text-sm font-medium text-text-secondary">
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
          Checking your session...
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ authRequired: true, from: location.pathname }}
      />
    );
  }

  return children;
}
