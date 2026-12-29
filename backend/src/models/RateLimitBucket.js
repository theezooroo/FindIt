import mongoose from 'mongoose';

// Single dedicated collection backing distributed express-rate-limit counters.
// Stores only keyed HMAC-SHA256 digests — never raw emails, IPs, tokens, or PII.
const rateLimitBucketSchema = new mongoose.Schema(
  {
    keyHash: {
      type: String,
      required: true,
      minlength: 64,
      maxlength: 64,
    },
    namespace: {
      type: String,
      required: true,
      trim: true,
      maxlength: 40,
    },
    hits: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    // Fixed window expiry timestamp; TTL index sweeps expired buckets asynchronously.
    // The store also resets expired buckets atomically on read/write before TTL deletion runs.
    resetAt: {
      type: Date,
      required: true,
    },
  },
  {
    versionKey: false,
  }
);

rateLimitBucketSchema.index({ keyHash: 1 }, { unique: true, name: 'unique_rate_limit_key' });
rateLimitBucketSchema.index({ resetAt: 1 }, { expireAfterSeconds: 0, name: 'rate_limit_ttl' });

export const RateLimitBucket =
  mongoose.models.RateLimitBucket || mongoose.model('RateLimitBucket', rateLimitBucketSchema);
