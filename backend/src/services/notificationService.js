import { Notification } from '../models/Notification.js';

// Creates an in-app notification safely and idempotently (supports optional MongoDB session).
// Never pass private message contents, emails or phone numbers in title/message.
export async function createNotification(
  {
    recipient,
    type,
    title,
    message,
    relatedItem = null,
    relatedConversation = null,
    dedupeKey,
  },
  session = null
) {
  if (!recipient) return null;

  const doc = {
    recipient,
    type,
    title: String(title || '').slice(0, 120),
    message: String(message || '').slice(0, 500),
    relatedItem,
    relatedConversation,
    ...(dedupeKey ? { dedupeKey } : {}),
  };

  try {
    if (session) {
      if (dedupeKey) {
        const existing = await Notification.exists({ dedupeKey }).session(session);
        if (existing) return null;
      }
      const [created] = await Notification.create([doc], { session });
      return created;
    }
    return await Notification.create(doc);
  } catch (error) {
    if (!session && error?.code === 11000) {
      return null;
    }
    throw error;
  }
}
