import mongoose from 'mongoose';

const claimSchema = new mongoose.Schema(
  {
    item: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Item',
      required: [true, 'Item reference is required'],
    },
    claimant: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Claimant reference is required'],
    },
    verificationDetails: {
      type: String,
      required: [true, 'Ownership verification details are required'],
      trim: true,
      minlength: [5, 'Verification details must be at least 5 characters long'],
      maxlength: [1000, 'Verification details cannot exceed 1000 characters'],
      select: false,
    },
    status: {
      type: String,
      enum: {
        values: [
          'pending',
          'under_review',
          'approved',
          'rejected',
          'completed',
          'cancelled',
        ],
        message: 'Invalid claim status',
      },
      default: 'pending',
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reviewNote: {
      type: String,
      trim: true,
      maxlength: [500, 'Review note cannot exceed 500 characters'],
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

// Prevent the same user from having multiple active claims on the same item,
// while allowing a fresh claim if an earlier one was rejected or cancelled.
claimSchema.index(
  { item: 1, claimant: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: { $in: ['pending', 'under_review', 'approved'] },
    },
    name: 'unique_active_claim_per_user_item',
  }
);

// Prevent two conflicting approved claims on the same item simultaneously.
claimSchema.index(
  { item: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'approved' },
    name: 'unique_approved_claim_per_item',
  }
);

claimSchema.index({ claimant: 1, createdAt: -1 });
claimSchema.index({ item: 1, status: 1 });

export const Claim = mongoose.models.Claim || mongoose.model('Claim', claimSchema);
