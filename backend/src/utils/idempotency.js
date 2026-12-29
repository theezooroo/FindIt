import crypto from 'node:crypto';
import { IdempotencyKey } from '../models/IdempotencyKey.js';

const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

export function extractIdempotencyKey(req) {
  const raw = req.headers['idempotency-key'];
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 128) return null;
  return trimmed;
}

export function hashRequestPayload(payload) {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(payload ?? {}))
    .digest('hex');
}

export async function findIdempotentResponse({ userId, operation, key, requestHash }) {
  if (!key) return { status: 'none' };

  const existing = await IdempotencyKey.findOne({ user: userId, operation, key }).lean();
  if (!existing) return { status: 'none' };

  if (existing.requestHash !== requestHash) {
    return { status: 'conflict' };
  }

  return {
    status: 'replay',
    statusCode: existing.statusCode,
    responseBody: existing.responseBody,
  };
}

export async function saveIdempotentResponse({
  userId,
  operation,
  key,
  requestHash,
  statusCode,
  responseBody,
}) {
  if (!key) return;

  try {
    await IdempotencyKey.create({
      user: userId,
      operation,
      key,
      requestHash,
      statusCode,
      responseBody,
      expiresAt: new Date(Date.now() + IDEMPOTENCY_TTL_MS),
    });
  } catch (error) {
    // Duplicate race on same key is harmless once the first write persisted.
    if (error?.code !== 11000) {
      throw error;
    }
  }
}
