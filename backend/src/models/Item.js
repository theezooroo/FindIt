import mongoose from 'mongoose';
import { computeOpenExpiry } from '../utils/retention.js';

export const ITEM_CATEGORIES = Object.freeze([
  'electronics',
  'books',
  'wallets',
  'id_cards',
  'keys',
  'bags',
  'accessories',
  'clothing',
  'other',
]);

const imageSchema = new mongoose.Schema(
  {
    url: {
      type: String,
      required: [true, 'Image URL is required'],
      trim: true,
      validate: {
        validator(value) {
          return /^https?:\/\/.+/i.test(value);
        },
        message: 'Image URL must be an HTTP(S) URL; base64 data URLs are not allowed',
      },
    },
    publicId: {
      type: String,
      required: [true, 'Image publicId is required'],
      trim: true,
    },
    format: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    bytes: {
      type: Number,
      min: 0,
      default: 0,
    },
    width: {
      type: Number,
      min: 0,
      default: 0,
    },
    height: {
      type: Number,
      min: 0,
      default: 0,
    },
    altText: {
      type: String,
      trim: true,
      maxlength: [160, 'Alt text cannot exceed 160 characters'],
      default: '',
    },
  },
  { _id: false }
);

const itemSchema = new mongoose.Schema(
  {
    reportedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Reporter reference is required'],
    },
    type: {
      type: String,
      required: [true, 'Item report type is required'],
      enum: {
        values: ['lost', 'found'],
        message: 'Type must be either lost or found',
      },
    },
    title: {
      type: String,
      required: [true, 'Item title is required'],
      trim: true,
      minlength: [2, 'Title must be at least 2 characters long'],
      maxlength: [120, 'Title cannot exceed 120 characters'],
    },
    description: {
      type: String,
      required: [true, 'Public description is required'],
      trim: true,
      minlength: [5, 'Description must be at least 5 characters long'],
      maxlength: [2000, 'Description cannot exceed 2000 characters'],
    },
    category: {
      type: String,
      required: [true, 'Category is required'],
      enum: {
        values: ITEM_CATEGORIES,
        message: 'Invalid item category',
      },
    },
    color: {
      type: String,
      trim: true,
      maxlength: [50, 'Color cannot exceed 50 characters'],
      default: '',
    },
    brand: {
      type: String,
      trim: true,
      maxlength: [80, 'Brand cannot exceed 80 characters'],
      default: '',
    },
    location: {
      type: String,
      required: [true, 'Campus location is required'],
      trim: true,
      maxlength: [150, 'Location cannot exceed 150 characters'],
    },
    itemDate: {
      type: Date,
      required: [true, 'Date of loss or discovery is required'],
    },
    images: {
      type: [imageSchema],
      default: [],
      validate: {
        validator(values) {
          return values.length <= 5;
        },
        message: 'A maximum of 5 images can be attached to an item',
      },
    },
    status: {
      type: String,
      enum: {
        values: ['open', 'resolved', 'expired'],
        message: 'Invalid item status',
      },
      default: 'open',
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
    // Retention deadline: 30 days from creation/renewal when open, 7 days after resolution.
    // NO raw TTL index here: scheduled cleanup handles Cloudinary image deletion & conversation snapshots first.
    expiresAt: {
      type: Date,
      default: () => computeOpenExpiry(),
    },
    renewedCount: {
      type: Number,
      min: 0,
      default: 0,
    },
    expiryWarningSentAt: {
      type: Date,
      default: null,
    },
    expiredNoticeSentAt: {
      type: Date,
      default: null,
    },
    isHidden: {
      type: Boolean,
      default: false,
    },
    moderationReason: {
      type: String,
      trim: true,
      maxlength: [500, 'Moderation reason cannot exceed 500 characters'],
      default: '',
    },
    moderatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    moderatedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

itemSchema.index({ isHidden: 1, type: 1, status: 1, createdAt: -1 });
itemSchema.index({ status: 1, expiresAt: 1 });
itemSchema.index({ category: 1, status: 1, createdAt: -1 });
itemSchema.index({ reportedBy: 1, createdAt: -1 });
itemSchema.index({ itemDate: -1 });

export const Item = mongoose.models.Item || mongoose.model('Item', itemSchema);
