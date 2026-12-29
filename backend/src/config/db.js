import mongoose from 'mongoose';
import { getRequiredMongoUri } from './env.js';

const READY_STATES = Object.freeze({
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
});

// Cache the connection promise across calls to prevent duplicate pools
// during local startup and future serverless warm invocations.
let connectionPromise = null;
let listenersRegistered = false;

function registerConnectionListeners() {
  if (listenersRegistered) {
    return;
  }

  listenersRegistered = true;

  mongoose.connection.on('connected', () => {
    console.log('MongoDB connection established.');
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('MongoDB disconnected.');
  });

  mongoose.connection.on('error', (error) => {
    // Log only the error name/code — never print URIs, credentials or cluster details.
    console.error(
      `MongoDB runtime error (${error.name || 'Error'}${error.code ? `:${error.code}` : ''}).`
    );
  });
}

function getSafeConnectionError(error) {
  if (
    error?.message?.startsWith('MONGODB_URI is missing') ||
    error?.message?.startsWith('MONGODB_URI is invalid')
  ) {
    return error;
  }

  const safeError = new Error(
    'Failed to connect to MongoDB Atlas. Verify MONGODB_URI, database user permissions and Atlas Network Access.'
  );
  safeError.code = error?.code || error?.name || 'DB_CONNECTION_ERROR';
  return safeError;
}

export async function connectDatabase() {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  const uri = getRequiredMongoUri();
  registerConnectionListeners();

  if (!connectionPromise) {
    connectionPromise = mongoose
      .connect(uri, {
        maxPoolSize: 5,
        serverSelectionTimeoutMS: 5000,
        socketTimeoutMS: 45000,
      })
      .then((instance) => instance.connection)
      .catch((error) => {
        connectionPromise = null;
        throw getSafeConnectionError(error);
      });
  }

  return connectionPromise;
}

export async function disconnectDatabase() {
  if (mongoose.connection.readyState === 0) {
    return;
  }

  await mongoose.disconnect();
  connectionPromise = null;
}

export function getDatabaseStatus() {
  const readyState = mongoose.connection.readyState;
  return {
    state: READY_STATES[readyState] || 'unknown',
    isConnected: readyState === 1,
  };
}
