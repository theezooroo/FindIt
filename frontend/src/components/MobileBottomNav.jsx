import { Compass, Grid2X2, Home, Plus, ShieldCheck } from 'lucide-react';

export default function MobileBottomNav({ onReportClick }) {
  return (
    <nav
      aria-label="Mobile navigation"
      className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-border-subtle bg-bg-card/95 backdrop-blur-sm md:hidden"
    >
      <div className="mx-auto grid max-w-md grid-cols-5 items-center px-2 pt-1.5">
        <a
          href="#top"
          className="flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-lg text-[11px] font-medium text-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Home className="h-5 w-5" />
          <span>Home</span>
        </a>

        <a
          href="#recent-reports"
          className="flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-lg text-[11px] font-medium text-text-secondary transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Compass className="h-5 w-5" />
          <span>Explore</span>
        </a>

        <button
          type="button"
          onClick={onReportClick}
          aria-label="Report an item"
          className="flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-lg text-[11px] font-medium text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <span className="-mt-4 flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-white shadow-sm transition-colors hover:bg-primary-hover">
            <Plus className="h-5 w-5" strokeWidth={2.4} />
          </span>
          <span className="mt-0.5">Report</span>
        </button>

        <a
          href="#categories"
          className="flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-lg text-[11px] font-medium text-text-secondary transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Grid2X2 className="h-5 w-5" />
          <span>Categories</span>
        </a>

        <a
          href="#platform-status"
          className="flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-lg text-[11px] font-medium text-text-secondary transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <ShieldCheck className="h-5 w-5" />
          <span>Status</span>
        </a>
      </div>
    </nav>
  );
}

