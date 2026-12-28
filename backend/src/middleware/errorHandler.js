import { env } from '../config/env.js';

export function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
}

// Express identifies error-handling middleware by its 4-parameter signature.
export function errorHandler(err, _req, res, _next) {
  const statusCode = err.statusCode || 500;
  const isServerError = statusCode >= 500;

  if (isServerError && !env.isProduction) {
    console.error('[API Error]', err);
  }

  res.status(statusCode).json({
    success: false,
    message:
      isServerError && env.isProduction
        ? 'An unexpected server error occurred'
        : err.message || 'Internal Server Error',
  });
}

