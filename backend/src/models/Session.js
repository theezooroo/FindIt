import mongoose from 'mongoose';

const sessionSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User reference is required'],
    },
    refreshTokenHash: {
      type: String,
      required: [true, 'Refresh token hash is required'],
      unique: true,
      select: false,
    },
    expiresAt: {
      type: Date,
      required: [true, 'Session expiration date is required'],
    },
    revokedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// MongoDB automatically removes expired session documents after expiresAt passes.
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
sessionSchema.index({ user: 1, revokedAt: 1 });

export const Session =
  mongoose.models.Session || mongoose.model('Session', sessionSchema);
