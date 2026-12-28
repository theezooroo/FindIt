import {
  Backpack,
  CreditCard,
  Headphones,
  KeyRound,
  MapPin,
  Search,
  Wallet,
} from 'lucide-react';

export default function HeroIllustration() {
  return (
    <div
      className="relative mx-auto w-full max-w-[460px] select-none py-4"
      aria-hidden="true"
    >
      {/* Campus map canvas backdrop */}
      <div className="relative aspect-[4/3.6] w-full overflow-hidden rounded-3xl border border-border-subtle bg-bg-card shadow-sm">
        {/* Lightweight inline SVG campus grid & pathways */}
        <svg
          viewBox="0 0 460 414"
          className="absolute inset-0 h-full w-full text-slate-300/70 dark:text-slate-700/50"
          fill="none"
        >
          <defs>
            <pattern
              id="campus-dots"
              width="24"
              height="24"
              patternUnits="userSpaceOnUse"
            >
              <circle cx="2" cy="2" r="1.2" fill="currentColor" />
            </pattern>
          </defs>
          <rect width="460" height="414" fill="url(#campus-dots)" />

          {/* Subtle stylized campus walkways */}
          <path
            d="M-10 310 C 90 250, 170 290, 250 205 C 330 120, 390 140, 470 75"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeDasharray="6 6"
            className="text-indigo-200 dark:text-indigo-900/80"
          />
          <path
            d="M75 -10 C 95 110, 195 145, 225 210 C 255 275, 315 335, 390 424"
            stroke="currentColor"
            strokeWidth="2"
            strokeDasharray="5 7"
            className="text-emerald-200/80 dark:text-emerald-900/60"
          />

          {/* Soft concentric rings around central discovery emblem */}
          <circle
            cx="230"
            cy="205"
            r="72"
            className="stroke-indigo-100 dark:stroke-indigo-900/60"
            strokeWidth="1.5"
          />
          <circle
            cx="230"
            cy="205"
            r="116"
            className="stroke-slate-200/80 dark:stroke-slate-700/50"
            strokeWidth="1.25"
            strokeDasharray="4 6"
          />
          <circle
            cx="230"
            cy="205"
            r="158"
            className="stroke-slate-200/50 dark:stroke-slate-800/70"
            strokeWidth="1"
          />
        </svg>

        {/* Central Magnifying Glass + Pin focal badge */}
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <div className="relative flex h-24 w-24 items-center justify-center rounded-2xl border border-indigo-200/80 bg-indigo-50/90 shadow-md dark:border-indigo-800/70 dark:bg-indigo-950/80 sm:h-28 sm:w-28">
            <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-primary text-white shadow-sm sm:h-16 sm:w-16">
              <Search className="h-7 w-7 sm:h-8 sm:w-8" strokeWidth={2.2} />
            </div>
            {/* Small location pin accent */}
            <span className="absolute -right-3 -top-3 flex h-9 w-9 items-center justify-center rounded-full border-2 border-bg-card bg-secondary text-white shadow-sm">
              <MapPin className="h-4 w-4" strokeWidth={2.4} />
            </span>
          </div>
        </div>

        {/* Top-left floating card: Backpack */}
        <div className="animate-float-slow absolute left-3 top-4 sm:left-5 sm:top-6">
          <div className="flex items-center gap-2.5 rounded-2xl border border-border-subtle bg-bg-card px-3 py-2.5 shadow-sm sm:px-3.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-primary dark:bg-indigo-950 dark:text-indigo-300">
              <Backpack className="h-[18px] w-[18px]" strokeWidth={2} />
            </span>
            <div className="leading-tight">
              <p className="text-xs font-semibold text-text-primary">Backpack</p>
              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-600 dark:text-amber-400">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-lost" />
                Lost
              </span>
            </div>
          </div>
        </div>

        {/* Top-right floating card: Student ID card (stylized lines, no personal info) */}
        <div className="animate-float-delayed absolute right-3 top-7 sm:right-5 sm:top-8">
          <div className="w-[126px] rounded-2xl border border-border-subtle bg-bg-card p-2.5 shadow-sm sm:w-[144px] sm:p-3">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                <CreditCard className="h-4 w-4" strokeWidth={2} />
              </span>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700" />
                <div className="h-1.5 w-2/3 rounded-full bg-slate-200/80 dark:bg-slate-700/70" />
              </div>
            </div>
            <div className="mt-2 flex items-center justify-between">
              <span className="text-[11px] font-semibold text-text-primary">Student ID</span>
              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                <span className="h-1.5 w-1.5 rounded-full bg-secondary" />
                Found
              </span>
            </div>
          </div>
        </div>

        {/* Middle-left floating pill: Keys */}
        <div className="animate-float-delayed absolute left-4 top-[46%] sm:left-6">
          <div className="flex items-center gap-2 rounded-xl border border-border-subtle bg-bg-card px-2.5 py-2 shadow-sm sm:px-3">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-950/80 dark:text-amber-300">
              <KeyRound className="h-4 w-4" strokeWidth={2} />
            </span>
            <span className="text-xs font-semibold text-text-primary">Keys</span>
          </div>
        </div>

        {/* Bottom-left floating card: Headphones */}
        <div className="animate-float-slow absolute bottom-4 left-3 sm:bottom-6 sm:left-6">
          <div className="flex items-center gap-2.5 rounded-2xl border border-border-subtle bg-bg-card px-3 py-2.5 shadow-sm sm:px-3.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-700 dark:bg-sky-950/80 dark:text-sky-300">
              <Headphones className="h-[18px] w-[18px]" strokeWidth={2} />
            </span>
            <div className="leading-tight">
              <p className="text-xs font-semibold text-text-primary">Headphones</p>
              <p className="text-[10px] text-text-secondary">Electronics</p>
            </div>
          </div>
        </div>

        {/* Bottom-right floating card: Wallet */}
        <div className="animate-float-delayed absolute bottom-6 right-3 sm:bottom-8 sm:right-6">
          <div className="flex items-center gap-2.5 rounded-2xl border border-border-subtle bg-bg-card px-3 py-2.5 shadow-sm sm:px-3.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/80 dark:text-emerald-300">
              <Wallet className="h-[18px] w-[18px]" strokeWidth={2} />
            </span>
            <div className="leading-tight">
              <p className="text-xs font-semibold text-text-primary">Wallet</p>
              <p className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                Safe Recovery
              </p>
            </div>
          </div>
        </div>

        {/* Small floating campus pin badge on middle-right */}
        <div className="animate-float-slow absolute right-5 top-[48%] hidden sm:block">
          <div className="flex h-10 w-10 items-center justify-center rounded-full border border-border-subtle bg-bg-card text-amber-lost shadow-sm">
            <MapPin className="h-5 w-5" strokeWidth={2.2} />
          </div>
        </div>
      </div>
    </div>
  );
}
