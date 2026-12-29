import { MapPin } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

export default function Footer() {
  const { isAuthenticated } = useAuth();

  return (
    <footer className="border-t border-border-subtle/70">
      <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 py-6 sm:flex-row sm:items-center sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <Link
            to="/"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="inline-flex items-center gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-white">
              <MapPin className="h-3.5 w-3.5" strokeWidth={2.2} />
            </span>
            <span className="text-sm font-bold tracking-tight text-text-primary">
              Find<span className="text-primary">It</span>
            </span>
          </Link>
          <span className="text-xs text-text-secondary">
            &copy; {new Date().getFullYear()} FindIt
          </span>
        </div>

        <nav aria-label="Footer navigation" className="flex items-center gap-5 text-xs font-medium text-text-secondary">
          {isAuthenticated ? (
            <Link to="/app" className="transition-colors hover:text-text-primary">
              Dashboard
            </Link>
          ) : (
            <>
              <Link to="/login" className="transition-colors hover:text-text-primary">
                Sign In
              </Link>
              <Link to="/register" className="transition-colors hover:text-text-primary">
                Get Started
              </Link>
            </>
          )}
        </nav>
      </div>
    </footer>
  );
}
