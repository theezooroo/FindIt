import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  FileText,
  Loader2,
  MessageSquare,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { CategoryPlaceholder } from '../components/ItemCard.jsx';
import ReportItemModal from '../components/ReportItemModal.jsx';
import { getApiErrorMessage } from '../services/api.js';
import {
  deleteItemReport,
  fetchItemById,
  fetchMyItems,
  renewItemReport,
  updateItemReport,
} from '../services/itemService.js';
import {
  CATEGORY_LABELS,
  ITEM_STATUS_LABELS,
  ITEM_STATUS_STYLES,
  formatExpiryLabel,
  formatShortDate,
} from '../utils/itemConstants.js';

export default function MyReportsPage() {
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [myItems, setMyItems] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [editingItem, setEditingItem] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const loadReports = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) {
        setIsLoading(true);
        setErrorMessage('');
      }
      try {
        const params = { limit: 30, sort: 'newest' };
        if (typeFilter) params.type = typeFilter;
        if (statusFilter) params.status = statusFilter;
        const res = await fetchMyItems(params);
        setMyItems(res.data?.items || []);
      } catch (error) {
        if (!silent) {
          setErrorMessage(getApiErrorMessage(error, 'Unable to load your reports. Please try again.'));
        }
      } finally {
        if (!silent) {
          setIsLoading(false);
        }
      }
    },
    [typeFilter, statusFilter]
  );

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') {
        void loadReports({ silent: true });
      }
    };
    const interval = window.setInterval(refresh, 15_000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [loadReports]);

  const handleOpenEdit = async (itemId) => {
    setBusyId(itemId);
    setErrorMessage('');
    try {
      const res = await fetchItemById(itemId);
      setEditingItem(res.data?.item || null);
    } catch (error) {
      setErrorMessage(getApiErrorMessage(error, 'Unable to load report for editing.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteItem = async (item) => {
    const confirmed = window.confirm(
      `Delete "${item.title}"? This permanently removes the report and its photos. Any active conversations retain text-only history until their 10-day expiry.`
    );
    if (!confirmed) return;

    setBusyId(item.id);
    setErrorMessage('');
    setNotice('');
    try {
      await deleteItemReport(item.id);
      setNotice('Report deleted successfully.');
      void loadReports({ silent: true });
    } catch (error) {
      setErrorMessage(getApiErrorMessage(error, 'Unable to delete report.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleResolveItem = async (item) => {
    const confirmed = window.confirm(
      `Mark "${item.title}" as resolved? Messaging will close and the report will be removed 7 days after resolution.`
    );
    if (!confirmed) return;

    setBusyId(item.id);
    setErrorMessage('');
    setNotice('');
    try {
      await updateItemReport(item.id, { status: 'resolved' });
      setNotice('Report marked as resolved.');
      window.dispatchEvent(new Event('findit:refresh-updates'));
      void loadReports({ silent: true });
    } catch (error) {
      setErrorMessage(getApiErrorMessage(error, 'Unable to resolve report.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleRenewItem = async (item) => {
    setBusyId(item.id);
    setErrorMessage('');
    setNotice('');
    try {
      await renewItemReport(item.id);
      setNotice(`"${item.title}" renewed for another 30 days.`);
      void loadReports({ silent: true });
    } catch (error) {
      setErrorMessage(getApiErrorMessage(error, 'Unable to renew report.'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-text-primary">My Reports</h1>
        <p className="mt-1 text-sm text-text-secondary">
          Manage your Lost and Found posts, view conversations, renew expiring reports, or mark items resolved.
        </p>
      </div>

      {notice && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {errorMessage}
          </span>
          <button
            type="button"
            onClick={() => void loadReports()}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-300 bg-white px-3 text-xs font-semibold text-rose-700"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      )}

      <div className="flex flex-wrap gap-2.5">
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          aria-label="Filter by type"
          className="h-9 rounded-lg border border-border-subtle bg-bg-card px-3 text-xs font-medium text-text-primary"
        >
          <option value="">All types</option>
          <option value="lost">Lost</option>
          <option value="found">Found</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by status"
          className="h-9 rounded-lg border border-border-subtle bg-bg-card px-3 text-xs font-medium text-text-primary"
        >
          <option value="">All statuses</option>
          <option value="open">Open</option>
          <option value="resolved">Resolved</option>
          <option value="expired">Expired</option>
        </select>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center gap-2 py-12 text-sm text-text-secondary">
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
          Loading...
        </div>
      ) : myItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border-subtle bg-bg-card px-6 py-12 text-center">
          <FileText className="mx-auto h-8 w-8 text-text-secondary" />
          <p className="mt-3 text-sm font-semibold text-text-primary">No reports found</p>
          <p className="mt-1 text-xs text-text-secondary">
            Reports you submit from the Dashboard, Lost Items or Found Items pages appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {myItems.map((item) => {
            const convCount = Number(item.conversationCount || 0);
            const canRenew = item.status === 'open' || item.status === 'expired';

            return (
              <article
                key={item.id}
                className="flex flex-col gap-4 rounded-2xl border border-border-subtle bg-bg-card p-4 lg:flex-row lg:items-center"
              >
                <div className="h-24 w-full shrink-0 overflow-hidden rounded-xl bg-bg-muted sm:h-20 sm:w-28">
                  {item.images?.[0]?.url ? (
                    <img
                      src={item.images[0].url}
                      alt={item.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <CategoryPlaceholder category={item.category} />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        item.type === 'lost'
                          ? 'bg-amber-500 text-white'
                          : 'bg-emerald-600 text-white'
                      }`}
                    >
                      {item.type === 'lost' ? 'Lost' : 'Found'}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        ITEM_STATUS_STYLES[item.status] || ITEM_STATUS_STYLES.open
                      }`}
                    >
                      {ITEM_STATUS_LABELS[item.status] || item.status}
                    </span>
                    <span className="text-[11px] text-text-secondary">
                      {CATEGORY_LABELS[item.category] || item.category}
                    </span>
                  </div>
                  <h2 className="mt-1 truncate text-base font-semibold text-text-primary">
                    {item.title}
                  </h2>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-text-secondary">
                    <span>
                      {item.location} · {formatShortDate(item.itemDate)}
                    </span>
                    {item.expiresAt && item.status !== 'expired' && (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {formatExpiryLabel(
                          item.expiresAt,
                          item.status === 'resolved' ? 'Removes' : 'Expires'
                        )}
                      </span>
                    )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    to={`/app/messages?item=${item.id}`}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 text-xs font-semibold text-primary hover:bg-indigo-100 dark:border-indigo-900/60 dark:bg-indigo-950/50 dark:text-indigo-300"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    Chats ({convCount})
                  </Link>

                  <Link
                    to={`/app/items/${item.id}`}
                    className="inline-flex h-9 items-center gap-1 rounded-lg border border-border-subtle bg-bg-main px-3 text-xs font-medium text-text-primary hover:bg-bg-muted"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    View
                  </Link>

                  {item.status !== 'expired' && (
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void handleOpenEdit(item.id)}
                      className="inline-flex h-9 items-center gap-1 rounded-lg border border-border-subtle bg-bg-main px-3 text-xs font-medium text-text-primary hover:bg-bg-muted"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Edit
                    </button>
                  )}

                  {canRenew && (
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void handleRenewItem(item)}
                      className="inline-flex h-9 items-center gap-1 rounded-lg border border-border-subtle bg-bg-main px-3 text-xs font-medium text-text-primary hover:bg-bg-muted"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Renew
                    </button>
                  )}

                  {item.status === 'open' && (
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void handleResolveItem(item)}
                      className="inline-flex h-9 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Resolve
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => void handleDeleteItem(item)}
                    className="inline-flex h-9 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {editingItem && (
        <ReportItemModal
          isOpen
          mode="edit"
          initialItem={editingItem}
          onClose={() => setEditingItem(null)}
          onSuccess={(_updated, msg) => {
            setEditingItem(null);
            setNotice(msg);
            void loadReports({ silent: true });
          }}
        />
      )}
    </div>
  );
}
