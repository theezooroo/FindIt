import mongoose from 'mongoose';

// Append-only audit log for sensitive administrator actions.
// Never store passwords, tokens or full private verification evidence here.
const auditLogSchema = new mongoose.Schema(
  {
    admin: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    action: {
      type: String,
      required: true,
      enum: [
        'user_suspended',
        'user_reactivated',
        'admin_promoted',
        'item_hidden',
        'item_unhidden',
        'item_expired',
        'abuse_report_reviewed',
      ],
    },
    targetType: {
      type: String,
      required: true,
      enum: ['user', 'item', 'abuse_report'],
    },
    targetId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    previousState: {
      type: String,
      default: '',
      maxlength: 120,
    },
    newState: {
      type: String,
      default: '',
      maxlength: 120,
    },
    reason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
  },
  { timestamps: true }
);

auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ targetType: 1, targetId: 1, createdAt: -1 });

export const AuditLog =
  mongoose.models.AuditLog || mongoose.model('AuditLog', auditLogSchema);
