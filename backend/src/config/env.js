import dotenv from 'dotenv';

dotenv.config();

const rawOrigins = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
const parsedPort = Number.parseInt(process.env.PORT || '5000', 10);

export const env = Object.freeze({
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number.isNaN(parsedPort) ? 5000 : parsedPort,
  clientOrigins: rawOrigins
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  mongoUri: (process.env.MONGODB_URI || '').trim(),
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
