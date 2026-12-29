import mongoose from 'mongoose';

export const ITEM_CATEGORIES = Object.freeze([
  'electronics',
  'wallets',
  'id_cards',
  'keys',
  'bags',
  'books',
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
      trim: true,
      default: '',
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
      required: [true, 'Color is required'],
      trim: true,
      maxlength: [50, 'Color cannot exceed 50 characters'],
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
    privateVerificationDetails: {
      type: String,
      trim: true,
      maxlength: [1000, 'Private verification details cannot exceed 1000 characters'],
      select: false,
      default: '',
    },
    status: {
      type: String,
      enum: {
        values: ['open', 'claimed', 'resolved', 'closed'],
        message: 'Invalid item status',
      },
      default: 'open',
    },
  },
  {
    timestamps: true,
  }
);

itemSchema.index({ type: 1, status: 1, createdAt: -1 });
itemSchema.index({ category: 1, status: 1, createdAt: -1 });
itemSchema.index({ reportedBy: 1, createdAt: -1 });
itemSchema.index({ title: 'text', description: 'text', location: 'text' });

export const Item = mongoose.models.Item || mongoose.model('Item', itemSchema);
