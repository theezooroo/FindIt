import { useState } from 'react';
import { Eye, EyeOff, Info, Lock, Mail, MapPin } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';

export default function LoginPage() {
  const location = useLocation();
  const redirectedFromApp = Boolean(location.state?.authRequired);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

  const handleSubmit = (event) => {
    event.preventDefault();
    setStatusMessage(
      'Account sign-in will connect to secure backend authentication (JWT, bcrypt and HTTP-only cookies) in Phase 3.'
    );
  };

  return (
    <section className="mx-auto flex min-h-[calc(100vh-13rem)] max-w-md flex-col justify-center px-4 py-12 sm:px-6">
      <div className="rounded-2xl border border-border-subtle bg-bg-card p-6 shadow-sm sm:p-8">
        <div className="text-center">
          <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-white shadow-xs">
            <MapPin className="h-5 w-5" strokeWidth={2.2} />
          </span>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-text-primary">
            Welcome back
          </h1>
          <p className="mt-1.5 text-sm text-text-secondary">
            Sign in to access your FindIt campus account.
          </p>
        </div>

        {redirectedFromApp && (
          <div
            role="status"
            className="mt-5 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200"
          >
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Please sign in to access the FindIt campus application. Authentication will be
              enabled in Phase 3.
            </span>
          </div>
        )}

        {statusMessage && (
          <div
            role="status"
            aria-live="polite"
            className="mt-5 flex items-start gap-2.5 rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-xs leading-relaxed text-indigo-800 dark:border-indigo-900/70 dark:bg-indigo-950/60 dark:text-indigo-200"
          >
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{statusMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="login-email"
              className="block text-sm font-medium text-text-primary"
            >
              Email address
            </label>
            <div className="relative mt-1.5">
              <Mail
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary"
                aria-hidden="true"
              />
              <input
                id="login-email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@campus.edu"
                className="h-11 w-full rounded-xl border border-border-subtle bg-bg-main pl-10 pr-4 text-sm text-text-primary placeholder:text-text-secondary focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-sm font-medium text-text-primary"
            >
              Password
            </label>
            <div className="relative mt-1.5">
              <Lock
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary"
                aria-hidden="true"
              />
              <input
                id="login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Enter your password"
                className="h-11 w-full rounded-xl border border-border-subtle bg-bg-main pl-10 pr-11 text-sm text-text-primary placeholder:text-text-secondary focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
              <button
                type="button"
                onClick={() => setShowPassword((visible) => !visible)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-text-secondary transition-colors hover:bg-bg-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-primary text-sm font-semibold text-white transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-bg-card"
          >
            Sign In
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-text-secondary">
          New to FindIt?{' '}
          <Link
            to="/register"
            className="font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            Create an account
          </Link>
        </p>
      </div>
    </section>
  );
}
