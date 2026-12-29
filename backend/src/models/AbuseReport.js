import mongoose from 'mongoose';
import { ABUSE_EVIDENCE_TTL_MS } from '../utils/retention.js';

// Stores only explicitly submitted abuse reports and an optional single reported message excerpt.
// Administrators never receive unrestricted access to full private conversations.
const abuseReportSchema = new mongoose.Schema(
  {
    reporter: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    reportedUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    conversation: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Conversation',
      default: null,
    },
    item: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Item',
      default: null,
    },
    reason: {
      type: String,
      required: true,
      trim: true,
      minlength: [5, 'Reason must be at least 5 characters'],
      maxlength: [500, 'Reason cannot exceed 500 characters'],
    },
    // Optional excerpt of ONLY the reported message; cleared automatically after evidenceExpiresAt.
    reportedMessageExcerpt: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    status: {
      type: String,
      enum: ['open', 'reviewed', 'dismissed'],
      default: 'open',
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    resolutionNote: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
    evidenceExpiresAt: {
      type: Date,
      default: () => new Date(Date.now() + ABUSE_EVIDENCE_TTL_MS),
    },
  },
  { timestamps: true }
);

abuseReportSchema.index({ status: 1, createdAt: -1 });
abuseReportSchema.index({ evidenceExpiresAt: 1 });
abuseReportSchema.index({ reporter: 1, reportedUser: 1, conversation: 1, status: 1 });

export const AbuseReport =
  mongoose.models.AbuseReport || mongoose.model('AbuseReport', abuseReportSchema);
