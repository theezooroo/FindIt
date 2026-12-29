import mongoose from 'mongoose';

// Tracks every server-issued Cloudinary upload signature to enforce user ownership,
// hourly image quotas, expiry, single-use binding and retryable orphan cleanup.
const uploadAuthorizationSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    publicId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    folder: {
      type: String,
      required: true,
      trim: true,
      default: 'findit',
    },
    status: {
      type: String,
      enum: ['authorized', 'attached', 'cleanup_pending', 'deleted'],
      default: 'authorized',
    },
    item: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Item',
      default: null,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    cleanupAttempts: {
      type: Number,
      default: 0,
    },
    cleanupAfter: {
      type: Date,
      default: null,
    },
    lastCleanupError: {
      type: String,
      default: '',
      maxlength: 200,
    },
  },
  {
    timestamps: true,
  }
);

uploadAuthorizationSchema.index({ user: 1, createdAt: -1 });
uploadAuthorizationSchema.index({ status: 1, expiresAt: 1 });
uploadAuthorizationSchema.index({ status: 1, cleanupAfter: 1 });

export const UploadAuthorization =
  mongoose.models.UploadAuthorization ||
  mongoose.model('UploadAuthorization', uploadAuthorizationSchema);
