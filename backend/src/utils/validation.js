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

export function validateQuery(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      const firstIssue = result.error.issues[0];
      return res.status(400).json({
        success: false,
        message: firstIssue?.message || 'Invalid query parameters',
      });
    }

    req.validatedQuery = result.data;
    return next();
  };
}

// Phase 4.2 Item Management validation schemas
const CATEGORY_ALIASES = Object.freeze({
  electronics: 'electronics',
  books: 'books',
  wallets: 'wallets',
  id_cards: 'id_cards',
  'id cards': 'id_cards',
  idcards: 'id_cards',
  keys: 'keys',
  bags: 'bags',
  accessories: 'accessories',
  clothing: 'clothing',
  other: 'other',
  others: 'other',
});

const itemCategorySchema = z
  .string({ required_error: 'Category is required' })
  .trim()
  .toLowerCase()
  .transform((value) => CATEGORY_ALIASES[value] || '')
  .refine((value) => value.length > 0, 'Invalid item category');

const itemDateSchema = z
  .string({ required_error: 'Item date is required' })
  .trim()
  .refine((value) => {
    const parsed = new Date(value);
    return !Number.isNaN(parsed.getTime());
  }, 'Please provide a valid item date')
  .transform((value) => new Date(value))
  .refine(
    (date) => date.getTime() <= Date.now() + 24 * 60 * 60 * 1000,
    'Item date cannot be in the future'
  );

const publicIdStringSchema = z
  .string()
  .trim()
  .min(3, 'Invalid image publicId')
  .max(200, 'Invalid image publicId')
  .regex(/^[a-zA-Z0-9/_-]+$/, 'Invalid image publicId format');

const imageSubmissionSchema = z
  .object({
    publicId: publicIdStringSchema,
    altText: z.string().trim().max(160, 'Alt text cannot exceed 160 characters').optional().default(''),
  })
  .strict();

export const uploadSignatureSchema = z
  .object({
    count: z.coerce
      .number()
      .int('Image count must be an integer')
      .min(1, 'Request at least 1 upload signature')
      .max(5, 'You can authorize at most 5 images per request')
      .optional()
      .default(1),
  })
  .strict();

export const createItemSchema = z
  .object({
    type: z.enum(['lost', 'found'], {
      message: 'Type must be either lost or found',
    }),
    title: z
      .string({ required_error: 'Title is required' })
      .trim()
      .min(2, 'Title must be at least 2 characters long')
      .max(120, 'Title cannot exceed 120 characters'),
    description: z
      .string({ required_error: 'Description is required' })
      .trim()
      .min(5, 'Description must be at least 5 characters long')
      .max(2000, 'Description cannot exceed 2000 characters'),
    category: itemCategorySchema,
    color: z.string().trim().max(50, 'Color cannot exceed 50 characters').optional().default(''),
    brand: z.string().trim().max(80, 'Brand cannot exceed 80 characters').optional().default(''),
    location: z
      .string({ required_error: 'Location is required' })
      .trim()
      .min(2, 'Location must be at least 2 characters long')
      .max(150, 'Location cannot exceed 150 characters'),
    itemDate: itemDateSchema,
    images: z
      .array(imageSubmissionSchema)
      .max(5, 'A maximum of 5 images can be attached to an item')
      .optional()
      .default([]),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.type === 'found' && data.images.length < 1) {
      ctx.addIssue({
        code: 'custom',
        path: ['images'],
        message: 'At least one image is required when reporting a found item',
      });
    }

    const seen = new Set();
    for (const img of data.images) {
      if (seen.has(img.publicId)) {
        ctx.addIssue({
          code: 'custom',
          path: ['images'],
          message: 'Duplicate image submissions are not allowed',
        });
        break;
      }
      seen.add(img.publicId);
    }
  });

export const updateItemSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(2, 'Title must be at least 2 characters long')
      .max(120, 'Title cannot exceed 120 characters')
      .optional(),
    description: z
      .string()
      .trim()
      .min(5, 'Description must be at least 5 characters long')
      .max(2000, 'Description cannot exceed 2000 characters')
      .optional(),
    category: itemCategorySchema.optional(),
    color: z.string().trim().max(50, 'Color cannot exceed 50 characters').optional(),
    brand: z.string().trim().max(80, 'Brand cannot exceed 80 characters').optional(),
    location: z
      .string()
      .trim()
      .min(2, 'Location must be at least 2 characters long')
      .max(150, 'Location cannot exceed 150 characters')
      .optional(),
    itemDate: itemDateSchema.optional(),
    status: z.enum(['open', 'resolved']).optional(),
    addImages: z
      .array(imageSubmissionSchema)
      .max(5, 'Cannot add more than 5 images at once')
      .optional()
      .default([]),
    removeImagePublicIds: z
      .array(publicIdStringSchema)
      .max(5, 'Cannot remove more than 5 images at once')
      .optional()
      .default([]),
  })
  .strict();

export const listItemsQuerySchema = z.object({
  q: z.string().trim().max(100, 'Search query cannot exceed 100 characters').optional(),
  type: z.enum(['lost', 'found']).optional(),
  category: itemCategorySchema.optional(),
  location: z.string().trim().max(100, 'Location filter cannot exceed 100 characters').optional(),
  status: z.enum(['open', 'resolved', 'expired']).optional(),
  fromDate: z
    .string()
    .trim()
    .refine((value) => !Number.isNaN(new Date(value).getTime()), 'Invalid fromDate')
    .transform((value) => new Date(value))
    .optional(),
  toDate: z
    .string()
    .trim()
    .refine((value) => !Number.isNaN(new Date(value).getTime()), 'Invalid toDate')
    .transform((value) => new Date(value))
    .optional(),
  sort: z.enum(['newest', 'oldest']).optional().default('newest'),
  page: z.coerce.number().int().min(1, 'Page must be at least 1').optional().default(1),
  limit: z.coerce
    .number()
    .int()
    .min(1, 'Limit must be at least 1')
    .max(50, 'Maximum page size is 50')
    .optional()
    .default(12),
});

export function isValidObjectId(value) {
  return typeof value === 'string' && /^[a-f\d]{24}$/i.test(value);
}

// Unified Private Messaging, Abuse Reporting & Admin Moderation schemas
export const createConversationSchema = z
  .object({
    itemId: z
      .string()
      .trim()
      .regex(/^[a-f\d]{24}$/i, 'Invalid item ID')
      .optional(),
    recipientId: z
      .string()
      .trim()
      .regex(/^[a-f\d]{24}$/i, 'Invalid recipient ID')
      .optional(),
  })
  .strict()
  .refine(
    (data) => Boolean(data.itemId || data.recipientId),
    'Either itemId or recipientId is required'
  );

export const sendMessageSchema = z
  .object({
    text: z
      .string({ required_error: 'Message text is required' })
      .trim()
      .min(1, 'Message cannot be empty')
      .max(1000, 'Message cannot exceed 1000 characters'),
    itemId: z
      .string()
      .trim()
      .regex(/^[a-f\d]{24}$/i, 'Invalid item ID')
      .optional(),
    replyToMessageId: z
      .string()
      .trim()
      .regex(/^[a-f\d]{24}$/i, 'Invalid reply message ID')
      .optional(),
    clientMessageId: z
      .string()
      .trim()
      .min(4, 'Invalid client message ID')
      .max(80, 'Invalid client message ID')
      .regex(/^[a-zA-Z0-9_-]+$/, 'Invalid client message ID format')
      .optional(),
  })
  .strict();

export const editMessageSchema = z
  .object({
    text: z
      .string({ required_error: 'Message text is required' })
      .trim()
      .min(1, 'Message cannot be empty')
      .max(1000, 'Message cannot exceed 1000 characters'),
  })
  .strict();

export const sendFirstMessageSchema = z
  .object({
    itemId: z
      .string({ required_error: 'Item ID is required to start a conversation' })
      .trim()
      .regex(/^[a-f\d]{24}$/i, 'Invalid item ID'),
    text: z
      .string({ required_error: 'Message text is required' })
      .trim()
      .min(1, 'Message cannot be empty')
      .max(1000, 'Message cannot exceed 1000 characters'),
    attachItem: z.boolean().optional().default(true),
    clientMessageId: z
      .string()
      .trim()
      .min(4, 'Invalid client message ID')
      .max(80, 'Invalid client message ID')
      .regex(/^[a-zA-Z0-9_-]+$/, 'Invalid client message ID format')
      .optional(),
  })
  .strict();

export const abuseReportSchema = z
  .object({
    reason: z
      .string({ required_error: 'Please describe the reason for reporting' })
      .trim()
      .min(5, 'Reason must be at least 5 characters long')
      .max(500, 'Reason cannot exceed 500 characters'),
    messageId: z
      .string()
      .trim()
      .regex(/^[a-f\d]{24}$/i, 'Invalid message ID')
      .optional(),
  })
  .strict();

export const adminUserStatusSchema = z
  .object({
    isActive: z.boolean(),
    reason: z.string().trim().max(500).optional().default(''),
  })
  .strict();

export const adminModerateItemSchema = z
  .object({
    action: z.enum(['hide', 'unhide', 'resolve', 'expire']),
    reason: z
      .string({ required_error: 'Moderation reason is required' })
      .trim()
      .min(5, 'Provide a brief reason (at least 5 characters)')
      .max(500),
  })
  .strict();

export const adminAbuseReviewSchema = z
  .object({
    status: z.enum(['reviewed', 'dismissed']),
    resolutionNote: z
      .string({ required_error: 'Resolution note is required' })
      .trim()
      .min(5, 'Provide a brief resolution note (at least 5 characters)')
      .max(500),
  })
  .strict();
