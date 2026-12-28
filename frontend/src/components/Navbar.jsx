import { MapPin, Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import ThemeToggle from './ThemeToggle.jsx';

const navLinks = [
  { label: 'Explore', href: '#recent-reports' },
  { label: 'Categories', href: '#categories' },
  { label: 'How It Works', href: '#how-it-works' },
  { label: 'Status', href: '#platform-status' },
];

export default function Navbar({ onReportClick }) {
  return (
    <header className="sticky top-0 z-40 border-b border-border-subtle bg-bg-card/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link
          to="/"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="flex shrink-0 items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-bg-card"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-white shadow-xs">
            <MapPin className="h-5 w-5" strokeWidth={2.2} />
          </span>
          <span className="text-lg font-bold tracking-tight text-text-primary">
            Find<span className="text-primary">It</span>
          </span>
        </Link>

        <nav aria-label="Primary navigation" className="hidden items-center gap-1 md:flex">
          {navLinks.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="rounded-lg px-3 py-2 text-sm font-medium text-text-secondary transition-colors hover:bg-bg-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <ThemeToggle />
          <button
            type="button"
            onClick={onReportClick}
            className="hidden items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-bg-card sm:inline-flex"
          >
            <Plus className="h-4 w-4" strokeWidth={2.4} />
            Report Item
          </button>
        </div>
      </div>
    </header>
  );
}

