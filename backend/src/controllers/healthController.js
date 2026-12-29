import { getDatabaseStatus } from '../config/db.js';

export function getHealthStatus(_req, res) {
  const dbStatus = getDatabaseStatus();
  const statusCode = dbStatus.isConnected ? 200 : 503;

  res.status(statusCode).json({
    success: dbStatus.isConnected,
    message: dbStatus.isConnected
      ? 'FindIt API and database are healthy'
      : 'FindIt API is running, but the database is unavailable',
    data: {
      service: 'findit-api',
      status: dbStatus.isConnected ? 'healthy' : 'degraded',
      database: {
        status: dbStatus.state,
      },
      rateLimiting: {
        store: 'mongodb',
        status: dbStatus.isConnected ? 'ready' : 'unavailable',
      },
      timestamp: new Date().toISOString(),
    },
  });
}
