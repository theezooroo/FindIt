import { useState } from 'react';
import {
  Backpack,
  BookOpen,
  Calendar,
  CreditCard,
  KeyRound,
  MapPin,
  Package,
  Shirt,
  Smartphone,
  Wallet,
  Watch,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  CATEGORY_LABELS,
  ITEM_STATUS_LABELS,
  ITEM_STATUS_STYLES,
  formatShortDate,
} from '../utils/itemConstants.js';

const CATEGORY_ICONS = Object.freeze({
  electronics: Smartphone,
  books: BookOpen,
  wallets: Wallet,
  id_cards: CreditCard,
  keys: KeyRound,
  bags: Backpack,
  accessories: Watch,
  clothing: Shirt,
  other: Package,
});

export function CategoryPlaceholder({
  category,
  className = 'h-full w-full',
  showLabel = true,
  iconClassName = 'h-9 w-9 opacity-70',
}) {
  const Icon = CATEGORY_ICONS[category] || Package;
  return (
    <div
      className={`flex flex-col items-center justify-center ${showLabel ? 'gap-2' : ''} bg-bg-muted text-text-secondary ${className}`}
    >
      <Icon className={iconClassName} strokeWidth={1.7} aria-hidden="true" />
      {showLabel && (
        <span className="text-xs font-medium">{CATEGORY_LABELS[category] || 'Item'}</span>
      )}
    </div>
  );
}

export default function ItemCard({ item, linkState }) {
  const [imgFailed, setImgFailed] = useState(false);
  const primaryImage = item.images?.[0];
  const isLost = item.type === 'lost';
  const showImage = Boolean(primaryImage?.url && !imgFailed);

  return (
    <Link
      to={`/app/items/${item.id}`}
      state={linkState}
      className="group flex flex-col overflow-hidden rounded-2xl border border-border-subtle bg-bg-card transition-all hover:border-primary/40 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-bg-muted">
        {showImage ? (
          <img
            src={primaryImage.url}
            alt={primaryImage.altText || item.title}
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <CategoryPlaceholder category={item.category} />
        )}

        <div className="absolute left-3 top-3 flex items-center gap-1.5">
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold shadow-xs ${
              isLost
                ? 'bg-amber-500 text-white'
                : 'bg-emerald-600 text-white'
            }`}
          >
            {isLost ? 'Lost' : 'Found'}
          </span>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold shadow-xs ${
              ITEM_STATUS_STYLES[item.status] || ITEM_STATUS_STYLES.open
            }`}
          >
            {ITEM_STATUS_LABELS[item.status] || item.status}
          </span>
        </div>
      </div>

      <div className="flex flex-1 flex-col p-4">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-text-secondary">
          {CATEGORY_LABELS[item.category] || item.category}
        </p>
        <h3 className="mt-1 line-clamp-2 text-base font-semibold text-text-primary group-hover:text-primary">
          {item.title}
        </h3>

        <div className="mt-auto space-y-1.5 pt-3 text-xs text-text-secondary">
          <p className="flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{item.location}</span>
          </p>
          <p className="flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{formatShortDate(item.itemDate)}</span>
          </p>
        </div>
      </div>
    </Link>
  );
}
