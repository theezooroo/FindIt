import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  PackageCheck,
  Plus,
  RefreshCw,
  Search,
  SearchX,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { getApiErrorMessage } from '../services/api.js';
import { fetchItems } from '../services/itemService.js';
import { ITEM_CATEGORIES, isRequestCanceled } from '../utils/itemConstants.js';
import ItemCard from './ItemCard.jsx';
import ReportItemModal from './ReportItemModal.jsx';

const PAGE_SIZE = 12;

function useDebouncedValue(value, delayMs = 400) {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(id);
  }, [value, delayMs]);

  return debounced;
}

export default function ItemDiscoveryView({ itemType, title, description }) {
  const isLost = itemType === 'lost';
  const [searchParams, setSearchParams] = useSearchParams();
  const routeLocation = useLocation();

  const [searchInput, setSearchInput] = useState(searchParams.get('q') || '');
  const [locationInput, setLocationInput] = useState(searchParams.get('location') || '');
  const [category, setCategory] = useState(searchParams.get('category') || '');
  const [fromDate, setFromDate] = useState(searchParams.get('fromDate') || '');
  const [toDate, setToDate] = useState(searchParams.get('toDate') || '');
  const [sort, setSort] = useState(searchParams.get('sort') === 'oldest' ? 'oldest' : 'newest');
  const [page, setPage] = useState(() => {
    const parsed = Number.parseInt(searchParams.get('page') || '1', 10);
    return Number.isNaN(parsed) || parsed < 1 ? 1 : parsed;
  });
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({
    currentPage: 1,
    pageSize: PAGE_SIZE,
    totalItems: 0,
    totalPages: 1,
    hasNextPage: false,
    hasPrevPage: false,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');

  const debouncedSearch = useDebouncedValue(searchInput.trim(), 400);
  const debouncedLocation = useDebouncedValue(locationInput.trim(), 400);
  const abortRef = useRef(null);

  const dateRangeInvalid = Boolean(fromDate && toDate && fromDate > toDate);
  const hasActiveFilters = Boolean(
    debouncedSearch || debouncedLocation || category || fromDate || toDate || sort !== 'newest'
  );

  // Sync URL query params cleanly so filtered pages survive refresh and back navigation.
  useEffect(() => {
    const next = new URLSearchParams();
    if (debouncedSearch) next.set('q', debouncedSearch);
    if (debouncedLocation) next.set('location', debouncedLocation);
    if (category) next.set('category', category);
    if (fromDate) next.set('fromDate', fromDate);
    if (toDate) next.set('toDate', toDate);
    if (sort !== 'newest') next.set('sort', sort);
    if (page > 1) next.set('page', String(page));
    setSearchParams(next, { replace: true });
  }, [debouncedSearch, debouncedLocation, category, fromDate, toDate, sort, page, setSearchParams]);

  // Reset page to 1 whenever any filter changes (skipping initial mount).
  const isFirstFilterRun = useRef(true);
  useEffect(() => {
    if (isFirstFilterRun.current) {
      isFirstFilterRun.current = false;
      return;
    }
    setPage(1);
  }, [debouncedSearch, debouncedLocation, category, fromDate, toDate, sort]);

  const loadItems = useCallback(async () => {
    if (dateRangeInvalid) {
      setErrorMessage('From date cannot be later than To date.');
      setIsLoading(false);
      return;
    }

    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setErrorMessage('');

    const params = {
      type: itemType,
      page,
      limit: PAGE_SIZE,
      sort,
    };
    if (debouncedSearch) params.q = debouncedSearch;
    if (debouncedLocation) params.location = debouncedLocation;
    if (category) params.category = category;
    if (fromDate) params.fromDate = fromDate;
    if (toDate) params.toDate = toDate;

    try {
      const response = await fetchItems(params, controller.signal);
      if (controller.signal.aborted) return;

      const data = response.data || {};
      const nextPagination = data.pagination || pagination;
      if (nextPagination.totalItems > 0 && page > nextPagination.totalPages) {
        setPage(nextPagination.totalPages);
        return;
      }

      setItems(data.items || []);
      setPagination(nextPagination);
    } catch (error) {
      if (isRequestCanceled(error) || controller.signal.aborted) {
        return;
      }
      setErrorMessage(
        getApiErrorMessage(error, 'Unable to load reports right now. Please try again.')
      );
    } finally {
      if (!controller.signal.aborted) {
        setIsLoading(false);
      }
    }
  }, [
    itemType,
    page,
    sort,
    debouncedSearch,
    debouncedLocation,
    category,
    fromDate,
    toDate,
    dateRangeInvalid,
    reloadTick,
  ]);

  useEffect(() => {
    void loadItems();
    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
    };
  }, [loadItems]);

  const handleClearFilters = () => {
    setSearchInput('');
    setLocationInput('');
    setCategory('');
    setFromDate('');
    setToDate('');
    setSort('newest');
    setPage(1);
    setErrorMessage('');
  };

  const pageNumbers = useMemo(() => {
    const total = pagination.totalPages;
    const current = pagination.currentPage;
    const pages = [];
    for (let i = Math.max(1, current - 2); i <= Math.min(total, current + 2); i += 1) {
      pages.push(i);
    }
    return pages;
  }, [pagination.totalPages, pagination.currentPage]);

  const linkState = useMemo(
    () => ({ fromList: `${routeLocation.pathname}${routeLocation.search}` }),
    [routeLocation.pathname, routeLocation.search]
  );

  const EmptyIcon = isLost ? SearchX : PackageCheck;

  return (
    <div className="space-y-6">
      {/* Header row */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text-primary">{title}</h1>
          <p className="mt-1 text-sm text-text-secondary">{description}</p>
        </div>

        <button
          type="button"
          onClick={() => setReportModalOpen(true)}
          className={`inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold text-white shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-bg-main ${
            isLost
              ? 'bg-amber-600 hover:bg-amber-700 focus-visible:ring-amber-500'
              : 'bg-emerald-600 hover:bg-emerald-700 focus-visible:ring-emerald-500'
          }`}
        >
          <Plus className="h-4 w-4" strokeWidth={2.4} />
          Report {isLost ? 'Lost' : 'Found'}
        </button>
      </div>

      {/* Search & filter controls */}
      <section
        aria-label="Search and filter reports"
        className="rounded-2xl border border-border-subtle bg-bg-card p-4"
      >
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInput}
              maxLength={100}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder={`Search ${itemType} items by title, brand, color, description or location...`}
              aria-label={`Search ${itemType} items`}
              className="h-11 w-full rounded-xl border border-border-subtle bg-bg-main pl-10 pr-4 text-sm text-text-primary placeholder:text-text-secondary focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
          </div>

          <button
            type="button"
            onClick={() => setFiltersOpen((open) => !open)}
            aria-expanded={filtersOpen}
            className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-border-subtle bg-bg-main px-4 text-sm font-medium text-text-primary transition-colors hover:bg-bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:w-auto"
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            Filters
          </button>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleClearFilters}
              className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-medium text-text-secondary transition-colors hover:bg-bg-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              Clear
            </button>
          )}
        </div>

        {filtersOpen && (
          <div className="mt-4 grid gap-3 border-t border-border-subtle pt-4 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label
                htmlFor={`${itemType}-category`}
                className="mb-1 block text-xs font-medium text-text-secondary"
              >
                Category
              </label>
              <select
                id={`${itemType}-category`}
                value={category}
                onChange={(event) => setCategory(event.target.value)}
                className="h-10 w-full rounded-lg border border-border-subtle bg-bg-main px-3 text-sm text-text-primary focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                <option value="">All categories</option>
                {ITEM_CATEGORIES.map((cat) => (
                  <option key={cat.value} value={cat.value}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor={`${itemType}-location`}
                className="mb-1 block text-xs font-medium text-text-secondary"
              >
                Location
              </label>
              <input
                id={`${itemType}-location`}
                type="text"
                maxLength={100}
                value={locationInput}
                onChange={(event) => setLocationInput(event.target.value)}
                placeholder="e.g., Library, Block B"
                className="h-10 w-full rounded-lg border border-border-subtle bg-bg-main px-3 text-sm text-text-primary placeholder:text-text-secondary focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>

            <div>
              <label
                htmlFor={`${itemType}-from-date`}
                className="mb-1 block text-xs font-medium text-text-secondary"
              >
                From date
              </label>
              <input
                id={`${itemType}-from-date`}
                type="date"
                value={fromDate}
                max={toDate || undefined}
                onChange={(event) => setFromDate(event.target.value)}
                className="h-10 w-full rounded-lg border border-border-subtle bg-bg-main px-3 text-sm text-text-primary focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>

            <div>
              <label
                htmlFor={`${itemType}-to-date`}
                className="mb-1 block text-xs font-medium text-text-secondary"
              >
                To date
              </label>
              <input
                id={`${itemType}-to-date`}
                type="date"
                value={toDate}
                min={fromDate || undefined}
                onChange={(event) => setToDate(event.target.value)}
                className="h-10 w-full rounded-lg border border-border-subtle bg-bg-main px-3 text-sm text-text-primary focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>

            <div>
              <label
                htmlFor={`${itemType}-sort`}
                className="mb-1 block text-xs font-medium text-text-secondary"
              >
                Sort by
              </label>
              <select
                id={`${itemType}-sort`}
                value={sort}
                onChange={(event) => setSort(event.target.value)}
                className="h-10 w-full rounded-lg border border-border-subtle bg-bg-main px-3 text-sm text-text-primary focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
              </select>
            </div>
          </div>
        )}
      </section>

      {/* Result count */}
      {!isLoading && !errorMessage && (
        <p className="text-xs font-medium text-text-secondary">
          {pagination.totalItems === 0
            ? `No ${itemType} items found`
            : `${pagination.totalItems} ${itemType} report${pagination.totalItems === 1 ? '' : 's'}`}
        </p>
      )}

      {/* Error state */}
      {errorMessage && (
        <div
          role="alert"
          className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-rose-200 bg-rose-50 p-5 sm:flex-row sm:items-center dark:border-rose-900/60 dark:bg-rose-950/40"
        >
          <div className="flex items-start gap-3 text-sm text-rose-800 dark:text-rose-200">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setReloadTick((t) => t + 1)}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-200"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* Loading skeleton */}
      {isLoading && (
        <div
          aria-busy="true"
          aria-label={`Loading ${itemType} items`}
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
        >
          {Array.from({ length: 8 }).map((_, idx) => (
            <div
              key={idx}
              className="overflow-hidden rounded-2xl border border-border-subtle bg-bg-card"
            >
              <div className="aspect-[4/3] animate-pulse bg-bg-muted" />
              <div className="space-y-2.5 p-4">
                <div className="h-3 w-16 animate-pulse rounded bg-bg-muted" />
                <div className="h-4 w-3/4 animate-pulse rounded bg-bg-muted" />
                <div className="h-3 w-1/2 animate-pulse rounded bg-bg-muted" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Empty vs no-matching-results state */}
      {!isLoading && !errorMessage && items.length === 0 && (
        <section className="rounded-2xl border border-dashed border-border-subtle bg-bg-card px-6 py-14 text-center">
          <span
            className={`mx-auto flex h-12 w-12 items-center justify-center rounded-xl ${
              isLost
                ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
            }`}
          >
            <EmptyIcon className="h-6 w-6" />
          </span>
          <h2 className="mt-4 text-base font-semibold text-text-primary">
            {hasActiveFilters
              ? `No matching ${itemType} items`
              : `No ${itemType} items reported yet`}
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-text-secondary">
            {hasActiveFilters
              ? 'Try adjusting or clearing your search and filters.'
              : `When someone submits a ${itemType} item report, it will appear here.`}
          </p>
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={handleClearFilters}
              className="mt-5 inline-flex h-10 items-center justify-center rounded-xl border border-border-subtle bg-bg-main px-4 text-sm font-semibold text-text-primary hover:bg-bg-muted"
            >
              Clear Filters
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setReportModalOpen(true)}
              className="mt-5 inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-hover"
            >
              <Plus className="h-4 w-4" />
              Report {isLost ? 'Lost' : 'Found'} Item
            </button>
          )}
        </section>
      )}

      {/* Results grid */}
      {!isLoading && !errorMessage && items.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {items.map((item) => (
            <ItemCard key={item.id} item={item} linkState={linkState} />
          ))}
        </div>
      )}

      {/* Server-side pagination */}
      {!isLoading && !errorMessage && pagination.totalPages > 1 && (
        <nav
          aria-label="Pagination"
          className="flex flex-wrap items-center justify-center gap-1.5 pt-2"
        >
          <button
            type="button"
            disabled={!pagination.hasPrevPage}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="inline-flex h-9 items-center gap-1 rounded-lg border border-border-subtle bg-bg-card px-3 text-xs font-medium text-text-primary hover:bg-bg-muted disabled:cursor-not-allowed disabled:opacity-50"
          >
            <ChevronLeft className="h-4 w-4" />
            Prev
          </button>

          {pageNumbers.map((num) => (
            <button
              key={num}
              type="button"
              aria-current={num === pagination.currentPage ? 'page' : undefined}
              onClick={() => setPage(num)}
              className={`inline-flex h-9 w-9 items-center justify-center rounded-lg text-xs font-semibold transition-colors ${
                num === pagination.currentPage
                  ? 'bg-primary text-white'
                  : 'border border-border-subtle bg-bg-card text-text-primary hover:bg-bg-muted'
              }`}
            >
              {num}
            </button>
          ))}

          <button
            type="button"
            disabled={!pagination.hasNextPage}
            onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
            className="inline-flex h-9 items-center gap-1 rounded-lg border border-border-subtle bg-bg-card px-3 text-xs font-medium text-text-primary hover:bg-bg-muted disabled:cursor-not-allowed disabled:opacity-50"
          >
            Next
            <ChevronRight className="h-4 w-4" />
          </button>
        </nav>
      )}

      {reportModalOpen && (
        <ReportItemModal
          isOpen={reportModalOpen}
          reportType={itemType}
          onClose={() => setReportModalOpen(false)}
          onSuccess={() => {
            setReportModalOpen(false);
            setPage(1);
            setReloadTick((t) => t + 1);
          }}
        />
      )}
    </div>
  );
}
