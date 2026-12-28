import { useCallback, useEffect, useState } from 'react';
import { Info, X } from 'lucide-react';
import { Outlet } from 'react-router-dom';
import Navbar from '../components/Navbar.jsx';
import MobileBottomNav from '../components/MobileBottomNav.jsx';
import Footer from '../components/Footer.jsx';

export default function AppLayout() {
  const [notice, setNotice] = useState('');

  const showNotice = useCallback((message) => {
    setNotice(message);
  }, []);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(''), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const handleReportClick = useCallback(() => {
    showNotice(
      'Item reporting and user accounts are scheduled for Phases 3 and 4. Phase 1 focuses on the foundation, API health check and responsive UI.'
    );
  }, [showNotice]);

  return (
    <div id="top" className="flex min-h-screen flex-col bg-bg-main text-text-primary">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>

      <Navbar onReportClick={handleReportClick} />

      <main id="main-content" className="flex-1 pb-24 md:pb-0">
        <Outlet context={{ showNotice }} />
      </main>

      <div className="pb-20 md:pb-0">
        <Footer />
      </div>

      <MobileBottomNav onReportClick={handleReportClick} />

      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="fixed inset-x-4 bottom-24 z-50 mx-auto max-w-md rounded-xl border border-border-subtle bg-bg-card p-3.5 shadow-lg md:bottom-6 md:left-auto md:right-6"
        >
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Info className="h-3.5 w-3.5" />
            </span>
            <p className="flex-1 text-sm leading-snug text-text-primary">{notice}</p>
            <button
              type="button"
              onClick={() => setNotice('')}
              aria-label="Dismiss notification"
              className="rounded-md p-1 text-text-secondary transition-colors hover:bg-bg-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

