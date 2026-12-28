import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Backpack,
  BookOpen,
  Compass,
  CreditCard,
  FilePlus2,
  KeyRound,
  Package,
  SearchCheck,
  ShieldCheck,
  Shirt,
  SlidersHorizontal,
  Smartphone,
  Upload,
  Users,
  Wallet,
  Watch,
  CheckCircle2,
  FileSearch,
} from 'lucide-react';
import HeroIllustration from '../components/HeroIllustration.jsx';

const FEATURES = [
  {
    title: 'Easy Lost Item Reporting',
    description:
      'Designed so students can submit clear details, campus location, date and optional photos in under a minute.',
    icon: FilePlus2,
    tone: 'bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300',
  },
  {
    title: 'Found Item Discovery',
    description:
      'Browse organized found-item reports submitted by fellow students and staff across campus buildings.',
    icon: Compass,
    tone: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300',
  },
  {
    title: 'Secure Ownership Verification',
    description:
      'Private identifying details stay hidden from public view and are used to confirm genuine ownership claims.',
    icon: ShieldCheck,
    tone: 'bg-indigo-100 text-primary dark:bg-indigo-950/80 dark:text-indigo-300',
  },
  {
    title: 'Smart Search and Filters',
    description:
      'Quickly narrow down reports by keyword, category, color, campus location, date range and current status.',
    icon: SlidersHorizontal,
    tone: 'bg-sky-100 text-sky-700 dark:bg-sky-950/70 dark:text-sky-300',
  },
  {
    title: 'Campus Community',
    description:
      'Built exclusively around campus life so students can help each other return everyday essentials with trust.',
    icon: Users,
    tone: 'bg-violet-100 text-violet-700 dark:bg-violet-950/70 dark:text-violet-300',
  },
  {
    title: 'Safe Item Recovery',
    description:
      'Structured claim approvals and handover confirmation encourage safe exchanges without exposing personal contacts.',
    icon: CheckCircle2,
    tone: 'bg-teal-100 text-teal-700 dark:bg-teal-950/70 dark:text-teal-300',
  },
];

const STEPS = [
  {
    number: '01',
    title: 'Report',
    description:
      'Report a lost belonging or an item you found on campus with clear public details and optional photos.',
    icon: Upload,
  },
  {
    number: '02',
    title: 'Discover',
    description:
      'Browse and search reported items using categories, locations, colors, dates and status filters.',
    icon: FileSearch,
  },
  {
    number: '03',
    title: 'Recover',
    description:
      'Verify ownership through a private claim and coordinate a safe handover at a public campus spot.',
    icon: SearchCheck,
  },
];

const CATEGORIES = [
  {
    name: 'Electronics',
    hint: 'Phones, laptops & earbuds',
    icon: Smartphone,
    tone: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/80 dark:text-indigo-300',
  },
  {
    name: 'Wallets',
    hint: 'Purses & card holders',
    icon: Wallet,
    tone: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300',
  },
  {
    name: 'ID Cards',
    hint: 'Student & library cards',
    icon: CreditCard,
    tone: 'bg-sky-100 text-sky-700 dark:bg-sky-950/70 dark:text-sky-300',
  },
  {
    name: 'Keys',
    hint: 'Room, bike & locker keys',
    icon: KeyRound,
    tone: 'bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300',
  },
  {
    name: 'Bags',
    hint: 'Backpacks, totes & cases',
    icon: Backpack,
    tone: 'bg-violet-100 text-violet-700 dark:bg-violet-950/70 dark:text-violet-300',
  },
  {
    name: 'Books',
    hint: 'Textbooks & notebooks',
    icon: BookOpen,
    tone: 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300',
  },
  {
    name: 'Accessories',
    hint: 'Watches, glasses & jewelry',
    icon: Watch,
    tone: 'bg-teal-100 text-teal-700 dark:bg-teal-950/70 dark:text-teal-300',
  },
  {
    name: 'Clothing',
    hint: 'Jackets, caps & scarves',
    icon: Shirt,
    tone: 'bg-orange-100 text-orange-700 dark:bg-orange-950/70 dark:text-orange-300',
  },
  {
    name: 'Other',
    hint: 'Bottles, umbrellas & more',
    icon: Package,
    tone: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    spanClass: 'min-[400px]:col-span-2 sm:col-span-1',
  },
];

export default function HomePage() {
  const scrollToHowItWorks = (event) => {
    event.preventDefault();
    const target = document.querySelector('#how-it-works');
    if (target) {
      target.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <div>
      {/* Hero section — split layout */}
      <section className="border-b border-border-subtle">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-14 pt-10 sm:px-6 sm:pb-20 sm:pt-14 lg:grid-cols-12 lg:gap-12 lg:px-8 lg:py-20">
          <div className="lg:col-span-6">
            <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-primary dark:border-indigo-900/70 dark:bg-indigo-950/60 dark:text-indigo-300">
              Built for Campus Life
            </span>

            <h1 className="mt-5 text-4xl font-bold leading-[1.12] tracking-tight text-text-primary sm:text-5xl">
              Lost Something?
              <span className="mt-1 block text-primary">Let&apos;s Find It.</span>
            </h1>

            <p className="mt-5 max-w-xl text-base leading-relaxed text-text-secondary sm:text-lg">
              FindIt connects your campus community to help you report, discover and recover lost
              belongings &mdash; all in one secure platform.
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Link
                to="/register"
                className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-primary px-6 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-bg-main"
              >
                Get Started
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>

              <a
                href="#how-it-works"
                onClick={scrollToHowItWorks}
                className="inline-flex h-12 items-center justify-center rounded-xl border border-border-subtle bg-bg-card px-6 text-sm font-semibold text-text-primary transition-colors hover:bg-bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                How It Works
              </a>
            </div>
          </div>

          <div className="lg:col-span-6">
            <HeroIllustration />
          </div>
        </div>
      </section>

      {/* Features section */}
      <section
        id="features"
        className="scroll-mt-16 border-b border-border-subtle bg-bg-card/50"
      >
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
              Everything designed for trusted recovery
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-text-secondary sm:text-base">
              Built around clarity, privacy and safe student-to-student handovers across campus.
            </p>
          </div>

          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ title, description, icon: Icon, tone }) => (
              <article
                key={title}
                className="group rounded-2xl border border-border-subtle bg-bg-card p-6 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-sm"
              >
                <span className={`inline-flex h-11 w-11 items-center justify-center rounded-xl ${tone}`}>
                  <Icon className="h-5 w-5" strokeWidth={2} />
                </span>
                <h3 className="mt-4 text-base font-semibold text-text-primary">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-text-secondary">{description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* How It Works section */}
      <section id="how-it-works" className="scroll-mt-16 border-b border-border-subtle">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
              How It Works
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-text-secondary sm:text-base">
              Three straightforward steps to reconnect students with their misplaced belongings.
            </p>
          </div>

          <div className="relative mt-12 grid gap-6 md:grid-cols-3">
            {/* Subtle desktop progression line behind step badges */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-[16%] right-[16%] top-12 hidden h-px bg-border-subtle md:block"
            />

            {STEPS.map(({ number, title, description, icon: Icon }) => (
              <article
                key={number}
                className="relative flex flex-col items-center rounded-2xl border border-border-subtle bg-bg-card p-7 text-center shadow-xs"
              >
                <div className="relative z-10 flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-white shadow-xs">
                  <Icon className="h-5 w-5" strokeWidth={2.2} />
                </div>
                <span className="mt-4 text-xs font-semibold uppercase tracking-widest text-primary">
                  Step {number}
                </span>
                <h3 className="mt-1.5 text-lg font-semibold text-text-primary">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-text-secondary">{description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Campus Categories section (informational only) */}
      <section className="border-b border-border-subtle bg-bg-card/50">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
              Everyday Campus Categories
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-text-secondary sm:text-base">
              Common belongings students misplace across classrooms, libraries, hostels and cafeterias.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-4 min-[400px]:grid-cols-2 sm:grid-cols-3">
            {CATEGORIES.map(({ name, hint, icon: Icon, tone, spanClass = '' }) => (
              <div
                key={name}
                className={`flex items-center gap-4 rounded-2xl border border-border-subtle bg-bg-card p-4 transition-colors hover:border-border-subtle sm:p-5 ${spanClass}`}
              >
                <span
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${tone}`}
                >
                  <Icon className="h-5 w-5" strokeWidth={2} />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-text-primary">{name}</p>
                  <p className="mt-0.5 text-xs text-text-secondary">{hint}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Final Call-to-Action section */}
      <section className="px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
        <div className="mx-auto max-w-4xl rounded-3xl border border-border-subtle bg-bg-card px-6 py-12 text-center shadow-sm sm:px-12 sm:py-16">
          <h2 className="text-2xl font-bold tracking-tight text-text-primary sm:text-4xl">
            Lost Items. Found Together.
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-text-secondary sm:text-base">
            Be part of a campus community that helps everyone recover what matters.
          </p>
          <div className="mt-8 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
            <Link
              to="/register"
              className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-primary px-6 text-sm font-semibold text-white transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-bg-card"
            >
              Join FindIt
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              to="/login"
              className="inline-flex h-12 items-center justify-center rounded-xl border border-border-subtle bg-bg-main px-6 text-sm font-semibold text-text-primary transition-colors hover:bg-bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              Sign In
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
