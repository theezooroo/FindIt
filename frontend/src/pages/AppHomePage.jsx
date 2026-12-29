import { useEffect, useState } from 'react';
import { CheckCircle2, LogOut, ShieldCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { fetchCurrentUser } from '../services/api.js';

export default function AppHomePage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [profile, setProfile] = useState(user);

  useEffect(() => {
    let active = true;

    async function loadProfile() {
      try {
        const response = await fetchCurrentUser();
        if (active && response?.data?.user) {
          setProfile(response.data.user);
        }
      } catch {
        // Response interceptor handles 401 refresh/logout cleanly.
      }
    }

    void loadProfile();

    return () => {
      active = false;
    };
  }, []);

  const handleSignOut = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <section className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="rounded-2xl border border-border-subtle bg-bg-card p-6 shadow-sm sm:p-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Verified Account
            </span>
            <h1 className="mt-3 text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
              Welcome, {profile?.name || 'FindIt User'}
            </h1>
            <p className="mt-1 text-sm text-text-secondary break-all">{profile?.email}</p>
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-border-subtle bg-bg-main px-4 text-sm font-semibold text-text-primary transition-colors hover:bg-bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-border-subtle bg-bg-main p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-text-primary">
              <ShieldCheck className="h-4 w-4 text-primary" />
              Account Security
            </div>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-text-secondary">Role</dt>
                <dd className="rounded-md bg-bg-card px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-text-primary border border-border-subtle">
                  {profile?.role || 'user'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-text-secondary">Email verification</dt>
                <dd className="font-medium text-emerald-600 dark:text-emerald-400">
                  {profile?.isEmailVerified ? 'Verified' : 'Pending'}
                </dd>
              </div>
            </dl>
          </div>

          <div className="rounded-xl border border-dashed border-border-subtle bg-bg-main p-5">
            <h2 className="text-sm font-semibold text-text-primary">Coming Next — Phase 4</h2>
            <p className="mt-2 text-sm leading-relaxed text-text-secondary">
              Authentication and protected sessions are now active. Item reporting, image
              uploads, search, filters and discovery will be added in Phase 4.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
