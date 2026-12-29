import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck, Loader2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import {
  fetchNotifications,
  fetchUnreadCount,
  markAllNotificationsAsRead,
  markNotificationAsRead,
} from '../services/platformService.js';
import { formatShortDate, isRequestCanceled } from '../utils/itemConstants.js';

export default function NotificationBell() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const containerRef = useRef(null);

  const loadUnread = useCallback(async (signal) => {
    try {
      const response = await fetchUnreadCount(signal);
      if (!signal?.aborted) {
        setUnreadCount(Number(response.data?.unreadCount || 0));
      }
    } catch (error) {
      if (!isRequestCanceled(error)) {
        // Silent background poll failure keeps header calm.
      }
    }
  }, []);

  const loadList = useCallback(async () => {
    setIsLoading(true);
    try {
      const response = await fetchNotifications({ limit: 15 });
      setNotifications(response.data?.notifications || []);
      setUnreadCount(Number(response.data?.unreadCount || 0));
    } catch {
      // Keep prior list on transient error.
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Visibility-aware polling (15s) + instant refresh on tab switch, window focus, or local actions.
  useEffect(() => {
    const controller = new AbortController();
    void loadUnread(controller.signal);

    const refresh = () => {
      if (document.visibilityState === 'visible') {
        void loadUnread();
        if (open) {
          void loadList();
        }
      }
    };

    const interval = window.setInterval(refresh, 15_000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    window.addEventListener('findit:refresh-updates', refresh);

    return () => {
      controller.abort();
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('findit:refresh-updates', refresh);
    };
  }, [loadUnread, loadList, open]);

  useEffect(() => {
    if (!open) return undefined;
    void loadList();

    const handleOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    const handleEsc = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [open, loadList]);

  const handleOpenItem = async (notif) => {
    if (!notif.isRead) {
      try {
        await markNotificationAsRead(notif.id);
        setNotifications((prev) =>
          prev.map((n) => (n.id === notif.id ? { ...n, isRead: true } : n))
        );
        setUnreadCount((c) => Math.max(0, c - 1));
      } catch {
        // Ignore transient failure before navigating.
      }
    }
    setOpen(false);
    if (notif.relatedConversation) {
      navigate(`/app/messages?conversation=${notif.relatedConversation}`);
    } else if (notif.relatedItem) {
      navigate(`/app/items/${notif.relatedItem}`);
    }
  };

  const handleMarkAll = async () => {
    try {
      await markAllNotificationsAsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch {
      // Ignore transient failure.
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
        className="relative inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border-subtle bg-bg-card text-text-secondary transition-colors hover:bg-bg-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <Bell className="h-[18px] w-[18px]" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 inline-flex min-w-[18px] items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold leading-[18px] text-white">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifications panel"
          className="fixed inset-x-3 top-[4.5rem] z-50 max-h-[70vh] overflow-hidden rounded-2xl border border-border-subtle bg-bg-card shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-80"
        >
          <div className="flex items-center justify-between border-b border-border-subtle px-4 py-3">
            <h2 className="text-sm font-semibold text-text-primary">Notifications</h2>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAll}
                className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all read
              </button>
            )}
          </div>

          <div className="max-h-[55vh] overflow-y-auto divide-y divide-border-subtle">
            {isLoading && (
              <div className="flex items-center justify-center gap-2 py-8 text-xs text-text-secondary">
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
                Loading...
              </div>
            )}

            {!isLoading && notifications.length === 0 && (
              <p className="px-4 py-8 text-center text-xs text-text-secondary">
                No notifications yet.
              </p>
            )}

            {!isLoading &&
              notifications.map((notif) => (
                <button
                  key={notif.id}
                  type="button"
                  onClick={() => void handleOpenItem(notif)}
                  className={`block w-full px-4 py-3 text-left transition-colors hover:bg-bg-muted ${
                    notif.isRead ? '' : 'bg-primary/5 dark:bg-indigo-950/30'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-semibold text-text-primary">{notif.title}</p>
                    {!notif.isRead && (
                      <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-primary" />
                    )}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-text-secondary">
                    {notif.message}
                  </p>
                  <p className="mt-1 text-[10px] text-text-secondary">
                    {formatShortDate(notif.createdAt)}
                  </p>
                </button>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
