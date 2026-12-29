import app from '../src/app.js';
import { connectDatabase } from '../src/config/db.js';

// Vercel serverless entry point — reuses cached MongoDB connection across warm invocations.
// Does NOT call app.listen() or Model.init() per request (indexes are initialized separately).
export default async function handler(req, res) {
  try {
    await connectDatabase();
    return app(req, res);
  } catch (error) {
    console.error(`Serverless DB init error (${error.code || error.name || 'Error'}).`);
    return res.status(503).json({
      success: false,
      message: 'Service temporarily unavailable. Please try again shortly.',
    });
  }
}
