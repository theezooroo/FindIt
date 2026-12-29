import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env, getRequiredAuthConfig } from '../config/env.js';

export const REFRESH_COOKIE_NAME = 'findit_refresh';
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const OTP_TTL_MS = 5 * 60 * 1000;
export const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
export const RESET_TOKEN_TTL_MS = 15 * 60 * 1000;
export const CHALLENGE_CLEANUP_BUFFER_MS = 60 * 60 * 1000;

export function generateNumericOtp() {
  return crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
}

export function hashOtp(otp, challengeId) {
  const { otpHashSecret } = getRequiredAuthConfig();
  return crypto
    .createHmac('sha256', otpHashSecret)
    .update(`${String(challengeId)}:${String(otp)}`)
    .digest('hex');
}

export function safeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) {
    return false;
  }
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length !== bufB.length || bufA.length === 0) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function generateOpaqueToken(byteLength = 32) {
  return crypto.randomBytes(byteLength).toString('base64url');
}

export function hashToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

export function generateFamilyId() {
  return crypto.randomUUID();
}

export function signAccessToken({ userId, role, sessionId, tokenVersion }) {
  const { jwtAccessSecret, jwtIssuer, jwtAudience } = getRequiredAuthConfig();
  return jwt.sign(
    {
      sub: String(userId),
      role,
      sid: String(sessionId),
      tv: Number(tokenVersion || 0),
    },
    jwtAccessSecret,
    {
      algorithm: 'HS256',
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      issuer: jwtIssuer,
      audience: jwtAudience,
    }
  );
}

export function verifyAccessToken(token) {
  const { jwtAccessSecret, jwtIssuer, jwtAudience } = getRequiredAuthConfig();
  return jwt.verify(token, jwtAccessSecret, {
    algorithms: ['HS256'],
    issuer: jwtIssuer,
    audience: jwtAudience,
  });
}

export function getRefreshCookieOptions() {
  return {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: 'lax',
    path: '/api/auth',
    maxAge: REFRESH_TOKEN_TTL_MS,
  };
}

export function getClearRefreshCookieOptions() {
  return {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: 'lax',
    path: '/api/auth',
  };
}
