import dotenv from 'dotenv';

dotenv.config();

const rawOrigins = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
const parsedPort = Number.parseInt(process.env.PORT || '5000', 10);
const parsedSmtpPort = Number.parseInt(process.env.SMTP_PORT || '465', 10);

export const env = Object.freeze({
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number.isNaN(parsedPort) ? 5000 : parsedPort,
  clientOrigins: rawOrigins
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  frontendUrl: (process.env.FRONTEND_URL || rawOrigins.split(',')[0] || 'http://localhost:5173')
    .trim()
    .replace(/\/+$/, ''),
  mongoUri: (process.env.MONGODB_URI || '').trim(),
  jwtAccessSecret: (process.env.JWT_ACCESS_SECRET || '').trim(),
  otpHashSecret: (process.env.OTP_HASH_SECRET || '').trim(),
  jwtIssuer: (process.env.JWT_ISSUER || 'findit-api').trim(),
  jwtAudience: (process.env.JWT_AUDIENCE || 'findit-web').trim(),
  smtp: Object.freeze({
    host: (process.env.SMTP_HOST || '').trim(),
    port: Number.isNaN(parsedSmtpPort) ? 465 : parsedSmtpPort,
    secure: String(process.env.SMTP_SECURE || 'true').toLowerCase() === 'true',
    user: (process.env.SMTP_USER || '').trim(),
    pass: (process.env.SMTP_PASS || '').trim(),
    mailFrom: (process.env.MAIL_FROM || '').trim(),
  }),
  cloudinary: Object.freeze({
    cloudName: (process.env.CLOUDINARY_CLOUD_NAME || '').trim(),
    apiKey: (process.env.CLOUDINARY_API_KEY || '').trim(),
    apiSecret: (process.env.CLOUDINARY_API_SECRET || '').trim(),
    folder: (process.env.CLOUDINARY_FOLDER || 'findit').trim().replace(/^\/+|\/+$/g, '') || 'findit',
    uploadPreset: (process.env.CLOUDINARY_UPLOAD_PRESET || '').trim(),
  }),
  cleanupCronSecret: (process.env.CLEANUP_CRON_SECRET || process.env.CRON_SECRET || '').trim(),
  enableApiDocs:
    String(process.env.ENABLE_API_DOCS || '').toLowerCase() === 'true' ||
    process.env.NODE_ENV !== 'production',
  isProduction: process.env.NODE_ENV === 'production',
});

export function getRequiredMongoUri() {
  if (!env.mongoUri) {
    throw new Error(
      'MONGODB_URI is missing. Add it to backend/.env before starting the server.'
    );
  }

  const hasValidProtocol =
    env.mongoUri.startsWith('mongodb://') ||
    env.mongoUri.startsWith('mongodb+srv://');

  if (!hasValidProtocol) {
    throw new Error(
      'MONGODB_URI is invalid. It must begin with mongodb:// or mongodb+srv://.'
    );
  }

  return env.mongoUri;
}

export function getRequiredAuthConfig() {
  if (!env.jwtAccessSecret || env.jwtAccessSecret.length < 32) {
    throw new Error(
      'JWT_ACCESS_SECRET is missing or too short (minimum 32 characters).'
    );
  }

  if (!env.otpHashSecret || env.otpHashSecret.length < 32) {
    throw new Error(
      'OTP_HASH_SECRET is missing or too short (minimum 32 characters).'
    );
  }

  return {
    jwtAccessSecret: env.jwtAccessSecret,
    otpHashSecret: env.otpHashSecret,
    jwtIssuer: env.jwtIssuer,
    jwtAudience: env.jwtAudience,
    frontendUrl: env.frontendUrl,
  };
}

export function getRequiredSmtpConfig() {
  const { host, port, secure, user, pass, mailFrom } = env.smtp;
  const missing = [];

  if (!host) missing.push('SMTP_HOST');
  if (!user) missing.push('SMTP_USER');
  if (!pass) missing.push('SMTP_PASS');
  if (!mailFrom) missing.push('MAIL_FROM');

  if (missing.length > 0) {
    throw new Error(
      `Missing SMTP configuration variable(s): ${missing.join(', ')}.`
    );
  }

  return { host, port, secure, user, pass, mailFrom };
}

export function getRequiredCloudinaryConfig() {
  const { cloudName, apiKey, apiSecret, folder, uploadPreset } = env.cloudinary;
  const missing = [];

  if (!cloudName) missing.push('CLOUDINARY_CLOUD_NAME');
  if (!apiKey) missing.push('CLOUDINARY_API_KEY');
  if (!apiSecret) missing.push('CLOUDINARY_API_SECRET');

  if (missing.length > 0) {
    throw new Error(
      `Missing Cloudinary configuration variable(s): ${missing.join(', ')}.`
    );
  }

  return { cloudName, apiKey, apiSecret, folder, uploadPreset };
}
