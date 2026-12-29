import mongoose from 'mongoose';

const itemRefSnapshotSchema = new mongoose.Schema(
  {
    title: { type: String, trim: true, maxlength: 120, default: 'Item Report' },
    type: { type: String, enum: ['lost', 'found'], default: 'lost' },
    category: { type: String, trim: true, maxlength: 40, default: 'other' },
    location: { type: String, trim: true, maxlength: 150, default: '' },
    // Snapshot never persists Cloudinary URLs; live URL is hydrated only while item is active.
    status: {
      type: String,
      enum: ['open', 'resolved', 'expired', 'removed'],
      default: 'open',
    },
  },
  { _id: false }
);

const itemRefSchema = new mongoose.Schema(
  {
    item: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Item',
      default: null,
    },
    snapshot: {
      type: itemRefSnapshotSchema,
      required: true,
    },
  },
  { _id: false }
);

const messageSchema = new mongoose.Schema(
  {
    conversation: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Conversation',
      required: [true, 'Conversation reference is required'],
    },
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Sender reference is required'],
    },
    type: {
      type: String,
      enum: ['text', 'item_reference'],
      default: 'text',
    },
    text: {
      type: String,
      trim: true,
      maxlength: [1000, 'Message cannot exceed 1000 characters'],
      default: '',
      validate: {
        validator(value) {
          if (this.deletedForEveryoneAt) return true;
          return typeof value === 'string' && value.trim().length >= 1;
        },
        message: 'Message cannot be empty',
      },
    },
    itemRef: {
      type: itemRefSchema,
      default: null,
    },
    // Optional reference ONLY — never stores permanent quoted-text snapshots of deleted/pruned messages.
    replyTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Message',
      default: null,
    },
    editedAt: {
      type: Date,
      default: null,
    },
    deletedForEveryoneAt: {
      type: Date,
      default: null,
    },
    // Per-participant "Delete for me" list; never affects the other participant's view.
    deletedFor: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
      default: [],
    },
    readAt: {
      type: Date,
      default: null,
    },
    clientMessageId: {
      type: String,
      trim: true,
      maxlength: 80,
      default: undefined,
    },
  },
  { timestamps: true }
);

// NO independent TTL index: retained while conversation is active; bounded to latest 500 messages.
messageSchema.index({ conversation: 1, createdAt: -1, _id: -1 });
messageSchema.index({ conversation: 1, sender: 1, readAt: 1 });
messageSchema.index({ 'itemRef.item': 1 }, { name: 'message_item_ref' });
messageSchema.index(
  { conversation: 1, sender: 1, clientMessageId: 1 },
  {
    unique: true,
    partialFilterExpression: { clientMessageId: { $type: 'string' } },
    name: 'unique_client_message_per_sender',
  }
);

export const Message = mongoose.models.Message || mongoose.model('Message', messageSchema);
