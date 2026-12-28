import { useCallback, useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  Backpack,
  BookOpen,
  CheckCircle2,
  CreditCard,
  FileSearch,
  KeyRound,
  Package,
  RefreshCw,
  Search,
  ShieldCheck,
  Shirt,
  Smartphone,
  Upload,
  Wallet,
  Watch,
  AlertCircle,
} from 'lucide-react';
import { checkApiHealth } from '../services/api.js';

const CATEGORIES = [
  { name: 'Electronics', icon: Smartphone, hint: 'Phones, laptops, earbuds' },
  { name: 'Wallets', icon: Wallet, hint: 'Purses, card holders' },
  { name: 'ID Cards', icon: CreditCard, hint: 'Student & library IDs' },
  { name: 'Keys', icon: KeyRound, hint: 'Room, bike & locker keys' },
  { name: 'Bags', icon: Backpack, hint: 'Backpacks, totes, cases' },
  { name: 'Books', icon: BookOpen, hint: 'Textbooks & notebooks' },
  { name: 'Accessories', icon: Watch, hint: 'Glasses, watches, jewelry' },
  { name: 'Clothing', icon: Shirt, hint: 'Jackets, caps, scarves' },
  { name: 'Other', icon: Package, hint: 'Bottles, umbrellas & more' },
];

const STEPS = [
  {
    number: '01',
    title: 'Report an item',
    description:
      'Share basic details, campus area, date and an optional photo. Keep private proof hidden from public view.',
    icon: Upload,
  },
  {
    number: '02',
    title: 'Discover lost or found belongings',
    description:
      'Search and filter reports manually by category, location, color, date and status.',
    icon: FileSearch,
  },
  {
    number: '03',
    title: 'Verify ownership and recover',
    description:
      'Submit a private ownership claim, get approved by the finder and confirm a safe campus handover.',
    icon: ShieldCheck,
  },
];

const STATS = [
  { label: 'Total Reports', value: '—', note: 'Live count in Phase 2' },
  { label: 'Successfully Returned', value: '—', note: 'Live count in Phase 2' },
  { label: 'Active Reports', value: '—', note: 'Live count in Phase 2' },
];

export default function HomePage() {
  const { showNotice } = useOutletContext();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState('lost');
  const [selectedCategory, setSelectedCategory] = useState(null);
  const [healthState, setHealthState] = useState({
    status: 'loading',
    data: null,
    latencyMs: null,
    error: null,
  });

  const runHealthCheck = useCallback(async (signal) => {
    setHealthState((prev) => ({ ...prev, status: 'loading', error: null }));

    try {
      const result = await checkApiHealth(signal);
      setHealthState({
        status: 'healthy',
        data: result.data,
        latencyMs: result.latencyMs,
        error: null,
      });
    } catch (error) {
      if (error.name === 'CanceledError' || error.code === 'ERR_CANCELED') {
        return;
      }

      setHealthState({
        status: 'error',
        data: null,
        latencyMs: null,
        error:
          error.response?.data?.message ||
          'Unable to reach the Express API. Make sure the backend server is running on port 5000.',
      });
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    runHealthCheck(controller.signal);
    return () => controller.abort();
  }, [runHealthCheck]);

  const handleSearchSubmit = (event) => {
    event.preventDefault();
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      showNotice('Enter an item name or description to prepare a search.');
      return;
    }
    showNotice(
      `Search for "${trimmed}" will query live MongoDB records once item management is added in Phase 4.`
    );
  };

  const handleReportAction = (type) => {
    showNotice(
      `Reporting a ${type} item will be unlocked after authentication (Phase 3) and item management (Phase 4).`
    );
  };

  const handleCategoryClick = (name) => {
    setSelectedCategory(name);
    showNotice(
      `${name} selected. Category filtering against live reports will be enabled in Phase 4.`
    );
  };

  return (
    <div className="divide-y divide-border-subtle">
      {/* Hero section */}
      <section className="mx-auto max-w-6xl px-4 pb-14 pt-10 sm:px-6 sm:pb-20 sm:pt-16 lg:px-8">
        <div className="mx-auto max-w-3xl text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-border-subtle bg-bg-card px-3 py-1 text-xs font-medium text-text-secondary">
            <span
              className={`h-2 w-2 rounded-full ${
                healthState.status === 'healthy'
                  ? 'bg-secondary'
                  : healthState.status === 'loading'
                    ? 'bg-amber-500'
                    : 'bg-rose-500'
              }`}
              aria-hidden="true"
            />
            {healthState.status === 'healthy'
              ? `API connected (${healthState.latencyMs} ms)`
              : healthState.status === 'loading'
                ? 'Checking API connection...'
                : 'API offline'}
          </div>

          <h1 className="mt-5 text-3xl font-bold tracking-tight text-text-primary sm:text-5xl">
            Lost something on campus?
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-text-secondary sm:text-lg">
            Report lost belongings, discover found items and reconnect with what matters.
          </p>

          <form
            onSubmit={handleSearchSubmit}
            className="mx-auto mt-8 flex max-w-xl flex-col gap-2.5 sm:flex-row"
            role="search"
            aria-label="Search campus lost and found items"
          >
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-text-secondary"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search wallets, ID cards, keys, laptops..."
                className="h-12 w-full rounded-xl border border-border-subtle bg-bg-card pl-10 pr-4 text-sm text-text-primary placeholder:text-text-secondary focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>
            <button
              type="submit"
              className="inline-flex h-12 shrink-0 items-center justify-center rounded-xl bg-primary px-6 text-sm font-semibold text-white transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-bg-main"
            >
              Search
            </button>
          </form>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => handleReportAction('lost')}
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-5 text-sm font-semibold text-amber-800 transition-colors hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300 dark:hover:bg-amber-950"
            >
              Report Lost Item
            </button>
            <button
              type="button"
              onClick={() => handleReportAction('found')}
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-5 text-sm font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-950"
            >
              Report Found Item
            </button>
            <a
              href="#recent-reports"
              className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-border-subtle bg-bg-card px-5 text-sm font-semibold text-text-primary transition-colors hover:bg-bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              Explore Items
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        </div>
      </section>

      {/* Categories */}
      <section
        id="categories"
        className="mx-auto max-w-6xl scroll-mt-20 px-4 py-12 sm:px-6 sm:py-16 lg:px-8"
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-text-primary sm:text-2xl">
              Browse by category
            </h2>
            <p className="mt-1 text-sm text-text-secondary">
              Quick shortcuts to common misplaced belongings on campus.
            </p>
          </div>
          {selectedCategory && (
            <button
              type="button"
              onClick={() => setSelectedCategory(null)}
              className="self-start text-xs font-medium text-primary hover:underline sm:self-auto"
            >
              Clear selection ({selectedCategory})
            </button>
          )}
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {CATEGORIES.map(({ name, icon: Icon, hint }) => {
            const isSelected = selectedCategory === name;
            return (
              <button
                key={name}
                type="button"
                onClick={() => handleCategoryClick(name)}
                aria-pressed={isSelected}
                className={`group flex flex-col items-start rounded-xl border p-4 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  isSelected
                    ? 'border-primary bg-primary/5 shadow-xs'
                    : 'border-border-subtle bg-bg-card hover:border-primary/40 hover:shadow-xs'
                }`}
              >
                <span
                  className={`flex h-10 w-10 items-center justify-center rounded-lg transition-colors ${
                    isSelected
                      ? 'bg-primary text-white'
                      : 'bg-bg-muted text-text-primary group-hover:bg-primary/10 group-hover:text-primary'
                  }`}
                >
                  <Icon className="h-5 w-5" />
                </span>
                <span className="mt-3 text-sm font-semibold text-text-primary">{name}</span>
                <span className="mt-0.5 text-xs text-text-secondary">{hint}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Recent reports (honest Phase 1 empty state) */}
      <section
        id="recent-reports"
        className="mx-auto max-w-6xl scroll-mt-20 px-4 py-12 sm:px-6 sm:py-16 lg:px-8"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-text-primary sm:text-2xl">
              Recent reports
            </h2>
            <p className="mt-1 text-sm text-text-secondary">
              Real campus submissions will appear here once MongoDB is connected.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Filter recent reports by type"
            className="inline-flex w-full rounded-xl border border-border-subtle bg-bg-muted p-1 sm:w-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'lost'}
              onClick={() => setActiveTab('lost')}
              className={`flex-1 rounded-lg px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:flex-none ${
                activeTab === 'lost'
                  ? 'bg-bg-card text-text-primary shadow-xs'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              Lost Items
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'found'}
              onClick={() => setActiveTab('found')}
              className={`flex-1 rounded-lg px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:flex-none ${
                activeTab === 'found'
                  ? 'bg-bg-card text-text-primary shadow-xs'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              Found Items
            </button>
          </div>
        </div>

        <div className="mt-6 rounded-2xl border border-dashed border-border-subtle bg-bg-card px-6 py-12 text-center sm:py-16">
          <span
            className={`mx-auto flex h-12 w-12 items-center justify-center rounded-xl ${
              activeTab === 'lost'
                ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
            }`}
          >
            <FileSearch className="h-6 w-6" />
          </span>
          <h3 className="mt-4 text-base font-semibold text-text-primary">
            No {activeTab} item reports yet
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-text-secondary">
            FindIt avoids fake placeholder listings. Actual {activeTab} campus reports will load
            from the Express API and MongoDB Atlas starting in Phase 2 and Phase 4.
          </p>
          <button
            type="button"
            onClick={() => handleReportAction(activeTab)}
            className="mt-6 inline-flex h-10 items-center gap-2 rounded-lg border border-border-subtle bg-bg-main px-4 text-sm font-medium text-text-primary transition-colors hover:bg-bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            Learn how reporting works
          </button>
        </div>
      </section>

      {/* How it works */}
      <section
        id="how-it-works"
        className="mx-auto max-w-6xl scroll-mt-20 px-4 py-12 sm:px-6 sm:py-16 lg:px-8"
      >
        <div className="max-w-xl">
          <h2 className="text-xl font-bold tracking-tight text-text-primary sm:text-2xl">
            How FindIt works
          </h2>
          <p className="mt-1 text-sm text-text-secondary">
            A simple, privacy-first workflow designed for safe campus recovery.
          </p>
        </div>

        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {STEPS.map(({ number, title, description, icon: Icon }) => (
            <article
              key={number}
              className="rounded-xl border border-border-subtle bg-bg-card p-6 transition-shadow hover:shadow-xs"
            >
              <div className="flex items-center justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Icon className="h-5 w-5" />
                </span>
                <span className="text-xs font-semibold tracking-wider text-text-secondary">
                  {number}
                </span>
              </div>
              <h3 className="mt-4 text-base font-semibold text-text-primary">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-text-secondary">{description}</p>
            </article>
          ))}
        </div>
      </section>

      {/* Platform statistics & Live API status */}
      <section
        id="platform-status"
        className="mx-auto max-w-6xl scroll-mt-20 px-4 py-12 sm:px-6 sm:py-16 lg:px-8"
      >
        <div className="grid gap-4 sm:grid-cols-3">
          {STATS.map((stat) => (
            <div
              key={stat.label}
              className="rounded-xl border border-border-subtle bg-bg-card p-5"
            >
              <p className="text-sm font-medium text-text-secondary">{stat.label}</p>
              <p className="mt-2 text-2xl font-bold tracking-tight text-text-primary">
                {stat.value}
              </p>
              <p className="mt-1 text-xs text-text-secondary">{stat.note}</p>
            </div>
          ))}
        </div>

        <div className="mt-6 rounded-xl border border-border-subtle bg-bg-card p-5 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span
                className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
                  healthState.status === 'healthy'
                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : healthState.status === 'loading'
                      ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                      : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                }`}
              >
                {healthState.status === 'healthy' ? (
                  <CheckCircle2 className="h-5 w-5" />
                ) : healthState.status === 'loading' ? (
                  <Activity className="h-5 w-5" />
                ) : (
                  <AlertCircle className="h-5 w-5" />
                )}
              </span>

              <div>
                <h3 className="text-sm font-semibold text-text-primary">
                  Backend API connection &mdash; <code className="text-xs">GET /api/health</code>
                </h3>
                {healthState.status === 'healthy' && healthState.data && (
                  <p className="mt-1 text-sm text-text-secondary">
                    Connected to <span className="font-medium text-text-primary">{healthState.data.service}</span>{' '}
                    ({healthState.data.environment}) &middot; Response time:{' '}
                    <span className="font-medium text-text-primary">{healthState.latencyMs} ms</span>{' '}
                    &middot; Uptime: {healthState.data.uptimeSeconds}s
                  </p>
                )}
                {healthState.status === 'loading' && (
                  <p className="mt-1 text-sm text-text-secondary">
                    Sending health check request to Express backend...
                  </p>
                )}
                {healthState.status === 'error' && (
                  <p className="mt-1 text-sm text-rose-600 dark:text-rose-400">
                    {healthState.error}
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => runHealthCheck()}
              disabled={healthState.status === 'loading'}
              className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-border-subtle bg-bg-main px-4 text-sm font-medium text-text-primary transition-colors hover:bg-bg-muted disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <RefreshCw
                className={`h-4 w-4 ${healthState.status === 'loading' ? 'animate-spin' : ''}`}
              />
              Recheck API
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

