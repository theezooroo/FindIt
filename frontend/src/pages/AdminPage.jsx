import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  FileSearch,
  Flag,
  LayoutDashboard,
  Loader2,
  Lock,
  LogOut,
  MapPin,
  Menu,
  PackageCheck,
  Search,
  SearchX,
  ShieldAlert,
  ShieldCheck,
  ScrollText,
  Users,
  X,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import ThemeToggle from '../components/ThemeToggle.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { getApiErrorMessage } from '../services/api.js';
import {
  fetchAdminAbuseReports,
  fetchAdminAuditLogs,
  fetchAdminItems,
  fetchAdminStats,
  fetchAdminUsers,
  moderateAdminItem,
  reviewAdminAbuseReport,
  updateAdminUserStatus,
} from '../services/platformService.js';
import { CATEGORY_LABELS, ITEM_STATUS_LABELS, ITEM_STATUS_STYLES, formatShortDate } from '../utils/itemConstants.js';

const ADMIN_NAV = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'users', label: 'Users', icon: Users },
  { id: 'reports', label: 'Reports', icon: FileSearch },
  { id: 'abuse', label: 'Abuse Reports', icon: Flag },
  { id: 'audit', label: 'Audit Logs', icon: ScrollText },
];

const ACTION_LABELS = Object.freeze({
  admin_promoted: 'Admin Promoted',
  user_suspended: 'User Suspended',
  user_reactivated: 'User Reactivated',
  item_hidden: 'Report Hidden',
  item_unhidden: 'Report Unhidden',
  item_expired: 'Report Status Updated',
  abuse_reviewed: 'Abuse Reviewed',
  abuse_dismissed: 'Abuse Dismissed',
});

function formatActionLabel(action) {
  return ACTION_LABELS[action] || String(action || 'Action').replace(/_/g, ' ');
}

function ReasonModal({ config, onCancel, onConfirm, isSubmitting }) {
  const [reason, setReason] = useState('');
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    setReason('');
    setLocalError('');
  }, [config]);

  if (!config) return null;

  const minLen = config.minLength ?? 0;

  const handleSubmit = (event) => {
    event.preventDefault();
    const trimmed = reason.trim();
    if (trimmed.length < minLen) {
      setLocalError(`Please enter at least ${minLen} characters.`);
      return;
    }
    onConfirm(trimmed);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-reason-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onCancel();
      }}
    >
      <div className="w-full max-w-md rounded-2xl border border-border-subtle bg-bg-card shadow-xl">
        <div className="flex items-center justify-between border-b border-border-subtle px-5 py-4">
          <h2 id="admin-reason-title" className="text-base font-semibold text-text-primary">
            {config.title}
          </h2>
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            aria-label="Close dialog"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-text-secondary hover:bg-bg-muted"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4 px-5 py-4">
          <p className="text-xs leading-relaxed text-text-secondary">{config.description}</p>
          <div>
            <label htmlFor="admin-action-reason" className="block text-xs font-medium text-text-primary">
              {config.label || 'Reason'} {minLen > 0 && <span className="text-rose-500">*</span>}
            </label>
            <textarea
              id="admin-action-reason"
              rows={3}
              maxLength={500}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (localError) setLocalError('');
              }}
              placeholder={config.placeholder || 'Enter a brief administrative note...'}
              className="mt-1.5 w-full rounded-xl border border-border-subtle bg-bg-main p-3 text-sm text-text-primary placeholder:text-text-secondary focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
            {localError && <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{localError}</p>}
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onCancel}
              className="h-9 rounded-xl border border-border-subtle px-4 text-xs font-semibold text-text-primary hover:bg-bg-muted"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold text-white disabled:opacity-60 ${
                config.danger ? 'bg-rose-600 hover:bg-rose-700' : 'bg-primary hover:bg-primary-hover'
              }`}
            >
              {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {config.confirmLabel || 'Confirm'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function AdminPage() {
  const { user: currentUser, logout } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [stats, setStats] = useState(null);
  const [users, setUsers] = useState([]);
  const [items, setItems] = useState([]);
  const [abuseReports, setAbuseReports] = useState([]);
  const [logs, setLogs] = useState([]);
  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [modalConfig, setModalConfig] = useState(null);
  const [modalSubmitting, setModalSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage('');
    try {
      if (tab === 'overview') {
        const res = await fetchAdminStats();
        setStats(res.data || null);
      } else if (tab === 'users') {
        const res = await fetchAdminUsers({ q: search.trim() || undefined, limit: 30 });
        setUsers(res.data?.users || []);
      } else if (tab === 'reports') {
        const res = await fetchAdminItems({ q: search.trim() || undefined, limit: 30 });
        setItems(res.data?.items || []);
      } else if (tab === 'abuse') {
        const res = await fetchAdminAbuseReports({ limit: 30 });
        setAbuseReports(res.data?.reports || []);
      } else {
        const res = await fetchAdminAuditLogs({ limit: 30 });
        setLogs(res.data?.logs || []);
      }
    } catch (error) {
      setErrorMessage(getApiErrorMessage(error, 'Unable to load administration data.'));
    } finally {
      setIsLoading(false);
    }
  }, [tab, search]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const switchTab = (nextTab) => {
    setTab(nextTab);
    setSearch('');
    setNotice('');
    setErrorMessage('');
    setMobileNavOpen(false);
  };

  const handleSignOut = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const openToggleUserModal = (targetUser) => {
    const nextActive = !targetUser.isActive;
    setModalConfig({
      title: nextActive ? 'Reactivate Account' : 'Suspend Account',
      description: nextActive
        ? `Restore sign-in access for ${targetUser.email}.`
        : `Suspend ${targetUser.email} and revoke all active sessions immediately.`,
      label: 'Administrative reason',
      placeholder: nextActive ? 'Issue resolved...' : 'Policy violation details...',
      minLength: 0,
      confirmLabel: nextActive ? 'Reactivate' : 'Suspend',
      danger: !nextActive,
      onSubmit: async (reason) => {
        await updateAdminUserStatus(targetUser.id, { isActive: nextActive, reason });
        setNotice(`Account ${nextActive ? 'reactivated' : 'suspended'} successfully.`);
      },
    });
  };

  const openModerateModal = (item, action) => {
    const labelMap = {
      hide: { title: 'Hide Report', desc: `Hide "${item.title}" from campus discovery.`, danger: true, cta: 'Hide Report' },
      unhide: { title: 'Unhide Report', desc: `Restore "${item.title}" to campus discovery.`, danger: false, cta: 'Unhide Report' },
      expire: { title: 'Expire Report', desc: `Mark "${item.title}" as expired and remove it from open listings.`, danger: true, cta: 'Expire Report' },
    };
    const meta = labelMap[action];
    setModalConfig({
      title: meta.title,
      description: meta.desc,
      label: 'Moderation reason',
      placeholder: 'Briefly explain this moderation action (min 5 chars)...',
      minLength: 5,
      confirmLabel: meta.cta,
      danger: meta.danger,
      onSubmit: async (reason) => {
        await moderateAdminItem(item.id, { action, reason });
        setNotice(`Moderation action "${action}" applied.`);
      },
    });
  };

  const openReviewAbuseModal = (report, status) => {
    setModalConfig({
      title: status === 'reviewed' ? 'Mark Abuse Report Reviewed' : 'Dismiss Abuse Report',
      description: `Record your review outcome for the report against ${report.reportedUser?.name || 'this user'}.`,
      label: 'Resolution note',
      placeholder: 'Summarize the review outcome (min 5 chars)...',
      minLength: 5,
      confirmLabel: status === 'reviewed' ? 'Mark Reviewed' : 'Dismiss',
      danger: status === 'dismissed',
      onSubmit: async (resolutionNote) => {
        await reviewAdminAbuseReport(report.id, { status, resolutionNote });
        setNotice(`Abuse report marked as ${status}.`);
      },
    });
  };

  const handleConfirmModal = async (reason) => {
    if (!modalConfig?.onSubmit || modalSubmitting) return;
    setModalSubmitting(true);
    setErrorMessage('');
    try {
      await modalConfig.onSubmit(reason);
      setModalConfig(null);
      void loadData();
    } catch (error) {
      setModalConfig(null);
      setErrorMessage(getApiErrorMessage(error, 'Action failed. Please try again.'));
    } finally {
      setModalSubmitting(false);
    }
  };

  const activeNavLabel = ADMIN_NAV.find((n) => n.id === tab)?.label || 'Overview';
  const totals = stats?.totals;
  const maxCatCount = Math.max(1, ...(stats?.byCategory || []).map((c) => c.count));
  const statusTotal = totals
    ? Math.max(1, totals.openReports + totals.resolvedReports + totals.expiredReports)
    : 1;

  const sidebarContent = (
    <>
      <div className="flex h-16 items-center justify-between border-b border-border-subtle px-5">
        <Link
          to="/app"
          className="flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-white shadow-xs">
            <MapPin className="h-5 w-5" strokeWidth={2.2} />
          </span>
          <div className="leading-tight">
            <span className="block text-base font-bold tracking-tight text-text-primary">
              Find<span className="text-primary">It</span>
            </span>
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-text-secondary">
              Admin Console
            </span>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          aria-label="Close navigation menu"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-text-secondary hover:bg-bg-muted md:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav aria-label="Administrator navigation" className="flex-1 space-y-1 px-3 py-4">
        {ADMIN_NAV.map(({ id, label, icon: Icon }) => {
          const isActive = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => switchTab(id)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                isActive
                  ? 'bg-primary/10 text-primary dark:bg-indigo-950/70 dark:text-indigo-300'
                  : 'text-text-secondary hover:bg-bg-muted hover:text-text-primary'
              }`}
            >
              <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={2} />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      <div className="space-y-1 border-t border-border-subtle p-3">
        <Link
          to="/app"
          className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-text-secondary transition-colors hover:bg-bg-muted hover:text-text-primary"
        >
          <ArrowLeft className="h-[18px] w-[18px] shrink-0" strokeWidth={2} />
          <span>Back to App</span>
        </Link>
        <button
          type="button"
          onClick={handleSignOut}
          className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-text-secondary transition-colors hover:bg-bg-muted hover:text-rose-600 dark:hover:text-rose-400"
        >
          <LogOut className="h-[18px] w-[18px] shrink-0" strokeWidth={2} />
          <span>Sign Out</span>
        </button>
      </div>
    </>
  );

  return (
    <div className="flex min-h-screen bg-bg-main text-text-primary">
      {/* Desktop single sidebar */}
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-border-subtle bg-bg-card md:flex lg:w-64">
        {sidebarContent}
      </aside>

      {/* Collapsible mobile navigation drawer */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 flex md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Administrator navigation drawer"
        >
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px]"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 flex w-64 max-w-[82vw] flex-col bg-bg-card shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-border-subtle bg-bg-card/95 px-4 backdrop-blur-sm sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-bg-main text-text-primary hover:bg-bg-muted md:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-base font-semibold tracking-tight text-text-primary sm:text-lg">
                {activeNavLabel}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="hidden items-center gap-1.5 rounded-full border border-border-subtle bg-bg-main px-3 py-1 text-xs font-medium text-text-secondary sm:inline-flex">
              <ShieldCheck className="h-3.5 w-3.5 text-primary" />
              {currentUser?.name || 'Administrator'}
            </span>
            <ThemeToggle />
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-6 sm:px-6 lg:px-8">
          {notice && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {(tab === 'users' || tab === 'reports') && (
            <div className="relative max-w-sm">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tab === 'users' ? 'Search users by name or email...' : 'Search reports by title or location...'}
                aria-label={`Search ${tab}`}
                className="h-10 w-full rounded-xl border border-border-subtle bg-bg-card pl-10 pr-3.5 text-sm text-text-primary placeholder:text-text-secondary focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>
          )}

          {isLoading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-text-secondary">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
              Loading {activeNavLabel.toLowerCase()}...
            </div>
          ) : tab === 'overview' && totals ? (
            <div className="space-y-6">
              {/* Exactly four primary statistics */}
              <section aria-label="Primary statistics" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  {
                    label: 'Total Users',
                    value: totals.totalUsers,
                    icon: Users,
                    tone: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300',
                  },
                  {
                    label: 'Open Lost Items',
                    value: totals.openLostItems,
                    icon: SearchX,
                    tone: 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
                  },
                  {
                    label: 'Open Found Items',
                    value: totals.openFoundItems,
                    icon: PackageCheck,
                    tone: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
                  },
                  {
                    label: 'Pending Abuse Reports',
                    value: totals.openAbuseReports,
                    icon: ShieldAlert,
                    tone: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
                  },
                ].map(({ label, value, icon: Icon, tone }) => (
                  <div
                    key={label}
                    className="flex items-center justify-between rounded-2xl border border-border-subtle bg-bg-card p-5"
                  >
                    <div>
                      <p className="text-xs font-medium text-text-secondary">{label}</p>
                      <p className="mt-1.5 text-3xl font-bold tracking-tight text-text-primary">{value}</p>
                    </div>
                    <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${tone}`}>
                      <Icon className="h-5 w-5" />
                    </span>
                  </div>
                ))}
              </section>

              {/* Report status breakdown + Reports by category */}
              <div className="grid gap-4 lg:grid-cols-2">
                <section className="rounded-2xl border border-border-subtle bg-bg-card p-5">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-text-primary">Report Status Breakdown</h2>
                    <span className="text-xs text-text-secondary">{totals.totalReports} total</span>
                  </div>
                  <div className="mt-5 space-y-4">
                    {[
                      { label: 'Open', count: totals.openReports, barClass: 'bg-emerald-500' },
                      { label: 'Resolved', count: totals.resolvedReports, barClass: 'bg-sky-500' },
                      { label: 'Expired', count: totals.expiredReports, barClass: 'bg-slate-400 dark:bg-slate-600' },
                    ].map((row) => {
                      const pct = totals.totalReports > 0 ? Math.round((row.count / statusTotal) * 100) : 0;
                      return (
                        <div key={row.label} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-text-primary">{row.label}</span>
                            <span className="text-text-secondary">
                              <strong className="font-semibold text-text-primary">{row.count}</strong> ({pct}%)
                            </span>
                          </div>
                          <div className="h-2 overflow-hidden rounded-full bg-bg-muted">
                            <div
                              className={`h-full rounded-full transition-all ${row.barClass}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                <section className="rounded-2xl border border-border-subtle bg-bg-card p-5">
                  <h2 className="text-sm font-semibold text-text-primary">Reports by Category</h2>
                  <div className="mt-4 space-y-3">
                    {(stats.byCategory || []).length === 0 ? (
                      <p className="py-6 text-center text-xs text-text-secondary">No item reports recorded yet.</p>
                    ) : (
                      stats.byCategory.map((row) => (
                        <div key={row.category} className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="text-text-primary">{CATEGORY_LABELS[row.category] || row.category}</span>
                            <span className="font-semibold text-text-primary">{row.count}</span>
                          </div>
                          <div className="h-2 overflow-hidden rounded-full bg-bg-muted">
                            <div
                              className="h-full rounded-full bg-primary"
                              style={{ width: `${Math.round((row.count / maxCatCount) * 100)}%` }}
                            />
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </section>
              </div>

              {/* Recent administrative activity */}
              <section className="overflow-hidden rounded-2xl border border-border-subtle bg-bg-card">
                <div className="border-b border-border-subtle px-5 py-4">
                  <h2 className="text-sm font-semibold text-text-primary">Recent Administrative Activity</h2>
                </div>
                {(stats.recentAuditLogs || []).length === 0 ? (
                  <p className="px-5 py-8 text-center text-xs text-text-secondary">
                    No administrative actions recorded yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-border-subtle bg-bg-muted/50 text-text-secondary">
                        <tr>
                          <th className="px-5 py-3 font-semibold">Action</th>
                          <th className="px-5 py-3 font-semibold">Admin</th>
                          <th className="px-5 py-3 font-semibold">Change</th>
                          <th className="px-5 py-3 font-semibold">Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-subtle">
                        {stats.recentAuditLogs.map((log) => (
                          <tr key={log.id} className="hover:bg-bg-muted/30">
                            <td className="px-5 py-3 font-medium text-text-primary">
                              {formatActionLabel(log.action)}
                            </td>
                            <td className="px-5 py-3 text-text-secondary">{log.adminName}</td>
                            <td className="px-5 py-3 text-text-secondary">
                              {log.previousState} → {log.newState}
                            </td>
                            <td className="whitespace-nowrap px-5 py-3 text-text-secondary">
                              {formatShortDate(log.createdAt)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <p className="flex items-center gap-2 rounded-xl border border-border-subtle bg-bg-card px-4 py-3 text-xs text-text-secondary">
                <Lock className="h-3.5 w-3.5 shrink-0 text-primary" />
                Private user conversations are strictly inaccessible to administrators. Only explicitly submitted abuse reports appear under Abuse Reports.
              </p>
            </div>
          ) : tab === 'users' ? (
            <div className="overflow-hidden rounded-2xl border border-border-subtle bg-bg-card">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border-subtle bg-bg-muted/50 text-text-secondary">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Name</th>
                      <th className="px-4 py-3 font-semibold">Email</th>
                      <th className="px-4 py-3 font-semibold">Role</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold">Joined</th>
                      <th className="px-4 py-3 text-right font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {users.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-text-secondary">
                          No matching users found.
                        </td>
                      </tr>
                    ) : (
                      users.map((u) => (
                        <tr key={u.id} className="hover:bg-bg-muted/30">
                          <td className="px-4 py-3 font-medium text-text-primary">{u.name}</td>
                          <td className="px-4 py-3 text-text-secondary">{u.email}</td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                                u.role === 'admin'
                                  ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300'
                                  : 'bg-bg-muted text-text-secondary'
                              }`}
                            >
                              {u.role}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                u.isActive
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                  : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                              }`}
                            >
                              {u.isActive ? 'Active' : 'Suspended'}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-text-secondary">
                            {formatShortDate(u.createdAt)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => openToggleUserModal(u)}
                              className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                u.isActive
                                  ? 'border-rose-200 text-rose-700 hover:bg-rose-50 dark:border-rose-900/60 dark:text-rose-300 dark:hover:bg-rose-950/40'
                                  : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-900/60 dark:text-emerald-300 dark:hover:bg-emerald-950/40'
                              }`}
                            >
                              {u.isActive ? 'Suspend' : 'Reactivate'}
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : tab === 'reports' ? (
            items.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-border-subtle bg-bg-card p-10 text-center text-xs text-text-secondary">
                No matching reports found.
              </p>
            ) : (
              <div className="space-y-3">
                {items.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border-subtle bg-bg-card p-4 text-xs"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                            item.type === 'lost'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                              : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                          }`}
                        >
                          {item.type}
                        </span>
                        <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${ITEM_STATUS_STYLES[item.status] || ITEM_STATUS_STYLES.expired}`}>
                          {ITEM_STATUS_LABELS[item.status] || item.status}
                        </span>
                        {item.isHidden && (
                          <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                            Hidden
                          </span>
                        )}
                      </div>
                      <p className="truncate text-sm font-semibold text-text-primary">{item.title}</p>
                      <p className="text-text-secondary">
                        {CATEGORY_LABELS[item.category] || item.category} · {item.location} · Reported {formatShortDate(item.createdAt)}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => openModerateModal(item, item.isHidden ? 'unhide' : 'hide')}
                        className="rounded-lg border border-border-subtle px-3 py-1.5 font-semibold text-text-primary hover:bg-bg-muted"
                      >
                        {item.isHidden ? 'Unhide' : 'Hide'}
                      </button>
                      {item.status === 'open' && (
                        <button
                          type="button"
                          onClick={() => openModerateModal(item, 'expire')}
                          className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
                        >
                          Expire
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : tab === 'abuse' ? (
            abuseReports.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-border-subtle bg-bg-card p-10 text-center text-xs text-text-secondary">
                No abuse reports submitted.
              </p>
            ) : (
              <div className="space-y-3">
                {abuseReports.map((r) => (
                  <div
                    key={r.id}
                    className="space-y-3 rounded-2xl border border-border-subtle bg-bg-card p-5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-text-primary">
                        Reported: {r.reportedUser?.name || 'User'} · By: {r.reporter?.name || 'User'}
                      </p>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase ${
                          r.status === 'open'
                            ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                            : r.status === 'reviewed'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-bg-muted text-text-secondary'
                        }`}
                      >
                        {r.status}
                      </span>
                    </div>
                    <p className="text-text-secondary">
                      <strong className="text-text-primary">Reason:</strong> {r.reason}
                    </p>
                    {r.reportedMessageExcerpt && (
                      <div className="rounded-xl border border-border-subtle bg-bg-main p-3 text-text-secondary">
                        <p className="font-semibold text-text-primary">Reported message excerpt:</p>
                        <p className="mt-1 whitespace-pre-wrap">{r.reportedMessageExcerpt}</p>
                        <p className="mt-1.5 text-[10px]">
                          Evidence auto-clears {formatShortDate(r.evidenceExpiresAt)}
                        </p>
                      </div>
                    )}
                    {r.resolutionNote && (
                      <p className="text-text-secondary">
                        <strong className="text-text-primary">Resolution:</strong> {r.resolutionNote}
                      </p>
                    )}
                    {r.status === 'open' && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => openReviewAbuseModal(r, 'reviewed')}
                          className="rounded-lg bg-primary px-3 py-1.5 font-semibold text-white hover:bg-primary-hover"
                        >
                          Mark Reviewed
                        </button>
                        <button
                          type="button"
                          onClick={() => openReviewAbuseModal(r, 'dismissed')}
                          className="rounded-lg border border-border-subtle px-3 py-1.5 font-semibold text-text-primary hover:bg-bg-muted"
                        >
                          Dismiss
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )
          ) : logs.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-border-subtle bg-bg-card p-10 text-center text-xs text-text-secondary">
              No audit logs recorded yet.
            </p>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-border-subtle bg-bg-card">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border-subtle bg-bg-muted/50 text-text-secondary">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Action</th>
                      <th className="px-4 py-3 font-semibold">Admin</th>
                      <th className="px-4 py-3 font-semibold">Target</th>
                      <th className="px-4 py-3 font-semibold">Change</th>
                      <th className="px-4 py-3 font-semibold">Reason</th>
                      <th className="px-4 py-3 font-semibold">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {logs.map((l) => (
                      <tr key={l.id} className="hover:bg-bg-muted/30">
                        <td className="px-4 py-3 font-medium text-text-primary">
                          {formatActionLabel(l.action)}
                        </td>
                        <td className="px-4 py-3 text-text-secondary">{l.adminName}</td>
                        <td className="px-4 py-3 uppercase text-text-secondary">{l.targetType}</td>
                        <td className="px-4 py-3 text-text-secondary">
                          {l.previousState} → {l.newState}
                        </td>
                        <td className="max-w-xs truncate px-4 py-3 text-text-secondary">{l.reason || '—'}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-text-secondary">
                          {formatShortDate(l.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </main>
      </div>

      <ReasonModal
        config={modalConfig}
        isSubmitting={modalSubmitting}
        onCancel={() => setModalConfig(null)}
        onConfirm={handleConfirmModal}
      />
    </div>
  );
}
