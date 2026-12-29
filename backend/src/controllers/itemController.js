import { Conversation } from '../models/Conversation.js';
import { Item } from '../models/Item.js';
import { Message } from '../models/Message.js';
import { UploadAuthorization } from '../models/UploadAuthorization.js';
import { User } from '../models/User.js';
import { UserBlock } from '../models/UserBlock.js';
import {
  HOURLY_IMAGE_QUOTA,
  MAX_IMAGES_PER_ITEM,
  createSignedUploadParams,
  runOpportunisticCleanup,
  safeCleanupAssets,
  verifyUploadedAsset,
} from '../services/cloudinaryService.js';
import { createNotification } from '../services/notificationService.js';
import {
  extractIdempotencyKey,
  findIdempotentResponse,
  hashRequestPayload,
  saveIdempotentResponse,
} from '../utils/idempotency.js';
import {
  OPEN_ITEM_TTL_MS,
  buildNonExpiredOpenFilter,
  buildPairKey,
  computeOpenExpiry,
  computeResolvedExpiry,
  getEffectiveItemExpiresAt,
  getEffectiveItemStatus,
} from '../utils/retention.js';
import { isValidObjectId } from '../utils/validation.js';

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeEndOfDay(date) {
  const normalized = new Date(date);
  if (
    normalized.getUTCHours() === 0 &&
    normalized.getUTCMinutes() === 0 &&
    normalized.getUTCSeconds() === 0 &&
    normalized.getUTCMilliseconds() === 0
  ) {
    normalized.setUTCHours(23, 59, 59, 999);
  }
  return normalized;
}

function serializeItem(item, extras = {}, now = new Date()) {
  const reporter = item.reportedBy;
  const reportedBy =
    reporter && typeof reporter === 'object' && reporter._id
      ? { id: String(reporter._id), name: reporter.name || 'FindIt User' }
      : { id: String(reporter) };

  const effectiveStatus = getEffectiveItemStatus(item, now);
  const expiresAt = getEffectiveItemExpiresAt(item);

  return {
    id: String(item._id),
    reportedBy,
    type: item.type,
    title: item.title,
    description: item.description,
    category: item.category,
    color: item.color || '',
    brand: item.brand || '',
    location: item.location,
    itemDate: item.itemDate,
    images:
      effectiveStatus === 'expired'
        ? []
        : (item.images || []).map((img) => ({
            url: img.url,
            publicId: img.publicId,
            format: img.format || '',
            bytes: img.bytes || 0,
            width: img.width || 0,
            height: img.height || 0,
            altText: img.altText || '',
          })),
    status: effectiveStatus,
    resolvedAt: item.resolvedAt || null,
    expiresAt,
    renewedCount: Number(item.renewedCount || 0),
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    ...extras,
  };
}

function buildListFilter(query, ownerId = null, now = new Date()) {
  const filter = {};
  const andClauses = [];

  if (ownerId) {
    filter.reportedBy = ownerId;
    if (query.status === 'open') {
      const legacyCutoff = new Date(now.getTime() - OPEN_ITEM_TTL_MS);
      filter.status = 'open';
      andClauses.push({
        $or: [
          { expiresAt: { $gt: now } },
          { expiresAt: null, createdAt: { $gt: legacyCutoff } },
          { expiresAt: { $exists: false }, createdAt: { $gt: legacyCutoff } },
        ],
      });
    } else if (query.status === 'resolved') {
      filter.status = 'resolved';
    } else if (query.status === 'expired') {
      const legacyCutoff = new Date(now.getTime() - OPEN_ITEM_TTL_MS);
      andClauses.push({
        $or: [
          { status: 'expired' },
          { status: 'open', expiresAt: { $lte: now } },
          { status: 'open', expiresAt: null, createdAt: { $lte: legacyCutoff } },
          { status: 'open', expiresAt: { $exists: false }, createdAt: { $lte: legacyCutoff } },
        ],
      });
    }
  } else {
    // Discovery only returns non-hidden, non-expired open posts.
    const openFilter = buildNonExpiredOpenFilter(now);
    filter.status = 'open';
    filter.isHidden = { $ne: true };
    andClauses.push({ $or: openFilter.$or });
  }

  if (query.type) {
    filter.type = query.type;
  }

  if (query.category) {
    filter.category = query.category;
  }

  if (query.location) {
    filter.location = { $regex: escapeRegex(query.location), $options: 'i' };
  }

  if (query.fromDate || query.toDate) {
    const fromDate = query.fromDate ? new Date(query.fromDate) : null;
    const toDate = query.toDate ? normalizeEndOfDay(query.toDate) : null;

    if (fromDate && toDate && fromDate.getTime() > toDate.getTime()) {
      const err = new Error('fromDate cannot be later than toDate');
      err.statusCode = 400;
      throw err;
    }

    filter.itemDate = {};
    if (fromDate) filter.itemDate.$gte = fromDate;
    if (toDate) filter.itemDate.$lte = toDate;
  }

  if (query.q) {
    // Safe escaped case-insensitive substring match across public searchable fields.
    // Suitable for campus-scale datasets; upgrade to Atlas Search at very large scale.
    const safePattern = { $regex: escapeRegex(query.q), $options: 'i' };
    andClauses.push({
      $or: [
        { title: safePattern },
        { description: safePattern },
        { brand: safePattern },
        { color: safePattern },
        { location: safePattern },
      ],
    });
  }

  if (andClauses.length > 0) {
    filter.$and = andClauses;
  }

  return filter;
}

async function releaseReservedAuthorizations(publicIds, userId) {
  if (!publicIds.length) return;
  await UploadAuthorization.updateMany(
    { publicId: { $in: publicIds }, user: userId, status: 'attached', item: null },
    { $set: { status: 'authorized' } }
  );
}

async function verifyAndReserveImages(imageInputs, userId) {
  const now = new Date();
  const reservedPublicIds = [];
  const verifiedImages = [];

  try {
    for (const input of imageInputs) {
      const authDoc = await UploadAuthorization.findOne({ publicId: input.publicId }).lean();

      if (!authDoc) {
        const err = new Error('Image upload was not authorized by the server.');
        err.statusCode = 400;
        throw err;
      }

      if (String(authDoc.user) !== userId) {
        const err = new Error('You do not have permission to attach this image.');
        err.statusCode = 403;
        throw err;
      }

      if (authDoc.status !== 'authorized') {
        const err = new Error('This uploaded image has already been used or removed.');
        err.statusCode = 409;
        throw err;
      }

      if (new Date(authDoc.expiresAt).getTime() <= now.getTime()) {
        const err = new Error('Upload authorization has expired. Please upload the image again.');
        err.statusCode = 400;
        throw err;
      }

      const verified = await verifyUploadedAsset({
        publicId: authDoc.publicId,
        expectedFolder: authDoc.folder,
      });

      const reserved = await UploadAuthorization.findOneAndUpdate(
        {
          _id: authDoc._id,
          user: userId,
          status: 'authorized',
          expiresAt: { $gt: now },
        },
        { $set: { status: 'attached' } },
        { returnDocument: 'after' }
      );

      if (!reserved) {
        const err = new Error('This uploaded image is already attached to another report.');
        err.statusCode = 409;
        throw err;
      }

      reservedPublicIds.push(authDoc.publicId);
      verifiedImages.push({
        ...verified,
        altText: input.altText || '',
      });
    }

    return { verifiedImages, reservedPublicIds };
  } catch (error) {
    await releaseReservedAuthorizations(reservedPublicIds, userId);
    throw error;
  }
}

export async function createUploadSignature(req, res, next) {
  let quotaReserved = false;
  let reservedCount = 0;

  try {
    const { count } = req.validatedBody;
    const now = new Date();
    const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);

    const reservedUser = await User.findOneAndUpdate(
      {
        _id: req.user.id,
        $or: [
          { 'uploadQuota.windowStart': null },
          { 'uploadQuota.windowStart': { $exists: false } },
          { 'uploadQuota.windowStart': { $lte: oneHourAgo } },
          { 'uploadQuota.count': { $lte: HOURLY_IMAGE_QUOTA - count } },
        ],
      },
      [
        {
          $set: {
            uploadQuota: {
              $cond: [
                {
                  $or: [
                    { $eq: [{ $ifNull: ['$uploadQuota.windowStart', null] }, null] },
                    { $lte: ['$uploadQuota.windowStart', oneHourAgo] },
                  ],
                },
                { windowStart: now, count },
                {
                  windowStart: '$uploadQuota.windowStart',
                  count: { $add: [{ $ifNull: ['$uploadQuota.count', 0] }, count] },
                },
              ],
            },
          },
        },
      ],
      { returnDocument: 'after', updatePipeline: true }
    ).select('+uploadQuota.windowStart +uploadQuota.count');

    if (!reservedUser) {
      const current = await User.findById(req.user.id)
        .select('+uploadQuota.windowStart +uploadQuota.count')
        .lean();
      const windowStart = current?.uploadQuota?.windowStart
        ? new Date(current.uploadQuota.windowStart).getTime()
        : now.getTime();
      const used = Number(current?.uploadQuota?.count || 0);
      const resetMs = windowStart + 60 * 60 * 1000;
      const retryAfterSeconds = Math.max(1, Math.ceil((resetMs - now.getTime()) / 1000));
      const remaining = Math.max(0, HOURLY_IMAGE_QUOTA - used);

      res.set('Retry-After', String(retryAfterSeconds));
      return res.status(429).json({
        success: false,
        message: `Hourly image upload limit exceeded. ${remaining} authorization${remaining === 1 ? '' : 's'} remaining.`,
        retryAfterSeconds,
      });
    }

    quotaReserved = true;
    reservedCount = count;

    runOpportunisticCleanup(req.user.id, 3).catch(() => {});

    const payload = await createSignedUploadParams(req.user.id, count);
    const usedInWindow = Number(reservedUser.uploadQuota?.count || count);

    return res.status(200).json({
      success: true,
      message: 'Upload signature generated successfully',
      data: {
        ...payload,
        quota: {
          hourlyLimit: HOURLY_IMAGE_QUOTA,
          usedInWindow,
          remaining: Math.max(0, HOURLY_IMAGE_QUOTA - usedInWindow),
        },
      },
    });
  } catch (error) {
    if (quotaReserved && reservedCount > 0) {
      await User.updateOne(
        { _id: req.user.id, 'uploadQuota.count': { $gte: reservedCount } },
        { $inc: { 'uploadQuota.count': -reservedCount } }
      ).catch(() => {});
    }
    return next(error);
  }
}

export async function createItem(req, res, next) {
  let reservedPublicIds = [];

  try {
    const data = req.validatedBody;
    const idempotencyKey = extractIdempotencyKey(req);
    const requestHash = idempotencyKey ? hashRequestPayload(data) : null;

    if (idempotencyKey) {
      const prior = await findIdempotentResponse({
        userId: req.user.id,
        operation: 'create_item',
        key: idempotencyKey,
        requestHash,
      });

      if (prior.status === 'conflict') {
        return res.status(409).json({
          success: false,
          message: 'Idempotency-Key was already used with a different request payload.',
        });
      }

      if (prior.status === 'replay') {
        return res.status(prior.statusCode).json(prior.responseBody);
      }
    }

    const verification = await verifyAndReserveImages(data.images, req.user.id);
    reservedPublicIds = verification.reservedPublicIds;

    const now = new Date();
    const item = await Item.create({
      reportedBy: req.user.id,
      type: data.type,
      title: data.title,
      description: data.description,
      category: data.category,
      color: data.color,
      brand: data.brand,
      location: data.location,
      itemDate: data.itemDate,
      images: verification.verifiedImages,
      status: 'open',
      expiresAt: computeOpenExpiry(now),
    });

    if (reservedPublicIds.length > 0) {
      await UploadAuthorization.updateMany(
        { publicId: { $in: reservedPublicIds }, user: req.user.id },
        { $set: { item: item._id } }
      );
    }

    const responseBody = {
      success: true,
      message: 'Item reported successfully',
      data: {
        item: serializeItem(item, {}, now),
      },
    };

    if (idempotencyKey) {
      await saveIdempotentResponse({
        userId: req.user.id,
        operation: 'create_item',
        key: idempotencyKey,
        requestHash,
        statusCode: 201,
        responseBody,
      });
    }

    return res.status(201).json(responseBody);
  } catch (error) {
    await releaseReservedAuthorizations(reservedPublicIds, req.user.id);

    // Handle concurrent duplicate submits sharing an Idempotency-Key cleanly:
    // if the winning request attached the image and persisted its response right as we collided,
    // replay the saved response instead of returning a spurious 409.
    if (error?.statusCode === 409) {
      const idempotencyKey = extractIdempotencyKey(req);
      if (idempotencyKey) {
        const requestHash = hashRequestPayload(req.validatedBody);
        for (let attempt = 0; attempt < 4; attempt += 1) {
          await new Promise((resolve) => setTimeout(resolve, 100 * (attempt + 1)));
          const replay = await findIdempotentResponse({
            userId: req.user.id,
            operation: 'create_item',
            key: idempotencyKey,
            requestHash,
          });
          if (replay.status === 'replay') {
            return res.status(replay.statusCode).json(replay.responseBody);
          }
          if (replay.status === 'conflict') {
            return res.status(409).json({
              success: false,
              message: 'Idempotency-Key was already used with a different request payload.',
            });
          }
        }
      }
    }

    return next(error);
  }
}

export async function getDashboardSummary(_req, res, next) {
  try {
    const now = new Date();
    const openFilter = buildNonExpiredOpenFilter(now);

    const [openLostCount, openFoundCount, recentLost, recentFound] = await Promise.all([
      Item.countDocuments({ ...openFilter, type: 'lost' }),
      Item.countDocuments({ ...openFilter, type: 'found' }),
      Item.find({ ...openFilter, type: 'lost' })
        .sort({ createdAt: -1 })
        .limit(4)
        .populate('reportedBy', 'name')
        .lean(),
      Item.find({ ...openFilter, type: 'found' })
        .sort({ createdAt: -1 })
        .limit(4)
        .populate('reportedBy', 'name')
        .lean(),
    ]);

    return res.status(200).json({
      success: true,
      message: 'Dashboard summary retrieved successfully',
      data: {
        counts: {
          campusOpenLost: openLostCount,
          campusOpenFound: openFoundCount,
        },
        recentLost: recentLost.map((i) => serializeItem(i, {}, now)),
        recentFound: recentFound.map((i) => serializeItem(i, {}, now)),
      },
    });
  } catch (error) {
    return next(error);
  }
}

export async function listItems(req, res, next) {
  try {
    const now = new Date();
    const query = req.validatedQuery;
    const filter = buildListFilter(query, null, now);
    const sortOrder = query.sort === 'oldest' ? 1 : -1;
    const skip = (query.page - 1) * query.limit;

    const [items, totalItems] = await Promise.all([
      Item.find(filter)
        .sort({ createdAt: sortOrder, _id: sortOrder })
        .skip(skip)
        .limit(query.limit)
        .populate('reportedBy', 'name')
        .lean(),
      Item.countDocuments(filter),
    ]);

    const totalPages = Math.max(1, Math.ceil(totalItems / query.limit));

    return res.status(200).json({
      success: true,
      message: 'Items retrieved successfully',
      data: {
        items: items.map((item) => serializeItem(item, {}, now)),
        pagination: {
          currentPage: query.page,
          pageSize: query.limit,
          totalItems,
          totalPages,
          hasNextPage: query.page < totalPages,
          hasPrevPage: query.page > 1,
        },
      },
    });
  } catch (error) {
    return next(error);
  }
}

export async function getMyItems(req, res, next) {
  try {
    const now = new Date();
    const query = req.validatedQuery;
    const filter = buildListFilter(query, req.user.id, now);
    const sortOrder = query.sort === 'oldest' ? 1 : -1;
    const skip = (query.page - 1) * query.limit;

    const [items, totalItems] = await Promise.all([
      Item.find(filter)
        .sort({ createdAt: sortOrder, _id: sortOrder })
        .skip(skip)
        .limit(query.limit)
        .populate('reportedBy', 'name')
        .lean(),
      Item.countDocuments(filter),
    ]);

    const itemIds = items.map((i) => i._id);
    const activeConvRows =
      itemIds.length > 0
        ? await Message.aggregate([
            { $match: { 'itemRef.item': { $in: itemIds } } },
            {
              $group: {
                _id: { item: '$itemRef.item', conversation: '$conversation' },
              },
            },
            {
              $lookup: {
                from: 'conversations',
                localField: '_id.conversation',
                foreignField: '_id',
                as: 'conv',
              },
            },
            { $unwind: '$conv' },
            { $match: { 'conv.expiresAt': { $gt: now } } },
            {
              $group: {
                _id: '$_id.item',
                count: { $sum: 1 },
              },
            },
          ])
        : [];

    const convMap = new Map(activeConvRows.map((row) => [String(row._id), row.count]));

    const totalPages = Math.max(1, Math.ceil(totalItems / query.limit));

    return res.status(200).json({
      success: true,
      message: 'Your reports retrieved successfully',
      data: {
        items: items.map((item) =>
          serializeItem(
            item,
            {
              conversationCount: convMap.get(String(item._id)) || 0,
            },
            now
          )
        ),
        pagination: {
          currentPage: query.page,
          pageSize: query.limit,
          totalItems,
          totalPages,
          hasNextPage: query.page < totalPages,
          hasPrevPage: query.page > 1,
        },
      },
    });
  } catch (error) {
    return next(error);
  }
}

export async function getItemById(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid item ID' });
    }

    const now = new Date();
    const item = await Item.findById(id).populate('reportedBy', 'name').lean();

    if (!item) {
      return res.status(404).json({ success: false, message: 'Item not found' });
    }

    const ownerId =
      item.reportedBy && typeof item.reportedBy === 'object'
        ? String(item.reportedBy._id)
        : String(item.reportedBy);
    const isOwner = ownerId === req.user.id;
    const isAdmin = req.user.role === 'admin';
    const effectiveStatus = getEffectiveItemStatus(item, now);

    if ((item.isHidden || effectiveStatus === 'expired') && !isOwner && !isAdmin) {
      // Allow participants who already have an active conversation referencing this item to view it.
      const pairKey = buildPairKey(req.user.id, ownerId);
      const existingConv = await Conversation.findOne({ pairKey, expiresAt: { $gt: now } })
        .select('_id')
        .lean();
      const hasItemMsg = existingConv
        ? await Message.exists({ conversation: existingConv._id, 'itemRef.item': item._id })
        : false;

      if (!hasItemMsg) {
        return res.status(404).json({ success: false, message: 'Item not found' });
      }
    }

    let myConversationId = null;
    let conversationCount = 0;
    let isBlocked = false;

    if (isOwner) {
      const refConvIds = await Message.distinct('conversation', { 'itemRef.item': item._id });
      conversationCount =
        refConvIds.length > 0
          ? await Conversation.countDocuments({ _id: { $in: refConvIds }, expiresAt: { $gt: now } })
          : 0;
    } else {
      const pairKey = buildPairKey(req.user.id, ownerId);
      const [conv, block] = await Promise.all([
        Conversation.findOne({ pairKey, expiresAt: { $gt: now } }).select('_id').lean(),
        UserBlock.exists({
          $or: [
            { blocker: req.user.id, blocked: ownerId },
            { blocker: ownerId, blocked: req.user.id },
          ],
        }),
      ]);
      myConversationId = conv ? String(conv._id) : null;
      isBlocked = Boolean(block);
    }

    const canMessage =
      !isOwner &&
      !isBlocked &&
      !item.isHidden &&
      (Boolean(myConversationId) || effectiveStatus === 'open');

    return res.status(200).json({
      success: true,
      message: 'Item retrieved successfully',
      data: {
        item: serializeItem(
          item,
          {
            myConversationId,
            conversationCount,
            canMessage,
            isBlocked,
          },
          now
        ),
      },
    });
  } catch (error) {
    return next(error);
  }
}

export async function updateItem(req, res, next) {
  let reservedPublicIds = [];

  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid item ID' });
    }

    const item = await Item.findById(id);
    if (!item) {
      return res.status(404).json({ success: false, message: 'Item not found' });
    }

    if (String(item.reportedBy) !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: 'You do not have permission to update this report',
      });
    }

    const now = new Date();
    const data = req.validatedBody;
    const transitioningToResolved = data.status === 'resolved' && item.status !== 'resolved';

    if (data.status !== undefined && data.status !== item.status) {
      if (item.status === 'resolved' && data.status === 'open') {
        return res.status(400).json({
          success: false,
          message: 'Resolved reports cannot be reopened directly.',
        });
      }
      if (item.status === 'expired' && data.status === 'open') {
        return res.status(400).json({
          success: false,
          message: 'Use the Renew action to extend an expired report.',
        });
      }
    }

    const existingImages = item.images || [];
    const removeSet = new Set(data.removeImagePublicIds || []);
    const remainingImages = existingImages.filter((img) => !removeSet.has(img.publicId));
    const removedPublicIds = existingImages
      .filter((img) => removeSet.has(img.publicId))
      .map((img) => img.publicId);

    const addInputs = data.addImages || [];
    const seenAdd = new Set();
    for (const img of addInputs) {
      if (seenAdd.has(img.publicId)) {
        return res.status(400).json({
          success: false,
          message: 'Duplicate image submissions are not allowed',
        });
      }
      seenAdd.add(img.publicId);
    }

    const resultingCount = remainingImages.length + addInputs.length;
    if (resultingCount > MAX_IMAGES_PER_ITEM) {
      return res.status(400).json({
        success: false,
        message: `A maximum of ${MAX_IMAGES_PER_ITEM} images can be attached to an item.`,
      });
    }

    if (item.type === 'found' && resultingCount < 1 && !transitioningToResolved) {
      return res.status(400).json({
        success: false,
        message: 'Found item reports must keep at least one image.',
      });
    }

    let addedVerifiedImages = [];
    if (addInputs.length > 0) {
      const verification = await verifyAndReserveImages(addInputs, req.user.id);
      addedVerifiedImages = verification.verifiedImages;
      reservedPublicIds = verification.reservedPublicIds;
    }

    const updateSet = {
      images: [...remainingImages, ...addedVerifiedImages],
    };

    const mutableFields = ['title', 'description', 'category', 'color', 'brand', 'location', 'itemDate'];
    for (const field of mutableFields) {
      if (data[field] !== undefined) {
        updateSet[field] = data[field];
      }
    }

    if (transitioningToResolved) {
      updateSet.status = 'resolved';
      updateSet.resolvedAt = now;
      updateSet.expiresAt = computeResolvedExpiry(now);
      updateSet.expiryWarningSentAt = null;
    }

    const updatedItem = await Item.findOneAndUpdate(
      { _id: item._id, reportedBy: req.user.id, __v: item.__v },
      { $set: updateSet, $inc: { __v: 1 } },
      { returnDocument: 'after', runValidators: true }
    ).populate('reportedBy', 'name');

    if (!updatedItem) {
      await releaseReservedAuthorizations(reservedPublicIds, req.user.id);
      reservedPublicIds = [];
      return res.status(409).json({
        success: false,
        message: 'This report was modified concurrently. Please refresh and try again.',
      });
    }

    if (reservedPublicIds.length > 0) {
      await UploadAuthorization.updateMany(
        { publicId: { $in: reservedPublicIds }, user: req.user.id },
        { $set: { item: updatedItem._id } }
      );
    }

    if (removedPublicIds.length > 0) {
      await UploadAuthorization.updateMany(
        { publicId: { $in: removedPublicIds }, user: req.user.id },
        { $set: { status: 'cleanup_pending', item: null } }
      );
      await safeCleanupAssets(removedPublicIds);
    }

    // Update inline itemRef snapshots on retained messages; unified conversations stay active.
    await Message.updateMany(
      { 'itemRef.item': updatedItem._id },
      {
        $set: {
          'itemRef.snapshot.title': updatedItem.title,
          'itemRef.snapshot.location': updatedItem.location,
          'itemRef.snapshot.status': updatedItem.status,
        },
      }
    );

    if (transitioningToResolved) {
      const refConvIds = await Message.distinct('conversation', { 'itemRef.item': updatedItem._id });
      if (refConvIds.length > 0) {
        const convs = await Conversation.find({
          _id: { $in: refConvIds },
          expiresAt: { $gt: now },
        })
          .select('_id participants')
          .lean();

        for (const c of convs) {
          const otherId = (c.participants || []).map(String).find((pid) => pid !== req.user.id);
          if (otherId) {
            await createNotification({
              recipient: otherId,
              type: 'item_resolved',
              title: 'Item marked as resolved',
              message: `The reporter marked "${updatedItem.title}" as resolved. You can continue chatting in your conversation.`,
              relatedItem: updatedItem._id,
              relatedConversation: c._id,
              dedupeKey: `item_resolved:${updatedItem._id}:${otherId}`,
            }).catch(() => {});
          }
        }
      }
    }

    return res.status(200).json({
      success: true,
      message: transitioningToResolved
        ? 'Report marked as resolved.'
        : 'Item updated successfully',
      data: {
        item: serializeItem(updatedItem, {}, now),
      },
    });
  } catch (error) {
    await releaseReservedAuthorizations(reservedPublicIds, req.user.id);
    return next(error);
  }
}

export async function renewItem(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid item ID' });
    }

    const item = await Item.findById(id);
    if (!item) {
      return res.status(404).json({ success: false, message: 'Item not found' });
    }

    if (String(item.reportedBy) !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: 'You do not have permission to renew this report.',
      });
    }

    if (item.status === 'resolved') {
      return res.status(400).json({
        success: false,
        message: 'Resolved reports cannot be renewed.',
      });
    }

    const now = new Date();
    const newExpiresAt = computeOpenExpiry(now);

    const updated = await Item.findOneAndUpdate(
      { _id: item._id, reportedBy: req.user.id, status: { $in: ['open', 'expired'] } },
      {
        $set: {
          status: 'open',
          expiresAt: newExpiresAt,
          expiryWarningSentAt: null,
          expiredNoticeSentAt: null,
        },
        $inc: { renewedCount: 1 },
      },
      { returnDocument: 'after' }
    ).populate('reportedBy', 'name');

    if (!updated) {
      return res.status(409).json({
        success: false,
        message: 'Unable to renew this report right now.',
      });
    }

    await Message.updateMany(
      { 'itemRef.item': updated._id },
      { $set: { 'itemRef.snapshot.status': 'open' } }
    );

    return res.status(200).json({
      success: true,
      message: 'Report renewed for another 30 days.',
      data: {
        item: serializeItem(updated, {}, now),
      },
    });
  } catch (error) {
    return next(error);
  }
}

export async function deleteItem(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid item ID' });
    }

    const item = await Item.findById(id).lean();
    if (!item) {
      return res.status(404).json({ success: false, message: 'Item not found' });
    }

    if (String(item.reportedBy) !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: 'You do not have permission to delete this report',
      });
    }

    const publicIds = (item.images || []).map((img) => img.publicId).filter(Boolean);

    if (publicIds.length > 0) {
      await UploadAuthorization.updateMany(
        { publicId: { $in: publicIds }, user: req.user.id, status: 'attached' },
        { $set: { status: 'cleanup_pending', item: null } }
      );
    }

    let deleteResult;
    try {
      deleteResult = await Item.deleteOne({ _id: item._id, reportedBy: req.user.id });
    } catch (deleteError) {
      if (publicIds.length > 0) {
        await UploadAuthorization.updateMany(
          { publicId: { $in: publicIds }, user: req.user.id, status: 'cleanup_pending' },
          { $set: { status: 'attached', item: item._id } }
        );
      }
      throw deleteError;
    }

    if (!deleteResult?.deletedCount) {
      if (publicIds.length > 0) {
        await UploadAuthorization.updateMany(
          { publicId: { $in: publicIds }, user: req.user.id, status: 'cleanup_pending' },
          { $set: { status: 'attached', item: item._id } }
        );
      }
      return res.status(404).json({ success: false, message: 'Item not found' });
    }

    // Preserve minimal text-only snapshot on inline itemRef messages (no deleted image URLs).
    // Unified conversations remain active for both users.
    await Message.updateMany(
      { 'itemRef.item': item._id },
      {
        $set: {
          'itemRef.item': null,
          'itemRef.snapshot.title': item.title,
          'itemRef.snapshot.type': item.type,
          'itemRef.snapshot.category': item.category,
          'itemRef.snapshot.location': item.location,
          'itemRef.snapshot.status': 'removed',
        },
      }
    );

    const cleanup =
      publicIds.length > 0
        ? await safeCleanupAssets(publicIds)
        : { deleted: [], pendingRetry: [] };

    return res.status(200).json({
      success: true,
      message: 'Item deleted successfully',
      data: {
        deletedItemId: String(item._id),
        imagesCleanedUp: cleanup.deleted.length,
        imagesPendingCleanup: cleanup.pendingRetry.length,
      },
    });
  } catch (error) {
    return next(error);
  }
}
