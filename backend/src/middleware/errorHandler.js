import { env } from '../config/env.js';

export function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
}

// Express identifies error-handling middleware by its 4-parameter signature.
export function errorHandler(err, req, res, _next) {
  const statusCode = err.statusCode || 500;
  const isServerError = statusCode >= 500;

  if (isServerError && !env.isProduction) {
    console.error(`[API Error] ${req.method} ${req.originalUrl}`, err);
  }

  const safeMessage =
    statusCode === 503
      ? 'Service temporarily unavailable. Please try again shortly.'
      : isServerError && env.isProduction
        ? 'An unexpected server error occurred. Please try again later.'
        : err.message || 'An unexpected server error occurred. Please try again later.';

  res.status(statusCode).json({
    success: false,
    message: safeMessage,
  });
}

