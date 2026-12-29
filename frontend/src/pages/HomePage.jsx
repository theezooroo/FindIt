import { ArrowRight, FileSearch, SearchCheck, Upload } from 'lucide-react';
import { Link } from 'react-router-dom';
import HeroIllustration from '../components/HeroIllustration.jsx';

const STEPS = [
  {
    number: '01',
    title: 'Report',
    description: 'Post a lost or found item with key details and optional photos.',
    icon: Upload,
  },
  {
    number: '02',
    title: 'Discover',
    description: 'Search and filter campus reports by category, location and date.',
    icon: FileSearch,
  },
  {
    number: '03',
    title: 'Recover',
    description: 'Verify ownership privately and coordinate a safe handover.',
    icon: SearchCheck,
  },
];

export default function HomePage() {
  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
      {/* Hero section */}
      <section className="grid items-center gap-10 pb-12 pt-10 sm:gap-12 sm:pb-16 sm:pt-14 lg:grid-cols-12 lg:py-16">
        <div className="lg:col-span-6">
          <span className="inline-flex items-center rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-primary dark:bg-indigo-950/60 dark:text-indigo-300">
            Built for Campus Life
          </span>

          <h1 className="mt-5 text-4xl font-bold leading-[1.08] tracking-tight text-text-primary sm:text-5xl lg:text-6xl">
            Lost Something?
            <span className="mt-1 block text-primary">Let&apos;s Find It.</span>
          </h1>

          <p className="mt-5 max-w-md text-base leading-relaxed text-text-secondary sm:text-lg">
            Report, discover and securely recover misplaced belongings across your campus.
          </p>

          <div className="mt-8">
            <Link
              to="/register"
              className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-primary px-7 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-bg-main"
            >
              Get Started
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>

        <div className="lg:col-span-6">
          <HeroIllustration />
        </div>
      </section>

      {/* Compact How It Works strip — no heavy bordered cards */}
      <section
        id="how-it-works"
        aria-labelledby="how-it-works-heading"
        className="border-t border-border-subtle/70 py-10 sm:py-12"
      >
        <h2
          id="how-it-works-heading"
          className="text-xs font-semibold uppercase tracking-widest text-text-secondary"
        >
          How It Works
        </h2>

        <div className="mt-6 grid gap-8 sm:grid-cols-3 sm:gap-10">
          {STEPS.map(({ number, title, description, icon: Icon }) => (
            <div key={number} className="flex items-start gap-3.5">
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Icon className="h-[18px] w-[18px]" strokeWidth={2.2} />
              </span>
              <div>
                <p className="flex items-baseline gap-2">
                  <span className="text-xs font-semibold text-primary">{number}</span>
                  <span className="text-base font-semibold text-text-primary">{title}</span>
                </p>
                <p className="mt-1 text-sm leading-relaxed text-text-secondary">{description}</p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
