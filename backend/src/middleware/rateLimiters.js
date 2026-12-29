import { ipKeyGenerator, rateLimit } from 'express-rate-limit';

function normalizeEmailKey(req) {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  return email || 'no-email';
}

function createLimiter({ windowMs, limit, message, skipSuccessfulRequests = false, keyGenerator }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skipSuccessfulRequests,
    keyGenerator,
    handler(_req, res, _next, options) {
      const retryAfterSeconds = Math.ceil(options.windowMs / 1000);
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

// Note: MemoryStore is suitable for single-process local development.
// Phase 7 introduces Upstash Redis backing for distributed serverless deployments.
export const generalApiLimiter = createLimiter({
  windowMs: 60 * 1000,
  limit: 100,
  message: 'Too many requests. Please slow down and try again shortly.',
  keyGenerator: ipKey,
});

export const registerIpLimiter = createLimiter({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  message: 'Too many registration attempts from this network. Please try again later.',
  keyGenerator: ipKey,
});

export const registerEmailLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  message: 'Too many verification codes requested for this email. Please wait and try again.',
  keyGenerator: normalizeEmailKey,
});

export const otpVerifyLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  message: 'Too many verification attempts. Please wait before trying again.',
  keyGenerator: ipAndEmailKey,
});

export const otpResendLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  message: 'Too many code resend requests. Please wait before trying again.',
  keyGenerator: ipAndEmailKey,
});

export const loginLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  skipSuccessfulRequests: true,
  message: 'Too many failed sign-in attempts. Please try again in 15 minutes.',
  keyGenerator: ipAndEmailKey,
});

export const forgotPasswordLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  message: 'Too many password reset requests. Please try again later.',
  keyGenerator: ipAndEmailKey,
});

export const resetPasswordLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  message: 'Too many password reset attempts. Please try again later.',
  keyGenerator: ipKey,
});

export const refreshLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  message: 'Too many session refresh requests. Please sign in again.',
  keyGenerator: ipKey,
});
