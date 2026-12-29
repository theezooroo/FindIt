import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { EmailVerification } from '../models/EmailVerification.js';
import { PasswordResetToken } from '../models/PasswordResetToken.js';
import { Session } from '../models/Session.js';
import { User } from '../models/User.js';
import {
  sendPasswordChangedEmail,
  sendPasswordResetEmail,
  sendRegistrationOtpEmail,
} from '../services/emailService.js';
import {
  CHALLENGE_CLEANUP_BUFFER_MS,
  OTP_RESEND_COOLDOWN_MS,
  OTP_TTL_MS,
  REFRESH_COOKIE_NAME,
  REFRESH_TOKEN_TTL_MS,
  RESET_TOKEN_TTL_MS,
  generateFamilyId,
  generateNumericOtp,
  generateOpaqueToken,
  getClearRefreshCookieOptions,
  getRefreshCookieOptions,
  hashOtp,
  hashToken,
  safeEqualHex,
  signAccessToken,
} from '../utils/tokens.js';

const BCRYPT_ROUNDS = 12;
// Pre-computed dummy hash equalizes bcrypt timing when a login email does not exist.
const DUMMY_PASSWORD_HASH = bcrypt.hashSync('findit-timing-guard-value', BCRYPT_ROUNDS);

function serializeUser(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    isEmailVerified: Boolean(user.isEmailVerified),
    createdAt: user.createdAt,
  };
}

async function createAuthSession(user, familyId = generateFamilyId()) {
  const rawRefreshToken = generateOpaqueToken(32);
  const refreshTokenHash = hashToken(rawRefreshToken);
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);

  const session = await Session.create({
    user: user._id,
    familyId,
    refreshTokenHash,
    expiresAt,
  });

  const accessToken = signAccessToken({
    userId: user._id,
    role: user.role,
    sessionId: session._id,
    tokenVersion: user.tokenVersion || 0,
  });

  return { accessToken, rawRefreshToken, session };
}

export async function register(req, res, next) {
  try {
    const { name, email, password } = req.validatedBody;
    const now = new Date();

    const existingUser = await User.exists({ email });
    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: 'An account with this email already exists. Please sign in instead.',
      });
    }

    const recentChallenge = await EmailVerification.findOne({
      email,
      consumedAt: null,
      invalidatedAt: null,
      resendAvailableAt: { $gt: now },
    }).lean();

    if (recentChallenge) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((new Date(recentChallenge.resendAvailableAt).getTime() - now.getTime()) / 1000)
      );
      res.set('Retry-After', String(retryAfterSeconds));
      return res.status(429).json({
        success: false,
        message: `Please wait ${retryAfterSeconds} seconds before requesting a new verification code.`,
        retryAfterSeconds,
      });
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const challengeId = new mongoose.Types.ObjectId();
    const otp = generateNumericOtp();
    const otpHash = hashOtp(otp, challengeId);
    const expiresAt = new Date(now.getTime() + OTP_TTL_MS);
    const resendAvailableAt = new Date(now.getTime() + OTP_RESEND_COOLDOWN_MS);
    const cleanupAt = new Date(expiresAt.getTime() + CHALLENGE_CLEANUP_BUFFER_MS);

    await EmailVerification.updateMany(
      { email, consumedAt: null, invalidatedAt: null },
      { $set: { invalidatedAt: now } }
    );

    await EmailVerification.create({
      _id: challengeId,
      name,
      email,
      passwordHash,
      otpHash,
      attempts: 0,
      maxAttempts: 5,
      expiresAt,
      resendAvailableAt,
      cleanupAt,
    });

    try {
      await sendRegistrationOtpEmail({
        to: email,
        name,
        otp,
        expiresInMinutes: 5,
      });
    } catch (mailError) {
      console.error(`OTP email delivery failed (${mailError.code || mailError.name || 'Error'}).`);
      await EmailVerification.updateOne(
        { _id: challengeId },
        { $set: { invalidatedAt: new Date() } }
      );
      return res.status(503).json({
        success: false,
        message: 'Unable to send verification email right now. Please try again shortly.',
      });
    }

    return res.status(201).json({
      success: true,
      message: 'Verification code sent to your email address.',
      data: {
        challengeId: String(challengeId),
        email,
        expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
        resendCooldownSeconds: Math.floor(OTP_RESEND_COOLDOWN_MS / 1000),
      },
    });
  } catch (error) {
    return next(error);
  }
}

export async function verifyEmail(req, res, next) {
  try {
    const { challengeId, email, otp } = req.validatedBody;
    const now = new Date();

    const snapshot = await EmailVerification.findOne({
      _id: challengeId,
      email,
    }).lean();

    if (!snapshot || snapshot.invalidatedAt) {
      return res.status(400).json({
        success: false,
        message: 'Verification session is invalid or superseded. Please request a new code.',
      });
    }

    if (snapshot.consumedAt) {
      return res.status(409).json({
        success: false,
        message: 'This verification code has already been used. Please sign in.',
      });
    }

    if (new Date(snapshot.expiresAt).getTime() <= now.getTime()) {
      return res.status(410).json({
        success: false,
        message: 'Your verification code has expired. Please click Resend Code.',
      });
    }

    if (snapshot.attempts >= snapshot.maxAttempts) {
      return res.status(429).json({
        success: false,
        message: 'Maximum verification attempts reached. Please request a new code.',
      });
    }

    // Atomically increment attempts before comparing so parallel requests cannot exceed 5 tries.
    const challenge = await EmailVerification.findOneAndUpdate(
      {
        _id: challengeId,
        email,
        consumedAt: null,
        invalidatedAt: null,
        expiresAt: { $gt: now },
        attempts: { $lt: snapshot.maxAttempts },
      },
      { $inc: { attempts: 1 } },
      { returnDocument: 'after' }
    ).select('+passwordHash +otpHash');

    if (!challenge) {
      return res.status(429).json({
        success: false,
        message: 'Maximum verification attempts reached or code expired. Please request a new code.',
      });
    }

    const candidateHash = hashOtp(otp, challenge._id);
    if (!safeEqualHex(candidateHash, challenge.otpHash)) {
      const remaining = Math.max(0, challenge.maxAttempts - challenge.attempts);
      return res.status(400).json({
        success: false,
        message:
          remaining > 0
            ? `Invalid verification code. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`
            : 'Maximum verification attempts reached. Please request a new code.',
        data: { attemptsRemaining: remaining },
      });
    }

    const consumed = await EmailVerification.findOneAndUpdate(
      { _id: challenge._id, consumedAt: null, invalidatedAt: null },
      { $set: { consumedAt: now } },
      { returnDocument: 'after' }
    );

    if (!consumed) {
      return res.status(409).json({
        success: false,
        message: 'This verification code has already been used.',
      });
    }

    let user;
    try {
      user = await User.create({
        name: challenge.name,
        email: challenge.email,
        passwordHash: challenge.passwordHash,
        role: 'user',
        isEmailVerified: true,
        isActive: true,
      });
    } catch (createError) {
      if (createError?.code === 11000) {
        return res.status(409).json({
          success: false,
          message: 'An account with this email already exists. Please sign in.',
        });
      }
      throw createError;
    }

    await EmailVerification.updateMany(
      { email, _id: { $ne: challenge._id }, consumedAt: null, invalidatedAt: null },
      { $set: { invalidatedAt: now } }
    );

    return res.status(201).json({
      success: true,
      message: 'Email verified successfully. You can now sign in.',
      data: {
        verified: true,
        email: user.email,
      },
    });
  } catch (error) {
    return next(error);
  }
}

export async function resendOtp(req, res, next) {
  try {
    const { challengeId, email } = req.validatedBody;
    const now = new Date();

    const existingUser = await User.exists({ email });
    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: 'This email is already verified. Please sign in instead.',
      });
    }

    const snapshot = await EmailVerification.findOne({
      _id: challengeId,
      email,
      consumedAt: null,
      invalidatedAt: null,
    }).lean();

    if (!snapshot) {
      return res.status(400).json({
        success: false,
        message: 'Verification session not found. Please register again.',
      });
    }

    if (new Date(snapshot.resendAvailableAt).getTime() > now.getTime()) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((new Date(snapshot.resendAvailableAt).getTime() - now.getTime()) / 1000)
      );
      res.set('Retry-After', String(retryAfterSeconds));
      return res.status(429).json({
        success: false,
        message: `Please wait ${retryAfterSeconds} seconds before requesting a new code.`,
        retryAfterSeconds,
      });
    }

    const otp = generateNumericOtp();
    const otpHash = hashOtp(otp, challengeId);
    const expiresAt = new Date(now.getTime() + OTP_TTL_MS);
    const resendAvailableAt = new Date(now.getTime() + OTP_RESEND_COOLDOWN_MS);
    const cleanupAt = new Date(expiresAt.getTime() + CHALLENGE_CLEANUP_BUFFER_MS);

    const updated = await EmailVerification.findOneAndUpdate(
      {
        _id: challengeId,
        email,
        consumedAt: null,
        invalidatedAt: null,
        resendAvailableAt: { $lte: now },
      },
      {
        $set: {
          otpHash,
          attempts: 0,
          expiresAt,
          resendAvailableAt,
          cleanupAt,
        },
      },
      { returnDocument: 'after' }
    );

    if (!updated) {
      return res.status(429).json({
        success: false,
        message: 'Please wait before requesting another verification code.',
      });
    }

    try {
      await sendRegistrationOtpEmail({
        to: email,
        name: updated.name,
        otp,
        expiresInMinutes: 5,
      });
    } catch (mailError) {
      console.error(`Resend OTP email failed (${mailError.code || mailError.name || 'Error'}).`);
      await EmailVerification.updateOne(
        { _id: updated._id },
        { $set: { invalidatedAt: new Date() } }
      );
      return res.status(503).json({
        success: false,
        message: 'Unable to send verification email right now. Please register again shortly.',
      });
    }

    return res.status(200).json({
      success: true,
      message: 'A new verification code has been sent to your email.',
      data: {
        challengeId: String(updated._id),
        email: updated.email,
        expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
        resendCooldownSeconds: Math.floor(OTP_RESEND_COOLDOWN_MS / 1000),
      },
    });
  } catch (error) {
    return next(error);
  }
}

export async function login(req, res, next) {
  try {
    const { email, password } = req.validatedBody;

    const user = await User.findOne({ email }).select('+passwordHash');
    const hashToCompare = user?.passwordHash || DUMMY_PASSWORD_HASH;
    const isPasswordValid = await bcrypt.compare(password, hashToCompare);

    if (!user || !isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password',
      });
    }

    if (!user.isEmailVerified) {
      return res.status(403).json({
        success: false,
        message: 'Please verify your email address before signing in.',
      });
    }

    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        message: 'Your account is currently inactive. Please contact support.',
      });
    }

    const { accessToken, rawRefreshToken } = await createAuthSession(user);
    res.cookie(REFRESH_COOKIE_NAME, rawRefreshToken, getRefreshCookieOptions());

    return res.status(200).json({
      success: true,
      message: 'Signed in successfully',
      data: {
        accessToken,
        user: serializeUser(user),
      },
    });
  } catch (error) {
    return next(error);
  }
}

export async function refresh(req, res, next) {
  try {
    const rawToken = req.cookies?.[REFRESH_COOKIE_NAME];
    if (!rawToken || typeof rawToken !== 'string') {
      return res.status(401).json({
        success: false,
        message: 'No active session found',
      });
    }

    const tokenHash = hashToken(rawToken);
    const now = new Date();
    const existingSession = await Session.findOne({ refreshTokenHash: tokenHash }).select(
      '+refreshTokenHash'
    );

    if (!existingSession) {
      res.clearCookie(REFRESH_COOKIE_NAME, getClearRefreshCookieOptions());
      return res.status(401).json({
        success: false,
        message: 'Invalid session. Please sign in again.',
      });
    }

    // Reuse detection: if an already-rotated token is presented again, revoke the whole family.
    if (existingSession.revokedAt) {
      if (existingSession.revokeReason === 'rotated') {
        await Session.updateMany(
          { familyId: existingSession.familyId, revokedAt: null },
          { $set: { revokedAt: now, revokeReason: 'reuse_detected' } }
        );
      }
      res.clearCookie(REFRESH_COOKIE_NAME, getClearRefreshCookieOptions());
      return res.status(401).json({
        success: false,
        message: 'Session is no longer valid. Please sign in again.',
      });
    }

    if (new Date(existingSession.expiresAt).getTime() <= now.getTime()) {
      res.clearCookie(REFRESH_COOKIE_NAME, getClearRefreshCookieOptions());
      return res.status(401).json({
        success: false,
        message: 'Session expired. Please sign in again.',
      });
    }

    const user = await User.findById(existingSession.user);
    if (!user || !user.isActive || !user.isEmailVerified) {
      await Session.updateOne(
        { _id: existingSession._id },
        { $set: { revokedAt: now, revokeReason: 'account_unavailable' } }
      );
      res.clearCookie(REFRESH_COOKIE_NAME, getClearRefreshCookieOptions());
      return res.status(401).json({
        success: false,
        message: 'Account is unavailable. Please sign in again.',
      });
    }

    const nextRawRefreshToken = generateOpaqueToken(32);
    const nextRefreshTokenHash = hashToken(nextRawRefreshToken);

    const rotated = await Session.findOneAndUpdate(
      { _id: existingSession._id, revokedAt: null, expiresAt: { $gt: now } },
      {
        $set: {
          revokedAt: now,
          revokeReason: 'rotated',
          replacedByHash: nextRefreshTokenHash,
        },
      },
      { returnDocument: 'after' }
    );

    if (!rotated) {
      await Session.updateMany(
        { familyId: existingSession.familyId, revokedAt: null },
        { $set: { revokedAt: now, revokeReason: 'reuse_detected' } }
      );
      res.clearCookie(REFRESH_COOKIE_NAME, getClearRefreshCookieOptions());
      return res.status(401).json({
        success: false,
        message: 'Session rotation conflict. Please sign in again.',
      });
    }

    const newSession = await Session.create({
      user: user._id,
      familyId: existingSession.familyId,
      refreshTokenHash: nextRefreshTokenHash,
      expiresAt: new Date(now.getTime() + REFRESH_TOKEN_TTL_MS),
    });

    const accessToken = signAccessToken({
      userId: user._id,
      role: user.role,
      sessionId: newSession._id,
      tokenVersion: user.tokenVersion || 0,
    });

    res.cookie(REFRESH_COOKIE_NAME, nextRawRefreshToken, getRefreshCookieOptions());

    return res.status(200).json({
      success: true,
      message: 'Session refreshed',
      data: {
        accessToken,
        user: serializeUser(user),
      },
    });
  } catch (error) {
    return next(error);
  }
}

export async function logout(req, res, next) {
  try {
    const rawToken = req.cookies?.[REFRESH_COOKIE_NAME];
    if (rawToken && typeof rawToken === 'string') {
      const tokenHash = hashToken(rawToken);
      await Session.updateOne(
        { refreshTokenHash: tokenHash, revokedAt: null },
        { $set: { revokedAt: new Date(), revokeReason: 'logout' } }
      );
    }

    res.clearCookie(REFRESH_COOKIE_NAME, getClearRefreshCookieOptions());
    return res.status(200).json({
      success: true,
      message: 'Signed out successfully',
    });
  } catch (error) {
    return next(error);
  }
}

export function getMe(req, res) {
  return res.status(200).json({
    success: true,
    message: 'Authenticated user profile retrieved',
    data: {
      user: req.user,
    },
  });
}

export async function forgotPassword(req, res, next) {
  const genericResponse = {
    success: true,
    message:
      'If an active account matches that email address, we have sent a password reset link.',
  };

  try {
    const { email } = req.validatedBody;
    const user = await User.findOne({ email }).lean();

    if (!user || !user.isActive || !user.isEmailVerified) {
      return res.status(200).json(genericResponse);
    }

    const now = new Date();
    const rawResetToken = generateOpaqueToken(32);
    const tokenHash = hashToken(rawResetToken);
    const expiresAt = new Date(now.getTime() + RESET_TOKEN_TTL_MS);

    await PasswordResetToken.updateMany(
      { user: user._id, usedAt: null },
      { $set: { usedAt: now } }
    );

    await PasswordResetToken.create({
      user: user._id,
      tokenHash,
      expiresAt,
    });

    // Always build reset links from the trusted configured frontend URL, never request Host/Origin.
    const resetUrl = `${env.frontendUrl}/reset-password?token=${encodeURIComponent(rawResetToken)}`;

    try {
      await sendPasswordResetEmail({
        to: user.email,
        name: user.name,
        resetUrl,
        expiresInMinutes: 15,
      });
    } catch (mailError) {
      console.error(`Password reset email failed (${mailError.code || mailError.name || 'Error'}).`);
    }

    return res.status(200).json(genericResponse);
  } catch (error) {
    return next(error);
  }
}

export async function resetPassword(req, res, next) {
  try {
    const { token, password } = req.validatedBody;
    const tokenHash = hashToken(token);
    const now = new Date();

    const candidateReset = await PasswordResetToken.findOne({
      tokenHash,
      usedAt: null,
      expiresAt: { $gt: now },
    }).lean();

    if (!candidateReset) {
      return res.status(400).json({
        success: false,
        message: 'This password reset link is invalid or has expired.',
      });
    }

    const targetUser = await User.findById(candidateReset.user).select('+passwordHash');
    if (!targetUser) {
      return res.status(400).json({
        success: false,
        message: 'Unable to reset password for this account.',
      });
    }

    // Reject reusing the current password before consuming the reset link.
    const isSamePassword = await bcrypt.compare(password, targetUser.passwordHash);
    if (isSamePassword) {
      return res.status(400).json({
        success: false,
        message: 'Your new password must be different from your current password.',
      });
    }

    const resetRecord = await PasswordResetToken.findOneAndUpdate(
      { _id: candidateReset._id, usedAt: null, expiresAt: { $gt: now } },
      { $set: { usedAt: now } },
      { returnDocument: 'after' }
    );

    if (!resetRecord) {
      return res.status(400).json({
        success: false,
        message: 'This password reset link is invalid or has expired.',
      });
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

    const user = await User.findByIdAndUpdate(
      resetRecord.user,
      {
        $set: { passwordHash },
        $inc: { tokenVersion: 1 },
      },
      { returnDocument: 'after' }
    );

    if (!user) {
      return res.status(400).json({
        success: false,
        message: 'Unable to reset password for this account.',
      });
    }

    await Promise.all([
      Session.updateMany(
        { user: user._id, revokedAt: null },
        { $set: { revokedAt: now, revokeReason: 'password_reset' } }
      ),
      PasswordResetToken.updateMany(
        { user: user._id, usedAt: null },
        { $set: { usedAt: now } }
      ),
    ]);

    res.clearCookie(REFRESH_COOKIE_NAME, getClearRefreshCookieOptions());

    try {
      await sendPasswordChangedEmail({
        to: user.email,
        name: user.name,
      });
    } catch (mailError) {
      console.error(
        `Password changed confirmation email failed (${mailError.code || mailError.name || 'Error'}).`
      );
    }

    return res.status(200).json({
      success: true,
      message: 'Your password has been reset. Please sign in with your new password.',
    });
  } catch (error) {
    return next(error);
  }
}
