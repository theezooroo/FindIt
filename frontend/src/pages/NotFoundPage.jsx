import { ArrowLeft, Compass } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';

export default function NotFoundPage() {
  const { pathname } = useLocation();
  const isAppRoute = pathname.startsWith('/app');

  return (
    <section className="mx-auto flex max-w-lg flex-col items-center px-4 py-20 text-center sm:px-6">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
        <Compass className="h-7 w-7" />
      </span>
      <p className="mt-5 text-sm font-semibold uppercase tracking-wider text-primary">404</p>
      <h1 className="mt-2 text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
        Page not found
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-text-secondary">
        The page you are looking for does not exist yet or may have been moved.
      </p>
      <Link
        to={isAppRoute ? '/app' : '/'}
        className="mt-7 inline-flex h-11 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-white transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-bg-main"
      >
        <ArrowLeft className="h-4 w-4" />
        {isAppRoute ? 'Back to Dashboard' : 'Back to Home'}
      </Link>
    </section>
  );
}
