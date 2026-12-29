import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';
import { RateLimitBucket } from '../models/RateLimitBucket.js';

const MAX_RAW_KEY_LENGTH = 512;

// Hashes namespace + identifier into a fixed 64-char hex digest so raw emails, IPs,
// and user identifiers are never persisted in the rate-limit collection.
export function hashRateLimitKey(namespace, rawKey) {
  const safeNamespace = String(namespace || 'default').slice(0, 40);
  const boundedKey = String(rawKey || '').slice(0, MAX_RAW_KEY_LENGTH);
  const input = `${safeNamespace}\0${boundedKey}`;
  const secret = env.otpHashSecret || env.jwtAccessSecret;

  if (secret) {
    return crypto.createHmac('sha256', secret).update(input).digest('hex');
  }
  if (env.isProduction) {
    throw new Error('OTP_HASH_SECRET or JWT_ACCESS_SECRET is required in production for rate-limit key hashing.');
  }
  return crypto.createHash('sha256').update(input).digest('hex');
}

function createUnavailableError() {
  const err = new Error('Service temporarily unavailable. Please try again shortly.');
  err.statusCode = 503;
  err.code = 'RATE_LIMIT_STORE_UNAVAILABLE';
  return err;
}

/**
 * MongoDB-backed distributed store compatible with express-rate-limit v8.
 * Reuses the existing Mongoose connection pool and performs atomic single-round-trip
 * upsert + fixed-window expiry resets (no reliance on async TTL sweep timing).
 * Fails closed with HTTP 503 when MongoDB is unavailable.
 */
export class MongoRateLimitStore {
  constructor({ prefix, windowMs, model = RateLimitBucket }) {
    this.prefix = String(prefix || 'default').slice(0, 40);
    this.windowMs = Number(windowMs) || 60 * 1000;
    this.model = model;
    this.localKeys = false;
  }

  init(options) {
    if (options?.windowMs) {
      this.windowMs = Number(options.windowMs);
    }
  }

  computeKeyHash(key) {
    return hashRateLimitKey(this.prefix, key);
  }

  ensureConnected() {
    if (mongoose.connection.readyState !== 1) {
      throw createUnavailableError();
    }
  }

  async increment(key) {
    this.ensureConnected();
    const keyHash = this.computeKeyHash(key);

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const now = new Date();
      const nextResetAt = new Date(now.getTime() + this.windowMs);

      try {
        const doc = await this.model
          .findOneAndUpdate(
            { keyHash },
            [
              {
                $set: {
                  namespace: this.prefix,
                  hits: {
                    $cond: [
                      {
                        $or: [
                          { $eq: [{ $ifNull: ['$resetAt', null] }, null] },
                          { $lte: ['$resetAt', now] },
                        ],
                      },
                      1,
                      { $add: [{ $ifNull: ['$hits', 0] }, 1] },
                    ],
                  },
                  resetAt: {
                    $cond: [
                      {
                        $or: [
                          { $eq: [{ $ifNull: ['$resetAt', null] }, null] },
                          { $lte: ['$resetAt', now] },
                        ],
                      },
                      nextResetAt,
                      '$resetAt',
                    ],
                  },
                },
              },
            ],
            { upsert: true, returnDocument: 'after', updatePipeline: true }
          )
          .lean();

        if (!doc) {
          throw createUnavailableError();
        }

        return {
          totalHits: Number(doc.hits || 1),
          resetTime: doc.resetAt ? new Date(doc.resetAt) : nextResetAt,
        };
      } catch (error) {
        // Retry once/twice if two concurrent first-time requests race on the unique keyHash index.
        if (error?.code === 11000 && attempt < 2) {
          continue;
        }
        if (error?.statusCode === 503) {
          throw error;
        }
        throw createUnavailableError();
      }
    }

    throw createUnavailableError();
  }

  async decrement(key) {
    if (mongoose.connection.readyState !== 1) return;
    const keyHash = this.computeKeyHash(key);
    const now = new Date();

    try {
      await this.model.updateOne(
        { keyHash, resetAt: { $gt: now }, hits: { $gt: 0 } },
        { $inc: { hits: -1 } }
      );
    } catch {
      // Best-effort refund for skipSuccessfulRequests; never fails a successful login.
    }
  }

  async resetKey(key) {
    if (mongoose.connection.readyState !== 1) return;
    const keyHash = this.computeKeyHash(key);
    try {
      await this.model.deleteOne({ keyHash });
    } catch {
      // Non-fatal cleanup.
    }
  }
}

function normalizeEmailKey(req) {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  return email || 'no-email';
}

function getRetryAfterSeconds(req, options) {
  const resetTime = req.rateLimit?.resetTime;
  const resetMs = resetTime ? new Date(resetTime).getTime() : Date.now() + options.windowMs;
  return Math.max(1, Math.ceil((resetMs - Date.now()) / 1000));
}

function createLimiter({
  name,
  windowMs,
  limit,
  message,
  skipSuccessfulRequests = false,
  skip,
  keyGenerator,
}) {
  const store = new MongoRateLimitStore({
    prefix: name,
    windowMs,
  });

  return rateLimit({
    windowMs,
    limit,
    store,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skipSuccessfulRequests,
    skip,
    keyGenerator,
    passOnStoreError: false,
    // Suppress false-positive trust proxy warnings in local dev where trust proxy is intentionally false.
    validate: { xForwardedForHeader: true, trustProxy: true },
    handler(req, res, _next, options) {
      const retryAfterSeconds = getRetryAfterSeconds(req, options);
      res.set('Retry-After', String(retryAfterSeconds));
      return res.status(429).json({
        success: false,
        message,
        retryAfterSeconds,
      });
    },
  });
}

const ipKey = (req) => ipKeyGenerator(req.ip || '');
const ipAndEmailKey = (req) => `${ipKeyGenerator(req.ip || '')}:${normalizeEmailKey(req)}`;
const userOrIpKey = (req) => (req.user?.id ? `user:${req.user.id}` : `ip:${ipKey(req)}`);

export const isDistributedRateLimitingEnabled = true;

export const generalApiLimiter = createLimiter({
  name: 'general_ip',
  windowMs: 60 * 1000,
  limit: 1000,
  message: 'Too many requests from this network. Please slow down and try again shortly.',
  // Skip health checks so readiness probes work accurately even when MongoDB is unavailable.
  skip: (req) => {
    const url = req.originalUrl || req.path || '';
    return url === '/api/health' || url.startsWith('/api/health?');
  },
  keyGenerator: ipKey,
});

export const authenticatedApiLimiter = createLimiter({
  name: 'auth_user',
  windowMs: 60 * 1000,
  limit: 120,
  message: 'Too many requests. Please slow down and try again shortly.',
  keyGenerator: userOrIpKey,
});

export const registerIpLimiter = createLimiter({
  name: 'register_ip',
  windowMs: 60 * 60 * 1000,
  limit: 30,
  message: 'Too many registration attempts from this network. Please try again later.',
  keyGenerator: ipKey,
});

export const registerEmailLimiter = createLimiter({
  name: 'register_email',
  windowMs: 15 * 60 * 1000,
  limit: 5,
  message: 'Too many verification codes requested for this email. Please wait and try again.',
  keyGenerator: normalizeEmailKey,
});

export const otpVerifyLimiter = createLimiter({
  name: 'otp_verify',
  windowMs: 15 * 60 * 1000,
  limit: 10,
  message: 'Too many verification attempts. Please wait before trying again.',
  keyGenerator: ipAndEmailKey,
});

export const otpResendLimiter = createLimiter({
  name: 'otp_resend',
  windowMs: 15 * 60 * 1000,
  limit: 5,
  message: 'Too many code resend requests. Please wait before trying again.',
  keyGenerator: ipAndEmailKey,
});

export const loginLimiter = createLimiter({
  name: 'login',
  windowMs: 15 * 60 * 1000,
  limit: 5,
  skipSuccessfulRequests: true,
  message: 'Too many failed sign-in attempts. Please try again in 15 minutes.',
  keyGenerator: ipAndEmailKey,
});

export const forgotPasswordLimiter = createLimiter({
  name: 'forgot_pw',
  windowMs: 15 * 60 * 1000,
  limit: 5,
  message: 'Too many password reset requests. Please try again later.',
  keyGenerator: ipAndEmailKey,
});

export const resetPasswordLimiter = createLimiter({
  name: 'reset_pw',
  windowMs: 15 * 60 * 1000,
  limit: 10,
  message: 'Too many password reset attempts. Please try again later.',
  keyGenerator: ipKey,
});

export const refreshLimiter = createLimiter({
  name: 'refresh',
  windowMs: 15 * 60 * 1000,
  limit: 120,
  message: 'Too many session refresh requests. Please sign in again.',
  keyGenerator: ipKey,
});

export const browseItemsLimiter = createLimiter({
  name: 'browse_items',
  windowMs: 60 * 1000,
  limit: 120,
  message: 'Too many browse requests. Please try again in a moment.',
  keyGenerator: userOrIpKey,
});

export const searchItemsLimiter = createLimiter({
  name: 'search_items',
  windowMs: 60 * 1000,
  limit: 60,
  message: 'Too many search requests. Please slow down and try again shortly.',
  skip: (req) => !(typeof req.query?.q === 'string' && req.query.q.trim().length > 0),
  keyGenerator: userOrIpKey,
});

export const itemDetailsLimiter = createLimiter({
  name: 'item_details',
  windowMs: 60 * 1000,
  limit: 120,
  message: 'Too many item detail requests. Please try again shortly.',
  keyGenerator: userOrIpKey,
});

export const createItemLimiter = createLimiter({
  name: 'create_item',
  windowMs: 60 * 60 * 1000,
  limit: 10,
  message: 'You have reached the hourly limit of 10 item reports.',
  keyGenerator: userOrIpKey,
});

export const updateItemLimiter = createLimiter({
  name: 'update_item',
  windowMs: 60 * 60 * 1000,
  limit: 30,
  message: 'You have reached the hourly limit of 30 item updates.',
  keyGenerator: userOrIpKey,
});

export const deleteItemLimiter = createLimiter({
  name: 'delete_item',
  windowMs: 60 * 60 * 1000,
  limit: 20,
  message: 'You have reached the hourly limit of 20 item deletions.',
  keyGenerator: userOrIpKey,
});

export const uploadSignatureRequestLimiter = createLimiter({
  name: 'upload_sig',
  windowMs: 60 * 60 * 1000,
  limit: 50,
  message: 'You have reached the hourly image upload authorization limit.',
  keyGenerator: userOrIpKey,
});

export const createConversationLimiter = createLimiter({
  name: 'create_conversation',
  windowMs: 60 * 60 * 1000,
  limit: 30,
  message: 'You have started too many conversations recently. Please try again later.',
  keyGenerator: userOrIpKey,
});

export const sendMessageUserLimiter = createLimiter({
  name: 'send_msg_user',
  windowMs: 60 * 1000,
  limit: 30,
  message: 'You are sending messages too quickly. Please pause for a moment.',
  keyGenerator: userOrIpKey,
});

export const sendMessageConversationLimiter = createLimiter({
  name: 'send_msg_conv',
  windowMs: 60 * 1000,
  limit: 15,
  message: 'Too many messages sent in this conversation. Please wait a moment.',
  keyGenerator: (req) => `${userOrIpKey(req)}:${req.params?.id || 'none'}`,
});

export const abuseReportLimiter = createLimiter({
  name: 'abuse_report',
  windowMs: 60 * 60 * 1000,
  limit: 10,
  message: 'Too many abuse reports submitted recently. Please try again later.',
  keyGenerator: userOrIpKey,
});

export const adminApiLimiter = createLimiter({
  name: 'admin_api',
  windowMs: 60 * 1000,
  limit: 120,
  message: 'Too many administrator requests. Please try again shortly.',
  keyGenerator: userOrIpKey,
});
