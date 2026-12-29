import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  PackageCheck,
  Plus,
  RefreshCw,
  SearchX,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import ItemCard from '../components/ItemCard.jsx';
import ReportItemModal from '../components/ReportItemModal.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { getApiErrorMessage } from '../services/api.js';
import { fetchDashboardSummary } from '../services/itemService.js';
import { isRequestCanceled } from '../utils/itemConstants.js';

export default function AppHomePage() {
  const { user } = useAuth();
  const displayName = user?.name?.trim() || 'there';

  const [summary, setSummary] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [reportType, setReportType] = useState(null);
  const [successNotice, setSuccessNotice] = useState('');

  const loadSummary = useCallback(async (signal) => {
    setIsLoading(true);
    setErrorMessage('');
    try {
      const response = await fetchDashboardSummary(signal);
      if (!signal?.aborted) {
        setSummary(response.data || null);
      }
    } catch (error) {
      if (isRequestCanceled(error) || signal?.aborted) return;
      setErrorMessage(
        getApiErrorMessage(error, 'Unable to load dashboard summary right now.')
      );
    } finally {
      if (!signal?.aborted) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadSummary(controller.signal);
    return () => controller.abort();
  }, [loadSummary]);

  const counts = summary?.counts || {
    campusOpenLost: 0,
    campusOpenFound: 0,
  };

  return (
    <div className="space-y-6">
      {/* 1. Welcome section */}
      <section className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
          Welcome back, {displayName}
        </h1>
        <p className="max-w-2xl text-sm text-text-secondary sm:text-base">
          Lost something or found an item? Let&apos;s help reconnect it with its owner.
        </p>
      </section>

      {successNotice && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{successNotice}</span>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {errorMessage}
          </span>
          <button
            type="button"
            onClick={() => void loadSummary()}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-300 bg-white px-3 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-200"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* 2. Prominent quick action cards */}
      <section aria-label="Quick actions" className="grid gap-4 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => setReportType('lost')}
          className="group flex items-center justify-between gap-4 rounded-2xl border border-amber-200 bg-amber-50/70 p-5 text-left transition-all hover:border-amber-400 hover:bg-amber-50 hover:shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 dark:border-amber-900/60 dark:bg-amber-950/30 dark:hover:border-amber-700 dark:hover:bg-amber-950/50"
        >
          <div className="flex items-center gap-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-amber-600 text-white shadow-xs transition-transform group-hover:scale-105">
              <Plus className="h-6 w-6" strokeWidth={2.4} />
            </span>
            <div>
              <h2 className="text-base font-semibold text-text-primary">Report Lost Item</h2>
              <p className="mt-0.5 text-xs text-text-secondary">
                Share details so someone can help return it.
              </p>
            </div>
          </div>
          <ArrowRight className="h-5 w-5 shrink-0 text-amber-700 transition-transform group-hover:translate-x-0.5 dark:text-amber-400" />
        </button>

        <button
          type="button"
          onClick={() => setReportType('found')}
          className="group flex items-center justify-between gap-4 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 text-left transition-all hover:border-emerald-400 hover:bg-emerald-50 hover:shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:hover:border-emerald-700 dark:hover:bg-emerald-950/50"
        >
          <div className="flex items-center gap-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs transition-transform group-hover:scale-105">
              <Plus className="h-6 w-6" strokeWidth={2.4} />
            </span>
            <div>
              <h2 className="text-base font-semibold text-text-primary">Report Found Item</h2>
              <p className="mt-0.5 text-xs text-text-secondary">
                Post a photo to help the owner recognize it.
              </p>
            </div>
          </div>
          <ArrowRight className="h-5 w-5 shrink-0 text-emerald-700 transition-transform group-hover:translate-x-0.5 dark:text-emerald-400" />
        </button>
      </section>

      {/* 3. Clickable campus statistics (open items only) */}
      <section aria-label="Campus statistics" className="grid gap-4 sm:grid-cols-2">
        <Link
          to="/app/lost"
          className="group flex items-center justify-between rounded-2xl border border-border-subtle bg-bg-card p-5 transition-all hover:border-amber-400/70 hover:shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <div>
            <p className="text-xs font-medium text-text-secondary">Campus Lost Items</p>
            <p className="mt-1.5 text-3xl font-bold tracking-tight text-text-primary">
              {isLoading ? '…' : counts.campusOpenLost}
            </p>
            <p className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-amber-700 group-hover:underline dark:text-amber-400">
              Browse lost reports <ArrowRight className="h-3 w-3" />
            </p>
          </div>
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
            <SearchX className="h-5 w-5" />
          </span>
        </Link>

        <Link
          to="/app/found"
          className="group flex items-center justify-between rounded-2xl border border-border-subtle bg-bg-card p-5 transition-all hover:border-emerald-400/70 hover:shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <div>
            <p className="text-xs font-medium text-text-secondary">Campus Found Items</p>
            <p className="mt-1.5 text-3xl font-bold tracking-tight text-text-primary">
              {isLoading ? '…' : counts.campusOpenFound}
            </p>
            <p className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-emerald-700 group-hover:underline dark:text-emerald-400">
              Browse found reports <ArrowRight className="h-3 w-3" />
            </p>
          </div>
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
            <PackageCheck className="h-5 w-5" />
          </span>
        </Link>
      </section>

      {/* 4. Recently reported items */}
      <section className="space-y-4 pt-1">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-text-primary">Recent Lost Items</h2>
          <Link
            to="/app/lost"
            className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
          >
            View All <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="overflow-hidden rounded-2xl border border-border-subtle bg-bg-card"
              >
                <div className="aspect-[4/3] animate-pulse bg-bg-muted" />
                <div className="space-y-2 p-4">
                  <div className="h-3 w-16 animate-pulse rounded bg-bg-muted" />
                  <div className="h-4 w-3/4 animate-pulse rounded bg-bg-muted" />
                </div>
              </div>
            ))}
          </div>
        ) : (summary?.recentLost?.length || 0) === 0 ? (
          <p className="rounded-2xl border border-dashed border-border-subtle bg-bg-card px-5 py-8 text-center text-sm text-text-secondary">
            No open lost item reports yet.
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {(summary?.recentLost || []).map((item) => (
              <ItemCard key={item.id} item={item} linkState={{ fromList: '/app' }} />
            ))}
          </div>
        )}
      </section>

      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-text-primary">Recent Found Items</h2>
          <Link
            to="/app/found"
            className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
          >
            View All <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="overflow-hidden rounded-2xl border border-border-subtle bg-bg-card"
              >
                <div className="aspect-[4/3] animate-pulse bg-bg-muted" />
                <div className="space-y-2 p-4">
                  <div className="h-3 w-16 animate-pulse rounded bg-bg-muted" />
                  <div className="h-4 w-3/4 animate-pulse rounded bg-bg-muted" />
                </div>
              </div>
            ))}
          </div>
        ) : (summary?.recentFound?.length || 0) === 0 ? (
          <p className="rounded-2xl border border-dashed border-border-subtle bg-bg-card px-5 py-8 text-center text-sm text-text-secondary">
            No open found item reports yet.
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {(summary?.recentFound || []).map((item) => (
              <ItemCard key={item.id} item={item} linkState={{ fromList: '/app' }} />
            ))}
          </div>
        )}
      </section>

      {reportType && (
        <ReportItemModal
          isOpen
          reportType={reportType}
          onClose={() => setReportType(null)}
          onSuccess={(_item, msg) => {
            setReportType(null);
            setSuccessNotice(msg);
            void loadSummary();
          }}
        />
      )}
    </div>
  );
}
