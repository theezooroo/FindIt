import { env } from '../config/env.js';

function getOriginFromReferer(referer) {
  try {
    return new URL(referer).origin;
  } catch {
    return null;
  }
}

// Explicit origin/CSRF guard for cookie-authenticated endpoints (refresh, logout).
export function requireTrustedOrigin(req, res, next) {
  const secFetchSite = req.headers['sec-fetch-site'];
  if (secFetchSite === 'cross-site') {
    return res.status(403).json({
      success: false,
      message: 'Cross-site request blocked',
    });
  }

  const origin = req.headers.origin;
  if (origin) {
    if (!env.clientOrigins.includes(origin)) {
      return res.status(403).json({
        success: false,
        message: 'Untrusted request origin',
      });
    }
    return next();
  }

  const referer = req.headers.referer;
  if (referer) {
    const refererOrigin = getOriginFromReferer(referer);
    if (!refererOrigin || !env.clientOrigins.includes(refererOrigin)) {
      return res.status(403).json({
        success: false,
        message: 'Untrusted request referer',
      });
    }
  }

  return next();
}
