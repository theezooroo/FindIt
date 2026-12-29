import crypto from 'node:crypto';
import { getCloudinaryClient } from '../config/cloudinary.js';
import { UploadAuthorization } from '../models/UploadAuthorization.js';

export const ALLOWED_IMAGE_FORMATS = Object.freeze(['jpg', 'jpeg', 'png', 'webp']);
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_IMAGES_PER_ITEM = 5;
export const UPLOAD_AUTH_TTL_MS = 15 * 60 * 1000;
export const HOURLY_IMAGE_QUOTA = 50;
const CLEANUP_RETRY_DELAY_MS = 5 * 60 * 1000;

function getSafeErrorTag(error) {
  return String(error?.http_code || error?.error?.http_code || error?.name || 'Error').slice(0, 60);
}

export async function createSignedUploadParams(userId, count = 1) {
  const { cloudinary, config } = getCloudinaryClient();
  const timestamp = Math.floor(Date.now() / 1000);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + UPLOAD_AUTH_TTL_MS);

  const authDocs = [];
  const signatures = [];

  for (let i = 0; i < count; i += 1) {
    const leafId = `${userId}_${crypto.randomUUID()}`;
    const fullPublicId = `${config.folder}/${leafId}`;

    const paramsToSign = {
      allowed_formats: ALLOWED_IMAGE_FORMATS.join(','),
      folder: config.folder,
      overwrite: 'false',
      public_id: leafId,
      timestamp,
    };

    if (config.uploadPreset) {
      paramsToSign.upload_preset = config.uploadPreset;
    }

    const signature = cloudinary.utils.api_sign_request(paramsToSign, config.apiSecret);

    authDocs.push({
      user: userId,
      publicId: fullPublicId,
      folder: config.folder,
      status: 'authorized',
      expiresAt,
    });

    signatures.push({
      publicId: fullPublicId,
      signature,
      timestamp,
      folder: config.folder,
      publicIdParam: leafId,
      allowedFormats: ALLOWED_IMAGE_FORMATS,
      maxBytes: MAX_IMAGE_BYTES,
      overwrite: false,
      ...(config.uploadPreset ? { uploadPreset: config.uploadPreset } : {}),
    });
  }

  await UploadAuthorization.insertMany(authDocs);

  return {
    cloudName: config.cloudName,
    apiKey: config.apiKey,
    uploadUrl: `https://api.cloudinary.com/v1_1/${config.cloudName}/image/upload`,
    expiresAt: expiresAt.toISOString(),
    signatures,
  };
}

export async function verifyUploadedAsset({ publicId, expectedFolder }) {
  if (!publicId || !publicId.startsWith(`${expectedFolder}/`)) {
    const err = new Error('Uploaded image does not belong to the authorized folder');
    err.statusCode = 400;
    throw err;
  }

  const { cloudinary } = getCloudinaryClient();
  let resource;

  try {
    resource = await cloudinary.api.resource(publicId, { resource_type: 'image' });
  } catch (error) {
    const httpCode = error?.http_code || error?.error?.http_code;
    const err = new Error(
      httpCode === 404
        ? 'Uploaded image could not be found. Please upload the image again.'
        : 'Unable to verify uploaded image right now. Please try again.'
    );
    err.statusCode = httpCode === 404 ? 400 : 502;
    throw err;
  }

  if (resource.resource_type !== 'image') {
    const err = new Error('Uploaded asset must be an image');
    err.statusCode = 400;
    throw err;
  }

  const format = String(resource.format || '').toLowerCase();
  if (!ALLOWED_IMAGE_FORMATS.includes(format)) {
    const err = new Error(
      `Unsupported image format (${format || 'unknown'}). Allowed: JPG, JPEG, PNG, WebP.`
    );
    err.statusCode = 400;
    throw err;
  }

  const bytes = Number(resource.bytes || 0);
  if (bytes <= 0 || bytes > MAX_IMAGE_BYTES) {
    const err = new Error('Uploaded image exceeds the maximum allowed size of 5 MB.');
    err.statusCode = 400;
    throw err;
  }

  if (resource.public_id !== publicId || !resource.secure_url) {
    const err = new Error('Uploaded asset metadata verification failed.');
    err.statusCode = 400;
    throw err;
  }

  return {
    url: resource.secure_url,
    publicId: resource.public_id,
    format,
    bytes,
    width: Number(resource.width || 0),
    height: Number(resource.height || 0),
  };
}

export async function destroyCloudinaryAsset(publicId, { maxRetries = 2 } = {}) {
  const { cloudinary } = getCloudinaryClient();
  let lastError = null;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      const result = await cloudinary.uploader.destroy(publicId, {
        resource_type: 'image',
        invalidate: true,
      });

      if (result?.result === 'ok' || result?.result === 'not found') {
        return { ok: true, result: result.result };
      }

      lastError = new Error(`Unexpected Cloudinary delete result: ${result?.result || 'unknown'}`);
    } catch (error) {
      lastError = error;
    }

    if (attempt < maxRetries) {
      await new Promise((resolve) => setTimeout(resolve, 150 * (attempt + 1)));
    }
  }

  return { ok: false, errorTag: getSafeErrorTag(lastError) };
}

export async function safeCleanupAssets(publicIds) {
  const uniqueIds = [...new Set((publicIds || []).filter(Boolean))];
  const summary = { deleted: [], pendingRetry: [] };

  for (const publicId of uniqueIds) {
    const outcome = await destroyCloudinaryAsset(publicId);
    const now = new Date();

    if (outcome.ok) {
      await UploadAuthorization.updateOne(
        { publicId, status: 'cleanup_pending' },
        {
          $set: {
            status: 'deleted',
            item: null,
            cleanupAfter: null,
            lastCleanupError: '',
          },
          $inc: { cleanupAttempts: 1 },
        }
      );
      summary.deleted.push(publicId);
    } else {
      await UploadAuthorization.updateOne(
        { publicId, status: 'cleanup_pending' },
        {
          $set: {
            status: 'cleanup_pending',
            item: null,
            cleanupAfter: new Date(now.getTime() + CLEANUP_RETRY_DELAY_MS),
            lastCleanupError: outcome.errorTag,
          },
          $inc: { cleanupAttempts: 1 },
        }
      );
      summary.pendingRetry.push(publicId);
    }
  }

  return summary;
}

// Bounded opportunistic cleanup of expired unattached uploads or retryable deletes for one user.
// Atomically claims each record as cleanup_pending BEFORE calling Cloudinary so it can never
// race with an attachment request or delete an active item's image.
export async function runOpportunisticCleanup(userId, limit = 5) {
  const now = new Date();
  const candidates = await UploadAuthorization.find({
    user: userId,
    $or: [
      { status: 'authorized', expiresAt: { $lte: now } },
      {
        status: 'cleanup_pending',
        cleanupAttempts: { $lt: 5 },
        $or: [{ cleanupAfter: null }, { cleanupAfter: { $lte: now } }],
      },
    ],
  })
    .limit(limit)
    .lean();

  if (candidates.length === 0) {
    return;
  }

  const claimedPublicIds = [];
  for (const doc of candidates) {
    if (doc.status === 'authorized') {
      const claimed = await UploadAuthorization.findOneAndUpdate(
        { _id: doc._id, status: 'authorized', expiresAt: { $lte: now } },
        { $set: { status: 'cleanup_pending' } },
        { returnDocument: 'after' }
      );
      if (claimed) {
        claimedPublicIds.push(claimed.publicId);
      }
    } else {
      claimedPublicIds.push(doc.publicId);
    }
  }

  if (claimedPublicIds.length > 0) {
    await safeCleanupAssets(claimedPublicIds);
  }
}
