export const OPEN_ITEM_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const RESOLVED_ITEM_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const ITEM_EXPIRY_WARNING_MS = 3 * 24 * 60 * 60 * 1000;

export const CONVERSATION_TTL_MS = 10 * 24 * 60 * 60 * 1000;
export const CONVERSATION_EXPIRY_WARNING_MS = 2 * 24 * 60 * 60 * 1000;
export const MAX_MESSAGES_PER_CONVERSATION = 500;
export const MESSAGE_EDIT_WINDOW_MS = 15 * 60 * 1000;
export const MESSAGE_DELETE_FOR_EVERYONE_WINDOW_MS = 60 * 60 * 1000;
export const DELETED_MESSAGE_PLACEHOLDER = 'This message was deleted.';

export const ABUSE_EVIDENCE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export function getSortedParticipants(userIdA, userIdB) {
  return [String(userIdA), String(userIdB)].sort();
}

export function buildPairKey(userIdA, userIdB) {
  return getSortedParticipants(userIdA, userIdB).join(':');
}

export function computeOpenExpiry(from = new Date()) {
  return new Date(new Date(from).getTime() + OPEN_ITEM_TTL_MS);
}

export function computeResolvedExpiry(from = new Date()) {
  return new Date(new Date(from).getTime() + RESOLVED_ITEM_TTL_MS);
}

export function computeConversationExpiry(from = new Date()) {
  return new Date(new Date(from).getTime() + CONVERSATION_TTL_MS);
}

// Legacy Item documents created before retention was introduced have no expiresAt field.
// Derive an effective expiry safely in memory without destructive schema migrations.
export function getEffectiveItemExpiresAt(item) {
  if (!item) return null;
  if (item.expiresAt) return new Date(item.expiresAt);
  const base = item.resolvedAt || item.createdAt;
  if (!base) return null;
  const ttl = item.status === 'resolved' ? RESOLVED_ITEM_TTL_MS : OPEN_ITEM_TTL_MS;
  return new Date(new Date(base).getTime() + ttl);
}

export function isItemExpired(item, now = new Date()) {
  if (!item) return true;
  if (item.status === 'expired') return true;
  const effective = getEffectiveItemExpiresAt(item);
  if (!effective) return false;
  return effective.getTime() <= now.getTime();
}

export function getEffectiveItemStatus(item, now = new Date()) {
  if (!item) return 'expired';
  if (item.status === 'resolved') return 'resolved';
  if (isItemExpired(item, now)) return 'expired';
  return 'open';
}

export function buildNonExpiredOpenFilter(now = new Date()) {
  const legacyCutoff = new Date(now.getTime() - OPEN_ITEM_TTL_MS);
  return {
    status: 'open',
    isHidden: { $ne: true },
    $or: [
      { expiresAt: { $gt: now } },
      { expiresAt: null, createdAt: { $gt: legacyCutoff } },
      { expiresAt: { $exists: false }, createdAt: { $gt: legacyCutoff } },
    ],
  };
}
