import mongoose from 'mongoose';
import { computeConversationExpiry } from '../utils/retention.js';

// Unified one-conversation-per-unique-user-pair model.
// Item context lives on individual Message.itemRef entries so resolving, expiring,
// or deleting an item never disables the conversation.
const conversationSchema = new mongoose.Schema(
  {
    // Canonical sorted key "<minUserId>:<maxUserId>" preventing duplicates even concurrently.
    pairKey: {
      type: String,
      required: [true, 'Canonical pairKey is required'],
      trim: true,
    },
    participants: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
      required: true,
      validate: {
        validator(values) {
          return Array.isArray(values) && values.length === 2;
        },
        message: 'A private conversation must have exactly two participants',
      },
    },
    // Preserves merged v2 item-specific conversation IDs so old links resolve safely while retained.
    legacyConversationIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId }],
      default: [],
    },
    lastMessageText: {
      type: String,
      trim: true,
      maxlength: 160,
      default: '',
    },
    lastMessageAt: {
      type: Date,
      default: Date.now,
    },
    lastMessageSender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    // Keyed by participant userId string for symmetric O(1) unread tracking.
    unreadCounts: {
      type: Map,
      of: Number,
      default: () => new Map(),
    },
    // Keyed by recipient userId string to throttle excessive new-message notifications.
    lastNotifiedAt: {
      type: Map,
      of: Date,
      default: () => new Map(),
    },
    // Keyed by participant userId string for O(1) "Clear Chat" history cutoff.
    clearedAt: {
      type: Map,
      of: Date,
      default: () => new Map(),
    },
    expiryWarningSentAt: { type: Date, default: null },
    // 10 days from creation or last successfully sent message (plain non-TTL index below).
    expiresAt: {
      type: Date,
      required: true,
      default: () => computeConversationExpiry(),
    },
  },
  { timestamps: true }
);

conversationSchema.index({ pairKey: 1 }, { unique: true, name: 'unique_conversation_pair_key' });
conversationSchema.index({ participants: 1, lastMessageAt: -1 }, { name: 'participants_last_message_at' });
conversationSchema.index({ legacyConversationIds: 1 }, { name: 'legacy_conversation_ids' });
// Non-TTL index: coordinated cleanup deletes Messages before Conversations so no orphans occur.
conversationSchema.index({ expiresAt: 1 }, { name: 'conversation_expires_at' });

export const Conversation =
  mongoose.models.Conversation || mongoose.model('Conversation', conversationSchema);
