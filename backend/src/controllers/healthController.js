import { env } from '../config/env.js';

export function getHealthStatus(_req, res) {
  res.status(200).json({
    success: true,
    message: 'FindIt API is running',
    data: {
      service: 'findit-api',
      status: 'healthy',
      environment: env.nodeEnv,
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    },
  });
}

