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
  emailProvider: (process.env.EMAIL_PROVIDER || 'smtp').trim().toLowerCase(),
  smtp: Object.freeze({
    host: (process.env.SMTP_HOST || '').trim(),
    port: Number.isNaN(parsedSmtpPort) ? 465 : parsedSmtpPort,
    secure: String(process.env.SMTP_SECURE || 'true').toLowerCase() === 'true',
    user: (process.env.SMTP_USER || '').trim(),
    pass: (process.env.SMTP_PASS || '').trim(),
    mailFrom: (process.env.MAIL_FROM || '').trim(),
  }),
  brevo: Object.freeze({
    apiKey: (process.env.BREVO_API_KEY || '').trim(),
    apiUrl: 'https://api.brevo.com/v3/smtp/email',
    timeoutMs: 10000,
    defaultSenderName: 'FindIt',
    defaultSenderEmail: 'finditcampushelp@gmail.com',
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

function parseMailFrom(mailFrom, fallbackName, fallbackEmail) {
  const raw = String(mailFrom || '').trim();
  const match = raw.match(/^(?:"?([^"<]+)"?\s*)?<([^>\s]+@[^>\s]+)>$/);
  if (match) {
    return {
      name: (match[1] || fallbackName).trim(),
      email: match[2].trim(),
    };
  }
  if (/^[^\s@]+@[^\s@]+$/.test(raw)) {
    return { name: fallbackName, email: raw };
  }
  return { name: fallbackName, email: fallbackEmail };
}

export function getRequiredBrevoConfig() {
  const apiKey = (
    Object.prototype.hasOwnProperty.call(process.env, 'BREVO_API_KEY')
      ? process.env.BREVO_API_KEY || ''
      : env.brevo.apiKey || ''
  ).trim();
  if (!apiKey) {
    const err = new Error('Brevo email delivery is not configured.');
    err.code = 'BREVO_BAD_CONFIG';
    err.statusCode = 503;
    throw err;
  }

  const mailFrom = (
    Object.prototype.hasOwnProperty.call(process.env, 'MAIL_FROM')
      ? process.env.MAIL_FROM || ''
      : env.smtp.mailFrom || ''
  ).trim();
  const sender = parseMailFrom(
    mailFrom,
    env.brevo.defaultSenderName,
    env.brevo.defaultSenderEmail
  );

  return {
    apiKey,
    apiUrl: env.brevo.apiUrl,
    timeoutMs: env.brevo.timeoutMs,
    sender,
  };
}

export function getActiveEmailProvider() {
  return (process.env.EMAIL_PROVIDER || env.emailProvider || 'smtp').trim().toLowerCase();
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

const PLACEHOLDER_PATTERN =
  /replace-with|<username>|<password>|<cluster-host>|<database-name>|<your-[^>]+>|your-(?:cloud-name|cloudinary-|email|gmail|secret|api-key)|changeme/i;
const EMAIL_PATTERN = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]', '0.0.0.0']);

function isPlaceholderValue(value) {
  return PLACEHOLDER_PATTERN.test(String(value || ''));
}

function parseStrictMailFrom(rawValue) {
  const raw = String(rawValue || '').trim();
  if (!raw) return null;
  const match = raw.match(/^(?:"?([^"<]+)"?\s*)?<([^>\s]+@[^>\s]+)>$/);
  if (match && EMAIL_PATTERN.test(match[2].trim())) {
    return match[2].trim();
  }
  if (EMAIL_PATTERN.test(raw)) {
    return raw;
  }
  return null;
}

function validateHttpsOrigin(rawValue, { requireExactOrigin = false } = {}) {
  const raw = String(rawValue || '').trim();
  if (!raw) return 'is missing';
  if (raw.includes('*')) return 'must not contain wildcards (*)';
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return 'must be a valid URL';
  }
  if (parsed.protocol !== 'https:') return 'must use https:// in production';
  if (parsed.username || parsed.password) return 'must not contain embedded credentials';
  if (LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())) {
    return 'must not point to localhost or a loopback address in production';
  }
  if (requireExactOrigin && raw !== parsed.origin) {
    return 'must be an exact origin with no trailing slash, path, query, or fragment';
  }
  if (parsed.search || parsed.hash) {
    return 'must not contain query parameters or fragments';
  }
  return null;
}

/**
 * Fail-fast production environment validator.
 * Reports ONLY variable names and rule descriptions — never logs or throws secret values.
 * Accepts an explicit sourceEnv map so unit tests can verify rules without mutating process.env.
 */
export function validateProductionConfig(sourceEnv = process.env) {
  const get = (key) => String(sourceEnv[key] ?? '').trim();
  const errors = [];

  const portRaw = get('PORT');
  if (portRaw) {
    const portNum = Number(portRaw);
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      errors.push('PORT must be an integer between 1 and 65535.');
    }
  }

  // MongoDB URI
  const mongoUri = get('MONGODB_URI');
  if (!mongoUri) {
    errors.push('MONGODB_URI is required.');
  } else if (!mongoUri.startsWith('mongodb://') && !mongoUri.startsWith('mongodb+srv://')) {
    errors.push('MONGODB_URI must begin with mongodb:// or mongodb+srv://.');
  } else if (isPlaceholderValue(mongoUri)) {
    errors.push('MONGODB_URI must not contain placeholder values.');
  }

  // Authentication secrets (must be strong, non-placeholder, and distinct)
  const jwtSecret = get('JWT_ACCESS_SECRET');
  const otpSecret = get('OTP_HASH_SECRET');
  if (!jwtSecret || jwtSecret.length < 32) {
    errors.push('JWT_ACCESS_SECRET is required and must be at least 32 characters.');
  } else if (isPlaceholderValue(jwtSecret)) {
    errors.push('JWT_ACCESS_SECRET must not use a placeholder value.');
  }
  if (!otpSecret || otpSecret.length < 32) {
    errors.push('OTP_HASH_SECRET is required and must be at least 32 characters.');
  } else if (isPlaceholderValue(otpSecret)) {
    errors.push('OTP_HASH_SECRET must not use a placeholder value.');
  }
  if (jwtSecret && otpSecret && jwtSecret === otpSecret) {
    errors.push('JWT_ACCESS_SECRET and OTP_HASH_SECRET must be distinct values.');
  }

  // Frontend origins (exact HTTPS origins for CORS/CSRF and HTTPS URL for reset links)
  const rawClientOrigins = get('CLIENT_ORIGIN');
  if (!rawClientOrigins) {
    errors.push('CLIENT_ORIGIN is required.');
  } else {
    const origins = rawClientOrigins.split(',').map((o) => o.trim()).filter(Boolean);
    if (origins.length === 0) {
      errors.push('CLIENT_ORIGIN must contain at least one valid https:// origin.');
    } else {
      origins.forEach((origin, idx) => {
        const issue = validateHttpsOrigin(origin, { requireExactOrigin: true });
        if (issue) {
          errors.push(`CLIENT_ORIGIN entry #${idx + 1} ${issue}.`);
        }
      });
    }
  }

  const frontendUrl = get('FRONTEND_URL');
  const frontendIssue = validateHttpsOrigin(frontendUrl, { requireExactOrigin: false });
  if (frontendIssue) {
    errors.push(`FRONTEND_URL ${frontendIssue}.`);
  }

  // Email delivery configuration (explicit provider required in production)
  const emailProvider = get('EMAIL_PROVIDER').toLowerCase();
  const mailFrom = get('MAIL_FROM');
  if (!emailProvider) {
    errors.push('EMAIL_PROVIDER is required in production ("brevo" recommended on Render, or "smtp").');
  } else if (emailProvider === 'brevo') {
    const brevoApiKey = get('BREVO_API_KEY');
    if (!brevoApiKey) {
      errors.push('BREVO_API_KEY is required when EMAIL_PROVIDER=brevo.');
    } else if (isPlaceholderValue(brevoApiKey)) {
      errors.push('BREVO_API_KEY must not use a placeholder value.');
    }
    if (mailFrom && !parseStrictMailFrom(mailFrom)) {
      errors.push('MAIL_FROM must contain a valid email address.');
    }
  } else if (emailProvider === 'smtp') {
    const smtpHost = get('SMTP_HOST');
    const smtpUser = get('SMTP_USER');
    const smtpPass = get('SMTP_PASS');
    const smtpPortRaw = get('SMTP_PORT');

    if (!smtpHost || isPlaceholderValue(smtpHost)) {
      errors.push('SMTP_HOST is required when EMAIL_PROVIDER=smtp.');
    }
    if (!smtpUser || isPlaceholderValue(smtpUser)) {
      errors.push('SMTP_USER is required when EMAIL_PROVIDER=smtp.');
    }
    if (!smtpPass || isPlaceholderValue(smtpPass)) {
      errors.push('SMTP_PASS is required when EMAIL_PROVIDER=smtp.');
    }
    if (!mailFrom || !parseStrictMailFrom(mailFrom) || isPlaceholderValue(mailFrom)) {
      errors.push('MAIL_FROM must contain a valid sender email address when EMAIL_PROVIDER=smtp.');
    }
    if (smtpPortRaw) {
      const smtpPort = Number(smtpPortRaw);
      if (!Number.isInteger(smtpPort) || smtpPort < 1 || smtpPort > 65535) {
        errors.push('SMTP_PORT must be an integer between 1 and 65535.');
      }
    }
  } else {
    errors.push('EMAIL_PROVIDER must be either "brevo" or "smtp".');
  }

  // Cloudinary configuration
  for (const key of ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET']) {
    const val = get(key);
    if (!val) {
      errors.push(`${key} is required.`);
    } else if (isPlaceholderValue(val)) {
      errors.push(`${key} must not use a placeholder value.`);
    }
  }

  // Scheduled cleanup cron secret
  const cleanupSecret = get('CLEANUP_CRON_SECRET') || get('CRON_SECRET');
  if (!cleanupSecret || cleanupSecret.length < 16) {
    errors.push('CLEANUP_CRON_SECRET (or CRON_SECRET) is required and must be at least 16 characters.');
  } else if (isPlaceholderValue(cleanupSecret)) {
    errors.push('CLEANUP_CRON_SECRET must not use a placeholder value.');
  }

  if (errors.length > 0) {
    const err = new Error(
      `Invalid production configuration (${errors.length} issue${errors.length === 1 ? '' : 's'}):\n- ${errors.join('\n- ')}`
    );
    err.code = 'INVALID_PRODUCTION_CONFIG';
    err.errors = errors;
    throw err;
  }

  return { ok: true };
}
