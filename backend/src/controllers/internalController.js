import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { AbuseReport } from '../models/AbuseReport.js';
import { Conversation } from '../models/Conversation.js';
import { Item } from '../models/Item.js';
import { Message } from '../models/Message.js';
import { UploadAuthorization } from '../models/UploadAuthorization.js';
import { safeCleanupAssets } from '../services/cloudinaryService.js';
import { createNotification } from '../services/notificationService.js';
import {
  CONVERSATION_EXPIRY_WARNING_MS,
  ITEM_EXPIRY_WARNING_MS,
  MAX_MESSAGES_PER_CONVERSATION,
  OPEN_ITEM_TTL_MS,
} from '../utils/retention.js';
import { pruneConversationMessages } from './conversationController.js';

// Wait past Cloudinary's 1-hour signature validity window (+15m buffer) before
// treating an expired unattached authorization as safe to permanently reconcile.
const RECONCILE_AFTER_MS = 75 * 60 * 1000;

function timingSafeSecretMatch(provided, expected) {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

// Reusable bounded, idempotent retention sweep usable by cron endpoint AND tests.
export async function executeRetentionAndCleanup(now = new Date(), batchLimit = 25) {
  const itemWarnThreshold = new Date(now.getTime() + ITEM_EXPIRY_WARNING_MS);
  const convWarnThreshold = new Date(now.getTime() + CONVERSATION_EXPIRY_WARNING_MS);
  const legacyOpenCutoff = new Date(now.getTime() - OPEN_ITEM_TTL_MS);

  // 1. Upcoming item expiry warnings (3 days before expiry)
  const itemsToWarn = await Item.find({
    status: { $in: ['open', 'resolved'] },
    expiryWarningSentAt: null,
    expiresAt: { $gt: now, $lte: itemWarnThreshold },
  })
    .select('_id title reportedBy status expiresAt')
    .limit(batchLimit)
    .lean();

  let itemWarningsSent = 0;
  for (const item of itemsToWarn) {
    const claimed = await Item.updateOne(
      { _id: item._id, expiryWarningSentAt: null },
      { $set: { expiryWarningSentAt: now } }
    );
    if (claimed.modifiedCount > 0) {
      await createNotification({
        recipient: item.reportedBy,
        type: 'item_expiring',
        title: item.status === 'resolved' ? 'Resolved report scheduled for removal' : 'Report expiring soon',
        message:
          item.status === 'resolved'
            ? `Your resolved report "${item.title}" will be removed soon.`
            : `Your report "${item.title}" is expiring soon. Renew it in My Reports to keep it active for 30 more days.`,
        relatedItem: item._id,
        dedupeKey: `item_warn:${item._id}:${new Date(item.expiresAt).toISOString().slice(0, 10)}`,
      }).catch(() => {});
      itemWarningsSent += 1;
    }
  }

  // 2. Upcoming conversation expiry warnings (2 days before 10-day deletion)
  const convsToWarn = await Conversation.find({
    expiryWarningSentAt: null,
    expiresAt: { $gt: now, $lte: convWarnThreshold },
  })
    .select('_id participants expiresAt')
    .limit(batchLimit)
    .lean();

  let conversationWarningsSent = 0;
  for (const conv of convsToWarn) {
    const claimed = await Conversation.updateOne(
      { _id: conv._id, expiryWarningSentAt: null },
      { $set: { expiryWarningSentAt: now } }
    );
    if (claimed.modifiedCount > 0) {
      const dayKey = new Date(conv.expiresAt).toISOString().slice(0, 10);
      for (const recipient of conv.participants || []) {
        await createNotification({
          recipient,
          type: 'conversation_expiring',
          title: 'Conversation expiring soon',
          message: 'A private conversation will be deleted soon due to 10 days of inactivity.',
          relatedConversation: conv._id,
          dedupeKey: `conv_warn:${conv._id}:${recipient}:${dayKey}`,
        }).catch(() => {});
      }
      conversationWarningsSent += 1;
    }
  }

  // 3. Expire open items past 30 days: update DB + conversation snapshots first, THEN clean up Cloudinary images.
  const openItemsExpired = await Item.find({
    status: 'open',
    $or: [
      { expiresAt: { $lte: now } },
      { expiresAt: null, createdAt: { $lte: legacyOpenCutoff } },
      { expiresAt: { $exists: false }, createdAt: { $lte: legacyOpenCutoff } },
    ],
  })
    .limit(batchLimit)
    .lean();

  let itemsExpiredCount = 0;
  const expiredImagePublicIds = [];

  for (const item of openItemsExpired) {
    const publicIds = (item.images || []).map((img) => img.publicId).filter(Boolean);
    const updated = await Item.findOneAndUpdate(
      { _id: item._id, status: 'open' },
      {
        $set: {
          status: 'expired',
          images: [],
          expiredNoticeSentAt: now,
        },
      },
      { returnDocument: 'after' }
    ).lean();

    if (!updated) continue;
    itemsExpiredCount += 1;

    await Message.updateMany(
      { 'itemRef.item': item._id },
      { $set: { 'itemRef.snapshot.status': 'expired' } }
    );

    if (publicIds.length > 0) {
      await UploadAuthorization.updateMany(
        { publicId: { $in: publicIds } },
        { $set: { status: 'cleanup_pending', item: null } }
      );
      expiredImagePublicIds.push(...publicIds);
    }

    await createNotification({
      recipient: item.reportedBy,
      type: 'item_expired',
      title: 'Report expired',
      message: `Your report "${item.title}" has expired and been removed from discovery. You can renew it in My Reports if still unresolved.`,
      relatedItem: item._id,
      dedupeKey: `item_expired:${item._id}:${new Date(item.expiresAt || now).toISOString().slice(0, 10)}`,
    }).catch(() => {});
  }

  // 4. Delete resolved items past 7-day retention (safely preserving conversation snapshots without images).
  const resolvedItemsPastRetention = await Item.find({
    status: 'resolved',
    expiresAt: { $lte: now },
  })
    .limit(batchLimit)
    .lean();

  let resolvedDeletedCount = 0;
  for (const item of resolvedItemsPastRetention) {
    const publicIds = (item.images || []).map((img) => img.publicId).filter(Boolean);
    if (publicIds.length > 0) {
      await UploadAuthorization.updateMany(
        { publicId: { $in: publicIds } },
        { $set: { status: 'cleanup_pending', item: null } }
      );
    }

    const del = await Item.deleteOne({ _id: item._id, status: 'resolved' });
    if (del.deletedCount > 0) {
      resolvedDeletedCount += 1;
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
      expiredImagePublicIds.push(...publicIds);
    }
  }

  // 5. Coordinated deletion of expired Conversations & Messages.
  // Atomically claim/delete each expired Conversation FIRST so a concurrent new message that
  // extends expiresAt can never have its messages wiped; any leftover messages are caught by 5b.
  const expiredConversations = await Conversation.find({ expiresAt: { $lte: now } })
    .select('_id')
    .limit(batchLimit * 2)
    .lean();

  let conversationsDeletedCount = 0;
  let messagesDeletedCount = 0;
  for (const conv of expiredConversations) {
    const deletedConv = await Conversation.findOneAndDelete({
      _id: conv._id,
      expiresAt: { $lte: now },
    })
      .select('_id')
      .lean();
    if (!deletedConv) continue;
    conversationsDeletedCount += 1;
    const msgDel = await Message.deleteMany({ conversation: deletedConv._id });
    messagesDeletedCount += msgDel.deletedCount || 0;
  }

  // 5b. Orphan-message safety sweep: removes any Message whose parent Conversation no longer exists.
  const orphanSafetyCutoff = new Date(now.getTime() - 60 * 1000);
  const orphanAgg = await Message.aggregate([
    { $match: { createdAt: { $lt: orphanSafetyCutoff } } },
    {
      $lookup: {
        from: 'conversations',
        localField: 'conversation',
        foreignField: '_id',
        as: 'parentConv',
      },
    },
    { $match: { parentConv: { $size: 0 } } },
    { $limit: batchLimit * 4 },
    { $project: { _id: 1 } },
  ]);
  let orphanMessagesDeletedCount = 0;
  if (orphanAgg.length > 0) {
    const orphanDel = await Message.deleteMany({ _id: { $in: orphanAgg.map((d) => d._id) } });
    orphanMessagesDeletedCount = orphanDel.deletedCount || 0;
  }

  // 5c. Safety sweep for conversations exceeding 500-message sliding retention cap.
  const overflowingConvs = await Message.aggregate([
    { $group: { _id: '$conversation', count: { $sum: 1 } } },
    { $match: { count: { $gt: MAX_MESSAGES_PER_CONVERSATION } } },
    { $limit: batchLimit },
  ]);
  let overflowMessagesPrunedCount = 0;
  for (const row of overflowingConvs) {
    overflowMessagesPrunedCount += await pruneConversationMessages(
      row._id,
      MAX_MESSAGES_PER_CONVERSATION
    );
  }

  // 6. Time-limited abuse evidence clearing (clears excerpts past 30-day retention).
  const evidenceRes = await AbuseReport.updateMany(
    { evidenceExpiresAt: { $lte: now }, reportedMessageExcerpt: { $ne: '' } },
    { $set: { reportedMessageExcerpt: '' } }
  );

  // 7. Existing Cloudinary orphan reconciliation (75m cutoff covering 1h signature validity).
  const reconcileCutoff = new Date(now.getTime() - RECONCILE_AFTER_MS);
  const candidates = await UploadAuthorization.find({
    $or: [
      { status: 'authorized', createdAt: { $lte: reconcileCutoff } },
      {
        status: 'cleanup_pending',
        cleanupAttempts: { $lt: 5 },
        $or: [{ cleanupAfter: null }, { cleanupAfter: { $lte: now } }],
      },
    ],
  })
    .limit(batchLimit)
    .lean();

  const claimLeaseUntil = new Date(now.getTime() + 5 * 60 * 1000);
  const claimedIds = [...new Set(expiredImagePublicIds)];
  for (const doc of candidates) {
    if (doc.status === 'authorized') {
      const claimed = await UploadAuthorization.findOneAndUpdate(
        { _id: doc._id, status: 'authorized', createdAt: { $lte: reconcileCutoff } },
        { $set: { status: 'cleanup_pending', cleanupAfter: claimLeaseUntil } },
        { returnDocument: 'after' }
      );
      if (claimed) claimedIds.push(claimed.publicId);
    } else {
      // Atomically lease cleanup_pending record so concurrent runs do not double-destroy the same asset.
      const leased = await UploadAuthorization.findOneAndUpdate(
        {
          _id: doc._id,
          status: 'cleanup_pending',
          cleanupAttempts: { $lt: 5 },
          $or: [{ cleanupAfter: null }, { cleanupAfter: { $lte: now } }],
        },
        { $set: { cleanupAfter: claimLeaseUntil } },
        { returnDocument: 'after' }
      );
      if (leased) claimedIds.push(leased.publicId);
    }
  }

  const candidateAssetIds = [...new Set(claimedIds)];
  // Safety guard: never delete a Cloudinary asset still referenced by any Item document.
  const stillReferencedIds =
    candidateAssetIds.length > 0
      ? new Set(
          await Item.distinct('images.publicId', {
            'images.publicId': { $in: candidateAssetIds },
          })
        )
      : new Set();
  const uniqueAssetIds = candidateAssetIds.filter((id) => !stillReferencedIds.has(id));
  const cloudinaryResult =
    uniqueAssetIds.length > 0
      ? await safeCleanupAssets(uniqueAssetIds)
      : { deleted: [], pendingRetry: [] };

  return {
    itemWarningsSent,
    conversationWarningsSent,
    itemsExpiredCount,
    resolvedDeletedCount,
    conversationsDeletedCount,
    messagesDeletedCount,
    orphanMessagesDeletedCount,
    overflowMessagesPrunedCount,
    abuseExcerptsCleared: evidenceRes.modifiedCount || 0,
    cloudinaryProcessed: uniqueAssetIds.length,
    cloudinaryDeleted: cloudinaryResult.deleted.length,
    cloudinaryPendingRetry: cloudinaryResult.pendingRetry.length,
  };
}

export async function runScheduledCleanup(req, res, next) {
  try {
    if (!env.cleanupCronSecret || env.cleanupCronSecret.length < 16) {
      return res.status(503).json({
        success: false,
        message: 'Scheduled cleanup endpoint is not configured.',
      });
    }

    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';

    if (!timingSafeSecretMatch(token, env.cleanupCronSecret)) {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized cleanup request.',
      });
    }

    const summary = await executeRetentionAndCleanup(new Date(), 25);

    return res.status(200).json({
      success: true,
      message: 'Retention and Cloudinary cleanup reconciliation complete.',
      data: summary,
    });
  } catch (error) {
    return next(error);
  }
}
