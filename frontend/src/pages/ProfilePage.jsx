import { CheckCircle2, LogOut, Mail, ShieldCheck, User } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { getUserInitials } from '../layouts/AuthenticatedLayout.jsx';

export default function ProfilePage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const initials = getUserInitials(user?.name);

  const handleSignOut = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-text-primary">My Profile</h1>
        <p className="mt-1 text-sm text-text-secondary">
          Your authenticated FindIt account details.
        </p>
      </div>

      <section className="rounded-2xl border border-border-subtle bg-bg-card p-6 sm:p-8">
        <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
          <span
            aria-hidden="true"
            className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-primary text-xl font-bold tracking-wide text-white shadow-xs"
          >
            {initials}
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-xl font-semibold text-text-primary">
              {user?.name || 'FindIt User'}
            </h2>
            <p className="mt-0.5 break-all text-sm text-text-secondary">{user?.email}</p>
          </div>
        </div>

        <dl className="mt-6 divide-y divide-border-subtle border-t border-border-subtle text-sm">
          <div className="flex flex-col gap-1 py-4 sm:flex-row sm:items-center sm:justify-between">
            <dt className="flex items-center gap-2 font-medium text-text-secondary">
              <User className="h-4 w-4" aria-hidden="true" />
              Full name
            </dt>
            <dd className="font-medium text-text-primary">{user?.name}</dd>
          </div>

          <div className="flex flex-col gap-1 py-4 sm:flex-row sm:items-center sm:justify-between">
            <dt className="flex items-center gap-2 font-medium text-text-secondary">
              <Mail className="h-4 w-4" aria-hidden="true" />
              Email address
            </dt>
            <dd className="break-all font-medium text-text-primary">{user?.email}</dd>
          </div>

          <div className="flex flex-col gap-1 py-4 sm:flex-row sm:items-center sm:justify-between">
            <dt className="flex items-center gap-2 font-medium text-text-secondary">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              Email verification
            </dt>
            <dd>
              {user?.isEmailVerified ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Verified
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                  Pending
                </span>
              )}
            </dd>
          </div>
        </dl>

        <div className="mt-6 flex flex-wrap gap-3 border-t border-border-subtle pt-6">
          {user?.role === 'admin' && (
            <Link
              to="/admin"
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-white transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:w-auto"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              Admin Console
            </Link>
          )}
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-5 text-sm font-semibold text-rose-700 transition-colors hover:bg-rose-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 sm:w-auto dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-950/70"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sign Out
          </button>
        </div>
      </section>
    </div>
  );
}
