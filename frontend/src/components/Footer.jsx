import { MapPin } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';

export default function Footer() {
  const location = useLocation();
  const navigate = useNavigate();

  const handleSectionLink = (event, hash) => {
    event.preventDefault();

    if (location.pathname !== '/') {
      navigate(`/${hash}`);
      return;
    }

    if (hash === '#top') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const target = document.querySelector(hash);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <footer className="border-t border-border-subtle bg-bg-card">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-8 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-sm">
            <Link
              to="/"
              onClick={(event) => handleSectionLink(event, '#top')}
              className="inline-flex items-center gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-white">
                <MapPin className="h-4 w-4" strokeWidth={2.2} />
              </span>
              <span className="text-base font-bold tracking-tight text-text-primary">
                Find<span className="text-primary">It</span>
              </span>
            </Link>
            <p className="mt-3 text-sm leading-relaxed text-text-secondary">
              A trusted campus platform built to help students report, discover and safely recover
              misplaced belongings.
            </p>
          </div>

          <nav aria-label="Footer navigation" className="flex flex-wrap gap-x-6 gap-y-3 text-sm">
            <a
              href="#top"
              onClick={(event) => handleSectionLink(event, '#top')}
              className="font-medium text-text-secondary transition-colors hover:text-text-primary"
            >
              Home
            </a>
            <a
              href="#features"
              onClick={(event) => handleSectionLink(event, '#features')}
              className="font-medium text-text-secondary transition-colors hover:text-text-primary"
            >
              Features
            </a>
            <a
              href="#how-it-works"
              onClick={(event) => handleSectionLink(event, '#how-it-works')}
              className="font-medium text-text-secondary transition-colors hover:text-text-primary"
            >
              How It Works
            </a>
            <Link
              to="/login"
              className="font-medium text-text-secondary transition-colors hover:text-text-primary"
            >
              Sign In
            </Link>
          </nav>
        </div>

        <div className="mt-8 border-t border-border-subtle pt-6 text-xs text-text-secondary">
          <p>&copy; {new Date().getFullYear()} FindIt. Smart Campus Lost &amp; Found.</p>
        </div>
      </div>
    </footer>
  );
}
