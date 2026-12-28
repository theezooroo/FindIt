import { MapPin } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function Footer() {
  return (
    <footer className="border-t border-border-subtle bg-bg-card">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <Link to="/" className="inline-flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-white">
                <MapPin className="h-4 w-4" strokeWidth={2.2} />
              </span>
              <span className="text-base font-bold tracking-tight text-text-primary">
                Find<span className="text-primary">It</span>
              </span>
            </Link>
            <p className="mt-3 max-w-xs text-sm leading-relaxed text-text-secondary">
              Lost something? Let&apos;s find it. A trusted campus platform for reporting,
              discovering and safely returning misplaced belongings.
            </p>
          </div>

          <div>
            <h2 className="text-sm font-semibold text-text-primary">Navigation</h2>
            <ul className="mt-3 space-y-2 text-sm text-text-secondary">
              <li>
                <a href="#categories" className="transition-colors hover:text-text-primary">
                  Categories
                </a>
              </li>
              <li>
                <a href="#recent-reports" className="transition-colors hover:text-text-primary">
                  Recent Reports
                </a>
              </li>
              <li>
                <a href="#how-it-works" className="transition-colors hover:text-text-primary">
                  How It Works
                </a>
              </li>
              <li>
                <a href="#platform-status" className="transition-colors hover:text-text-primary">
                  System Status
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h2 className="text-sm font-semibold text-text-primary">Privacy &amp; Safety</h2>
            <p className="mt-3 text-sm leading-relaxed text-text-secondary">
              FindIt never publishes private verification details, personal emails or phone numbers.
              Always confirm handovers at safe public campus locations or campus security desks.
            </p>
          </div>
        </div>

        <div className="mt-8 flex flex-col items-start justify-between gap-2 border-t border-border-subtle pt-6 text-xs text-text-secondary sm:flex-row sm:items-center">
          <p>&copy; {new Date().getFullYear()} FindIt. Built for campus communities.</p>
          <p>Phase 1 &mdash; Foundation &amp; Design System</p>
        </div>
      </div>
    </footer>
  );
}

