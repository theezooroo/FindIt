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
      <div className="relative aspect-[4/4.2] w-full overflow-hidden rounded-3xl border border-border-subtle bg-bg-card shadow-sm sm:aspect-[4/3.6]">
        {/* Lightweight inline SVG campus grid & pathways */}
        <svg
          viewBox="0 0 460 414"
          preserveAspectRatio="xMidYMid slice"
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
          <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-indigo-200/80 bg-indigo-50/90 shadow-md dark:border-indigo-800/70 dark:bg-indigo-950/80 sm:h-28 sm:w-28">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-white shadow-sm sm:h-16 sm:w-16">
              <Search className="h-5 w-5 sm:h-8 sm:w-8" strokeWidth={2.2} />
            </div>
            {/* Small location pin accent */}
            <span className="absolute -right-2.5 -top-2.5 flex h-7 w-7 items-center justify-center rounded-full border-2 border-bg-card bg-secondary text-white shadow-sm sm:-right-3 sm:-top-3 sm:h-9 sm:w-9">
              <MapPin className="h-3.5 w-3.5 sm:h-4 sm:w-4" strokeWidth={2.4} />
            </span>
          </div>
        </div>

        {/* Top-left floating card: Backpack */}
        <div className="animate-float-slow absolute left-2.5 top-3 sm:left-5 sm:top-6">
          <div className="flex items-center gap-2 rounded-xl border border-border-subtle bg-bg-card px-2 py-1.5 shadow-sm sm:gap-2.5 sm:rounded-2xl sm:px-3.5 sm:py-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-100 text-primary dark:bg-indigo-950 dark:text-indigo-300 sm:h-9 sm:w-9 sm:rounded-xl">
              <Backpack className="h-3.5 w-3.5 sm:h-[18px] sm:w-[18px]" strokeWidth={2} />
            </span>
            <div className="leading-tight">
              <p className="text-[11px] font-semibold text-text-primary sm:text-xs">Backpack</p>
              <span className="inline-flex items-center gap-1 text-[9px] font-medium text-amber-600 dark:text-amber-400 sm:text-[10px]">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-lost" />
                Lost
              </span>
            </div>
          </div>
        </div>

        {/* Top-right floating card: Student ID card (stylized lines, no personal info) */}
        <div className="animate-float-delayed absolute right-2.5 top-3 sm:right-5 sm:top-8">
          <div className="w-[106px] rounded-xl border border-border-subtle bg-bg-card p-2 shadow-sm sm:w-[144px] sm:rounded-2xl sm:p-3">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 sm:h-8 sm:w-8 sm:rounded-lg">
                <CreditCard className="h-3.5 w-3.5 sm:h-4 sm:w-4" strokeWidth={2} />
              </span>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700" />
                <div className="h-1.5 w-2/3 rounded-full bg-slate-200/80 dark:bg-slate-700/70" />
              </div>
            </div>
            <div className="mt-1.5 flex items-center justify-between sm:mt-2">
              <span className="text-[10px] font-semibold text-text-primary sm:text-[11px]">Student ID</span>
              <span className="inline-flex items-center gap-1 text-[9px] font-medium text-emerald-600 dark:text-emerald-400 sm:text-[10px]">
                <span className="h-1.5 w-1.5 rounded-full bg-secondary" />
                Found
              </span>
            </div>
          </div>
        </div>

        {/* Middle-left floating pill: Keys */}
        <div className="animate-float-delayed absolute left-2.5 top-[44%] sm:left-6 sm:top-[46%]">
          <div className="flex items-center gap-1.5 rounded-xl border border-border-subtle bg-bg-card px-2 py-1.5 shadow-sm sm:gap-2 sm:px-3 sm:py-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-amber-100 text-amber-700 dark:bg-amber-950/80 dark:text-amber-300 sm:h-8 sm:w-8 sm:rounded-lg">
              <KeyRound className="h-3.5 w-3.5 sm:h-4 sm:w-4" strokeWidth={2} />
            </span>
            <span className="text-[11px] font-semibold text-text-primary sm:text-xs">Keys</span>
          </div>
        </div>

        {/* Bottom-left floating card: Headphones */}
        <div className="animate-float-slow absolute bottom-3 left-2.5 sm:bottom-6 sm:left-6">
          <div className="flex items-center gap-2 rounded-xl border border-border-subtle bg-bg-card px-2 py-1.5 shadow-sm sm:gap-2.5 sm:rounded-2xl sm:px-3.5 sm:py-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-sky-100 text-sky-700 dark:bg-sky-950/80 dark:text-sky-300 sm:h-9 sm:w-9 sm:rounded-xl">
              <Headphones className="h-3.5 w-3.5 sm:h-[18px] sm:w-[18px]" strokeWidth={2} />
            </span>
            <div className="leading-tight">
              <p className="text-[11px] font-semibold text-text-primary sm:text-xs">Headphones</p>
              <p className="text-[9px] text-text-secondary sm:text-[10px]">Electronics</p>
            </div>
          </div>
        </div>

        {/* Bottom-right floating card: Wallet */}
        <div className="animate-float-delayed absolute bottom-3 right-2.5 sm:bottom-8 sm:right-6">
          <div className="flex items-center gap-2 rounded-xl border border-border-subtle bg-bg-card px-2 py-1.5 shadow-sm sm:gap-2.5 sm:rounded-2xl sm:px-3.5 sm:py-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-950/80 dark:text-emerald-300 sm:h-9 sm:w-9 sm:rounded-xl">
              <Wallet className="h-3.5 w-3.5 sm:h-[18px] sm:w-[18px]" strokeWidth={2} />
            </span>
            <div className="leading-tight">
              <p className="text-[11px] font-semibold text-text-primary sm:text-xs">Wallet</p>
              <p className="text-[9px] font-medium text-emerald-600 dark:text-emerald-400 sm:text-[10px]">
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
