import mongoose from 'mongoose';

const sessionSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User reference is required'],
    },
    // Shared identifier across rotated tokens from a single login, used to revoke on reuse.
    familyId: {
      type: String,
      required: [true, 'Session family ID is required'],
      index: true,
    },
    refreshTokenHash: {
      type: String,
      required: [true, 'Refresh token hash is required'],
      unique: true,
      select: false,
    },
    replacedByHash: {
      type: String,
      default: null,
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
    revokeReason: {
      type: String,
      default: '',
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
