// Mirrors backend canonical enums (Item.js) as the single frontend source of truth.
export const ITEM_CATEGORIES = Object.freeze([
  { value: 'electronics', label: 'Electronics' },
  { value: 'books', label: 'Books' },
  { value: 'wallets', label: 'Wallets' },
  { value: 'id_cards', label: 'ID Cards' },
  { value: 'keys', label: 'Keys' },
  { value: 'bags', label: 'Bags' },
  { value: 'accessories', label: 'Accessories' },
  { value: 'clothing', label: 'Clothing' },
  { value: 'other', label: 'Others' },
]);

export const CATEGORY_LABELS = Object.freeze(
  Object.fromEntries(ITEM_CATEGORIES.map((c) => [c.value, c.label]))
);

export const ITEM_STATUS_LABELS = Object.freeze({
  open: 'Open',
  resolved: 'Resolved',
  expired: 'Expired',
  removed: 'Removed',
});

export const ITEM_STATUS_STYLES = Object.freeze({
  open: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  resolved: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
  expired: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  removed: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
});

export const ALLOWED_IMAGE_MIME_TYPES = Object.freeze([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_IMAGES_PER_ITEM = 5;
export const MAX_MESSAGE_LENGTH = 1000;
export const MESSAGE_EDIT_WINDOW_MS = 15 * 60 * 1000;
export const MESSAGE_DELETE_FOR_EVERYONE_WINDOW_MS = 60 * 60 * 1000;

export function formatShortDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatMessageTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  if (sameDay) {
    return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateInputValue(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().slice(0, 10);
}

export function getDaysRemaining(value) {
  if (!value) return null;
  const target = new Date(value).getTime();
  if (Number.isNaN(target)) return null;
  const diffMs = target - Date.now();
  return Math.max(0, Math.ceil(diffMs / (24 * 60 * 60 * 1000)));
}

export function formatExpiryLabel(value, prefix = 'Expires') {
  const days = getDaysRemaining(value);
  if (days === null) return '';
  if (days <= 0) return `${prefix} today`;
  if (days === 1) return `${prefix} in 1 day`;
  return `${prefix} in ${days} days`;
}

export function isRequestCanceled(error) {
  return (
    error?.name === 'CanceledError' ||
    error?.name === 'AbortError' ||
    error?.code === 'ERR_CANCELED'
  );
}
