import { useCallback, useEffect, useState } from 'react';
import {
  FileText,
  Home,
  LayoutDashboard,
  LogOut,
  MapPin,
  MessageSquare,
  PackageCheck,
  SearchX,
  ShieldCheck,
} from 'lucide-react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import NotificationBell from '../components/NotificationBell.jsx';
import ThemeToggle from '../components/ThemeToggle.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { fetchUnreadMessageCount } from '../services/platformService.js';
import { isRequestCanceled } from '../utils/itemConstants.js';

export function getUserInitials(name = '') {
  const parts = String(name)
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const SIDEBAR_ITEMS = [
  { label: 'Dashboard', to: '/app', end: true, icon: LayoutDashboard },
  { label: 'Lost Items', to: '/app/lost', end: false, icon: SearchX },
  { label: 'Found Items', to: '/app/found', end: false, icon: PackageCheck },
  { label: 'Messages', to: '/app/messages', end: false, icon: MessageSquare, badgeKey: 'messages' },
  { label: 'My Reports', to: '/app/my-reports', end: false, icon: FileText },
];

const MOBILE_NAV_ITEMS = [
  { label: 'Home', to: '/app', end: true, icon: Home },
  { label: 'Lost', to: '/app/lost', end: false, icon: SearchX },
  { label: 'Found', to: '/app/found', end: false, icon: PackageCheck },
  { label: 'Messages', to: '/app/messages', end: false, icon: MessageSquare, badgeKey: 'messages' },
  { label: 'My Reports', to: '/app/my-reports', end: false, icon: FileText },
];

function getPageTitle(pathname) {
  if (pathname === '/app' || pathname === '/app/') return 'Dashboard';
  if (pathname.startsWith('/app/lost')) return 'Lost Items';
  if (pathname.startsWith('/app/found')) return 'Found Items';
  if (pathname.startsWith('/app/messages')) return 'Messages';
  if (pathname.startsWith('/app/my-reports')) return 'My Reports';
  if (pathname.startsWith('/app/items/')) return 'Item Details';
  if (pathname.startsWith('/app/profile')) return 'My Profile';
  return 'FindIt';
}

export default function AuthenticatedLayout() {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [unreadMessages, setUnreadMessages] = useState(0);

  const loadUnreadMessages = useCallback(async (signal) => {
    try {
      const response = await fetchUnreadMessageCount(signal);
      if (!signal?.aborted) {
        setUnreadMessages(Number(response.data?.unreadCount || 0));
      }
    } catch (error) {
      if (!isRequestCanceled(error)) {
        // Keep previous unread badge calmly on transient error.
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadUnreadMessages(controller.signal);

    const refresh = () => {
      if (document.visibilityState === 'visible') {
        void loadUnreadMessages();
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
  }, [loadUnreadMessages]);

  const pageTitle = getPageTitle(pathname);
  const initials = getUserInitials(user?.name);
  const isProfileActive = pathname.startsWith('/app/profile');
  const isMessagesRoute = pathname.startsWith('/app/messages');
  const [messagesViewportHeight, setMessagesViewportHeight] = useState(null);
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);

  // Track mobile visualViewport height on /app/messages so virtual keyboards never hide the composer.
  useEffect(() => {
    if (!isMessagesRoute || typeof window === 'undefined' || !window.visualViewport) {
      setMessagesViewportHeight(null);
      setIsKeyboardOpen(false);
      return undefined;
    }

    const vv = window.visualViewport;
    const baselineHeight = window.innerHeight;
    const syncViewport = () => {
      const vh = Math.round(vv.height);
      const keyboardLikelyOpen = window.innerWidth < 768 && baselineHeight - vh > 140;
      setIsKeyboardOpen(keyboardLikelyOpen);
      setMessagesViewportHeight(keyboardLikelyOpen ? vh : null);
    };

    syncViewport();
    vv.addEventListener('resize', syncViewport);
    vv.addEventListener('scroll', syncViewport);
    return () => {
      vv.removeEventListener('resize', syncViewport);
      vv.removeEventListener('scroll', syncViewport);
    };
  }, [isMessagesRoute]);

  const handleSignOut = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div
      style={
        isMessagesRoute && messagesViewportHeight
          ? { height: `${messagesViewportHeight}px` }
          : undefined
      }
      className={
        isMessagesRoute
          ? 'flex h-dvh overflow-hidden bg-bg-main text-text-primary'
          : 'flex min-h-screen bg-bg-main text-text-primary'
      }
    >
      <a
        href="#app-main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>

      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-border-subtle bg-bg-card md:flex lg:w-64">
        <div className="flex h-16 items-center px-5">
          <Link
            to="/app"
            className="flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-bg-card"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-white shadow-xs">
              <MapPin className="h-5 w-5" strokeWidth={2.2} />
            </span>
            <span className="text-lg font-bold tracking-tight text-text-primary">
              Find<span className="text-primary">It</span>
            </span>
          </Link>
        </div>

        <nav aria-label="Application navigation" className="flex-1 space-y-1 px-3 py-4">
          {SIDEBAR_ITEMS.map(({ label, to, end, icon: Icon, badgeKey }) => {
            const badgeCount = badgeKey === 'messages' ? unreadMessages : 0;
            return (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                    isActive
                      ? 'bg-primary/10 text-primary dark:bg-indigo-950/70 dark:text-indigo-300'
                      : 'text-text-secondary hover:bg-bg-muted hover:text-text-primary'
                  }`
                }
              >
                <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={2} />
                <span className="flex-1">{label}</span>
                {badgeCount > 0 && (
                  <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-primary px-1.5 text-[10px] font-bold leading-[20px] text-white">
                    {badgeCount > 99 ? '99+' : badgeCount}
                  </span>
                )}
              </NavLink>
            );
          })}
          {user?.role === 'admin' && (
            <NavLink
              to="/admin"
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  isActive
                    ? 'bg-primary/10 text-primary dark:bg-indigo-950/70 dark:text-indigo-300'
                    : 'text-text-secondary hover:bg-bg-muted hover:text-text-primary'
                }`
              }
            >
              <ShieldCheck className="h-[18px] w-[18px] shrink-0" strokeWidth={2} />
              <span className="flex-1">Admin Console</span>
            </NavLink>
          )}
        </nav>

        <div className="border-t border-border-subtle p-3">
          <button
            type="button"
            onClick={handleSignOut}
            className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-text-secondary transition-colors hover:bg-bg-muted hover:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:hover:text-rose-400"
          >
            <LogOut className="h-[18px] w-[18px] shrink-0" strokeWidth={2} />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main shell column */}
      <div className={`flex min-w-0 flex-1 flex-col ${isMessagesRoute ? 'min-h-0 overflow-hidden' : ''}`}>
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-border-subtle bg-bg-card/95 px-4 backdrop-blur-sm sm:px-6 lg:px-8">
          <Link
            to="/app"
            className="flex shrink-0 items-center gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:hidden"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-white">
              <MapPin className="h-4 w-4" strokeWidth={2.2} />
            </span>
            <span className="text-base font-bold tracking-tight text-text-primary">
              Find<span className="text-primary">It</span>
            </span>
          </Link>

          <span className="hidden truncate text-lg font-semibold tracking-tight text-text-primary md:block">
            {pageTitle}
          </span>

          <div className="flex items-center gap-2">
            <NotificationBell />
            <ThemeToggle />

            <Link
              to="/app/profile"
              aria-label="Open profile"
              title={user?.name ? `${user.name} — My Profile` : 'My Profile'}
              className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-semibold tracking-wide transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-bg-card ${
                isProfileActive
                  ? 'bg-primary text-white ring-2 ring-primary/30'
                  : 'border border-border-subtle bg-bg-muted text-text-primary hover:border-primary/40 hover:bg-primary/10 hover:text-primary'
              }`}
            >
              {initials}
            </Link>
          </div>
        </header>

        <main
          id="app-main-content"
          className={
            isMessagesRoute
              ? `mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col overflow-hidden px-0 sm:px-4 sm:pt-4 md:px-6 md:pb-4 lg:px-8 ${
                  isKeyboardOpen ? 'pb-0' : 'pb-[calc(4rem+env(safe-area-inset-bottom))]'
                }`
              : 'mx-auto w-full max-w-5xl flex-1 px-4 pb-24 pt-6 sm:px-6 md:pb-10 lg:px-8'
          }
        >
          <Outlet />
        </main>
      </div>

      {/* Fixed mobile bottom navigation (5 items; hidden only while virtual keyboard is open on Messages) */}
      {!(isMessagesRoute && isKeyboardOpen) && (
      <nav
        aria-label="Mobile application navigation"
        className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-border-subtle bg-bg-card/95 backdrop-blur-sm md:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5 px-1 pt-1">
          {MOBILE_NAV_ITEMS.map(({ label, to, end, icon: Icon, badgeKey }) => {
            const badgeCount = badgeKey === 'messages' ? unreadMessages : 0;
            return (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `relative flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-xl px-1 text-[10px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                    isActive
                      ? 'text-primary dark:text-indigo-300'
                      : 'text-text-secondary hover:text-text-primary'
                  }`
                }
              >
                <span className="relative">
                  <Icon className="h-5 w-5" strokeWidth={2} />
                  {badgeCount > 0 && (
                    <span className="absolute -right-2 -top-1.5 inline-flex min-w-[16px] items-center justify-center rounded-full bg-primary px-1 text-[9px] font-bold leading-[16px] text-white">
                      {badgeCount > 9 ? '9+' : badgeCount}
                    </span>
                  )}
                </span>
                <span className="truncate">{label}</span>
              </NavLink>
            );
          })}
        </div>
      </nav>
      )}
    </div>
  );
}
