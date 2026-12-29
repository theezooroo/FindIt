import { Router } from 'express';
import {
  forgotPassword,
  getMe,
  login,
  logout,
  refresh,
  register,
  resendOtp,
  resetPassword,
  verifyEmail,
} from '../controllers/authController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { requireTrustedOrigin } from '../middleware/csrfProtection.js';
import {
  forgotPasswordLimiter,
  loginLimiter,
  otpResendLimiter,
  otpVerifyLimiter,
  refreshLimiter,
  registerEmailLimiter,
  registerIpLimiter,
  resetPasswordLimiter,
} from '../middleware/rateLimiters.js';
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resendOtpSchema,
  resetPasswordSchema,
  validateBody,
  verifyEmailSchema,
} from '../utils/validation.js';

const router = Router();

router.post(
  '/register',
  registerIpLimiter,
  registerEmailLimiter,
  validateBody(registerSchema),
  register
);

router.post(
  '/verify-email',
  otpVerifyLimiter,
  validateBody(verifyEmailSchema),
  verifyEmail
);

router.post(
  '/resend-otp',
  otpResendLimiter,
  validateBody(resendOtpSchema),
  resendOtp
);

router.post('/login', loginLimiter, validateBody(loginSchema), login);

router.post('/refresh', requireTrustedOrigin, refreshLimiter, refresh);

router.post('/logout', requireTrustedOrigin, logout);

router.get('/me', requireAuth, getMe);

router.post(
  '/forgot-password',
  forgotPasswordLimiter,
  validateBody(forgotPasswordSchema),
  forgotPassword
);

router.post(
  '/reset-password',
  resetPasswordLimiter,
  validateBody(resetPasswordSchema),
  resetPassword
);

export default router;
