import { z } from 'zod';

const MAX_BCRYPT_BYTES = 72;

const passwordSchema = z
  .string({ required_error: 'Password is required' })
  .min(8, 'Password must be at least 8 characters long')
  .refine(
    (value) => Buffer.byteLength(value, 'utf8') <= MAX_BCRYPT_BYTES,
    'Password cannot exceed 72 bytes'
  );

const emailSchema = z
  .string({ required_error: 'Email address is required' })
  .trim()
  .toLowerCase()
  .max(254, 'Email address cannot exceed 254 characters')
  .email('Please enter a valid email address');

const objectIdSchema = z
  .string({ required_error: 'Challenge ID is required' })
  .trim()
  .regex(/^[a-f\d]{24}$/i, 'Invalid challenge identifier');

export const registerSchema = z
  .object({
    name: z
      .string({ required_error: 'Full name is required' })
      .trim()
      .min(2, 'Full name must be at least 2 characters long')
      .max(100, 'Full name cannot exceed 100 characters'),
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string({ required_error: 'Confirm password is required' }),
  })
  .strict()
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const verifyEmailSchema = z
  .object({
    challengeId: objectIdSchema,
    email: emailSchema,
    otp: z
      .string({ required_error: 'Verification code is required' })
      .trim()
      .regex(/^\d{6}$/, 'Verification code must be exactly 6 digits'),
  })
  .strict();

export const resendOtpSchema = z
  .object({
    challengeId: objectIdSchema,
    email: emailSchema,
  })
  .strict();

export const loginSchema = z
  .object({
    email: emailSchema,
    password: z
      .string({ required_error: 'Password is required' })
      .min(1, 'Password is required')
      .refine(
        (value) => Buffer.byteLength(value, 'utf8') <= MAX_BCRYPT_BYTES,
        'Invalid email or password'
      ),
  })
  .strict();

export const forgotPasswordSchema = z
  .object({
    email: emailSchema,
  })
  .strict();

export const resetPasswordSchema = z
  .object({
    token: z
      .string({ required_error: 'Reset token is required' })
      .trim()
      .min(20, 'Invalid or expired reset link')
      .max(200, 'Invalid or expired reset link'),
    password: passwordSchema,
    confirmPassword: z.string({ required_error: 'Confirm password is required' }),
  })
  .strict()
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export function validateBody(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const firstIssue = result.error.issues[0];
      const fieldErrors = {};

      for (const issue of result.error.issues) {
        const key = issue.path.join('.') || 'body';
        if (!fieldErrors[key]) {
          fieldErrors[key] = issue.message;
        }
      }

      return res.status(400).json({
        success: false,
        message: firstIssue?.message || 'Invalid request data',
        errors: fieldErrors,
      });
    }

    req.validatedBody = result.data;
    return next();
  };
}
