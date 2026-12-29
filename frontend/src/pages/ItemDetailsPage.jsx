import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  MessageSquare,
  Palette,
  RefreshCw,
  Tag,
} from 'lucide-react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { CategoryPlaceholder } from '../components/ItemCard.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { getApiErrorMessage } from '../services/api.js';
import { fetchItemById, renewItemReport, updateItemReport } from '../services/itemService.js';
import {
  CATEGORY_LABELS,
  ITEM_STATUS_LABELS,
  ITEM_STATUS_STYLES,
  formatExpiryLabel,
  formatShortDate,
  isRequestCanceled,
} from '../utils/itemConstants.js';

export default function ItemDetailsPage() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [item, setItem] = useState(null);
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const [failedImages, setFailedImages] = useState({});
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [actionNotice, setActionNotice] = useState('');

  const loadItem = useCallback(
    async (signal, { silent = false } = {}) => {
      if (!silent) {
        setIsLoading(true);
        setErrorMessage('');
      }
      try {
        const response = await fetchItemById(id, signal);
        if (signal?.aborted) return;
        setItem(response.data?.item || null);
        if (!silent) {
          setSelectedImageIndex(0);
          setFailedImages({});
        }
      } catch (error) {
        if (isRequestCanceled(error) || signal?.aborted) return;
        if (!silent) {
          setErrorMessage(
            getApiErrorMessage(error, 'Unable to load this report. It may have been removed or expired.')
          );
        }
      } finally {
        if (!silent && !signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [id]
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadItem(controller.signal);
    return () => controller.abort();
  }, [loadItem]);

  useEffect(() => {
    const silentRefresh = () => {
      if (document.visibilityState === 'visible') {
        void loadItem(undefined, { silent: true });
      }
    };
    const interval = window.setInterval(silentRefresh, 15_000);
    document.addEventListener('visibilitychange', silentRefresh);
    window.addEventListener('focus', silentRefresh);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', silentRefresh);
      window.removeEventListener('focus', silentRefresh);
    };
  }, [loadItem]);

  const handleContactReporter = () => {
    if (!item || actionBusy) return;
    if (item.myConversationId) {
      navigate(`/app/messages?conversation=${item.myConversationId}&attachItem=${item.id}`);
      return;
    }
    // Open temporary composer without persisting an empty conversation until the first message is sent.
    navigate(`/app/messages?newChatItem=${item.id}`);
  };

  const handleResolve = async () => {
    if (!item || actionBusy) return;
    const confirmed = window.confirm(
      `Mark "${item.title}" as resolved? Messaging will close and the post will be retained for 7 days.`
    );
    if (!confirmed) return;

    setActionBusy(true);
    setActionNotice('');
    try {
      await updateItemReport(item.id, { status: 'resolved' });
      setActionNotice('Report marked as resolved.');
      window.dispatchEvent(new Event('findit:refresh-updates'));
      void loadItem(undefined, { silent: true });
    } catch (error) {
      setErrorMessage(getApiErrorMessage(error, 'Unable to resolve report.'));
    } finally {
      setActionBusy(false);
    }
  };

  const handleRenew = async () => {
    if (!item || actionBusy) return;
    setActionBusy(true);
    setActionNotice('');
    try {
      await renewItemReport(item.id);
      setActionNotice('Report renewed for another 30 days.');
      void loadItem(undefined, { silent: true });
    } catch (error) {
      setErrorMessage(getApiErrorMessage(error, 'Unable to renew report.'));
    } finally {
      setActionBusy(false);
    }
  };

  const backTarget =
    location.state?.fromList || (item?.type === 'found' ? '/app/found' : '/app/lost');

  if (isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="flex items-center gap-2 text-sm text-text-secondary">
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
          Loading report details...
        </div>
      </div>
    );
  }

  if (errorMessage && !item) {
    return (
      <div className="space-y-4">
        <Link
          to={backTarget}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-text-secondary hover:text-text-primary"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to reports
        </Link>
        <div
          role="alert"
          className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-rose-200 bg-rose-50 p-6 sm:flex-row sm:items-center dark:border-rose-900/60 dark:bg-rose-950/40"
        >
          <div className="flex items-start gap-3 text-sm text-rose-800 dark:text-rose-200">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <span>{errorMessage || 'Report not found.'}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadItem()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-200"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      </div>
    );
  }

  const isLost = item.type === 'lost';
  const isOwner = user?.id && String(item.reportedBy?.id) === String(user.id);
  const images = item.images || [];
  const activeImage = images[selectedImageIndex];
  const showActiveImage = Boolean(activeImage?.url && !failedImages[selectedImageIndex]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <Link
          to={backTarget}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-text-secondary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to {isLost ? 'lost items' : 'found items'}
        </Link>

        {isOwner && (
          <Link
            to="/app/my-reports"
            className="text-xs font-semibold text-primary hover:underline"
          >
            Manage in My Reports
          </Link>
        )}
      </div>

      {actionNotice && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-200"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{actionNotice}</span>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Image gallery */}
        <div className="space-y-3 lg:col-span-6">
          <div className="overflow-hidden rounded-2xl border border-border-subtle bg-bg-muted">
            <div className="aspect-[4/3] w-full">
              {showActiveImage ? (
                <img
                  src={activeImage.url}
                  alt={activeImage.altText || item.title}
                  onError={() =>
                    setFailedImages((prev) => ({ ...prev, [selectedImageIndex]: true }))
                  }
                  className="h-full w-full bg-slate-950/5 object-contain dark:bg-slate-950/40"
                />
              ) : (
                <CategoryPlaceholder category={item.category} />
              )}
            </div>
          </div>

          {images.length > 1 && (
            <div className="grid grid-cols-5 gap-2">
              {images.map((img, idx) => (
                <button
                  key={img.publicId}
                  type="button"
                  onClick={() => setSelectedImageIndex(idx)}
                  aria-label={`View image ${idx + 1}`}
                  className={`overflow-hidden rounded-lg border transition-all ${
                    idx === selectedImageIndex
                      ? 'border-primary ring-2 ring-primary/30'
                      : 'border-border-subtle opacity-75 hover:opacity-100'
                  }`}
                >
                  <img
                    src={img.url}
                    alt={img.altText || `${item.title} thumbnail ${idx + 1}`}
                    className="aspect-square w-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Details panel */}
        <div className="space-y-5 lg:col-span-6">
          <div className="rounded-2xl border border-border-subtle bg-bg-card p-6">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-full px-3 py-0.5 text-xs font-semibold ${
                  isLost ? 'bg-amber-500 text-white' : 'bg-emerald-600 text-white'
                }`}
              >
                {isLost ? 'Lost Item' : 'Found Item'}
              </span>
              <span
                className={`rounded-full px-3 py-0.5 text-xs font-semibold ${
                  ITEM_STATUS_STYLES[item.status] || ITEM_STATUS_STYLES.open
                }`}
              >
                {ITEM_STATUS_LABELS[item.status] || item.status}
              </span>
              <span className="rounded-full bg-bg-muted px-3 py-0.5 text-xs font-medium text-text-secondary">
                {CATEGORY_LABELS[item.category] || item.category}
              </span>
            </div>

            <h1 className="mt-4 text-2xl font-bold tracking-tight text-text-primary">
              {item.title}
            </h1>

            <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-text-secondary">
              {item.description}
            </p>

            <dl className="mt-6 grid gap-3 border-t border-border-subtle pt-5 text-sm sm:grid-cols-2">
              <div className="flex items-start gap-2">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-text-secondary" />
                <div>
                  <dt className="text-xs text-text-secondary">Campus location</dt>
                  <dd className="font-medium text-text-primary">{item.location}</dd>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-text-secondary" />
                <div>
                  <dt className="text-xs text-text-secondary">
                    Date {isLost ? 'lost' : 'found'}
                  </dt>
                  <dd className="font-medium text-text-primary">
                    {formatShortDate(item.itemDate)}
                  </dd>
                </div>
              </div>
              {item.color && (
                <div className="flex items-start gap-2">
                  <Palette className="mt-0.5 h-4 w-4 shrink-0 text-text-secondary" />
                  <div>
                    <dt className="text-xs text-text-secondary">Color</dt>
                    <dd className="font-medium text-text-primary">{item.color}</dd>
                  </div>
                </div>
              )}
              {item.brand && (
                <div className="flex items-start gap-2">
                  <Tag className="mt-0.5 h-4 w-4 shrink-0 text-text-secondary" />
                  <div>
                    <dt className="text-xs text-text-secondary">Brand</dt>
                    <dd className="font-medium text-text-primary">{item.brand}</dd>
                  </div>
                </div>
              )}
            </dl>

            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-text-secondary">
              <span>Posted by {item.reportedBy?.name || 'FindIt User'}</span>
              <span>· {formatShortDate(item.createdAt)}</span>
              {item.expiresAt && item.status !== 'expired' && (
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" />
                  {formatExpiryLabel(
                    item.expiresAt,
                    item.status === 'resolved' ? 'Removes' : 'Expires'
                  )}
                </span>
              )}
            </div>

            {/* Action section */}
            <div className="mt-6 border-t border-border-subtle pt-5">
              {isOwner ? (
                <div className="flex flex-wrap items-center gap-2.5">
                  <Link
                    to={`/app/messages?item=${item.id}`}
                    className="inline-flex h-11 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-white hover:bg-primary-hover"
                  >
                    <MessageSquare className="h-4 w-4" />
                    View Conversations ({item.conversationCount || 0})
                  </Link>
                  {item.status === 'open' && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => void handleResolve()}
                      className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 text-sm font-semibold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Mark as Resolved
                    </button>
                  )}
                  {(item.status === 'open' || item.status === 'expired') && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => void handleRenew()}
                      className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-border-subtle bg-bg-main px-4 text-sm font-medium text-text-primary hover:bg-bg-muted"
                    >
                      <RefreshCw className="h-4 w-4" />
                      Renew 30d
                    </button>
                  )}
                </div>
              ) : item.myConversationId ? (
                <div className="space-y-2">
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void handleContactReporter()}
                    className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-white hover:bg-primary-hover disabled:opacity-60 sm:w-auto"
                  >
                    <MessageSquare className="h-4 w-4" />
                    Open Conversation
                  </button>
                  <p className="text-xs text-text-secondary">
                    {item.status === 'open'
                      ? 'Continue your private conversation to verify ownership and arrange collection.'
                      : 'This report is closed for new messages. Your conversation history remains readable until expiry.'}
                  </p>
                </div>
              ) : item.canMessage ? (
                <div className="space-y-2">
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void handleContactReporter()}
                    className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-white hover:bg-primary-hover disabled:opacity-60 sm:w-auto"
                  >
                    {actionBusy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <MessageSquare className="h-4 w-4" />
                    )}
                    Contact Reporter
                  </button>
                  <p className="text-xs text-text-secondary">
                    Starts a private text conversation. Your email and phone number are never shared automatically.
                  </p>
                </div>
              ) : (
                <p className="text-xs text-text-secondary">
                  {item.isBlocked
                    ? 'Messaging is unavailable with this reporter.'
                    : `This report is currently "${ITEM_STATUS_LABELS[item.status] || item.status}" and is not accepting new conversations.`}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
