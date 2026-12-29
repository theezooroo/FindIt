import { AbuseReport } from '../models/AbuseReport.js';
import { Conversation } from '../models/Conversation.js';
import { Item } from '../models/Item.js';
import { Message } from '../models/Message.js';
import { User } from '../models/User.js';
import { UserBlock } from '../models/UserBlock.js';
import { createNotification } from '../services/notificationService.js';
import {
  ABUSE_EVIDENCE_TTL_MS,
  DELETED_MESSAGE_PLACEHOLDER,
  MAX_MESSAGES_PER_CONVERSATION,
  MESSAGE_DELETE_FOR_EVERYONE_WINDOW_MS,
  MESSAGE_EDIT_WINDOW_MS,
  buildPairKey,
  computeConversationExpiry,
  getEffectiveItemStatus,
  getSortedParticipants,
  isItemExpired,
} from '../utils/retention.js';
import { isValidObjectId } from '../utils/validation.js';

const MESSAGE_NOTIFICATION_COOLDOWN_MS = 5 * 60 * 1000;

function readMapNumber(mapOrObj, key) {
  if (!mapOrObj) return 0;
  if (typeof mapOrObj.get === 'function') return Number(mapOrObj.get(key) || 0);
  return Number(mapOrObj[key] || 0);
}

function readMapDate(mapOrObj, key) {
  if (!mapOrObj) return null;
  const val = typeof mapOrObj.get === 'function' ? mapOrObj.get(key) : mapOrObj[key];
  return val ? new Date(val) : null;
}

function isConversationExpired(conversation, now = new Date()) {
  if (!conversation?.expiresAt) return true;
  return new Date(conversation.expiresAt).getTime() <= now.getTime();
}

function isParticipant(conversation, userId) {
  return (conversation.participants || []).some((p) => String(p?._id || p) === userId);
}

function getOtherParticipantDoc(conversation, userId) {
  return (conversation.participants || []).find((p) => String(p?._id || p) !== userId) || null;
}

// Resolves a conversation by canonical _id OR any merged legacy v2 conversation ID.
function findConversationByAnyId(id) {
  return Conversation.findOne({
    $or: [{ _id: id }, { legacyConversationIds: id }],
  });
}

async function getBlockState(userId, otherUserId) {
  const blocks = await UserBlock.find({
    $or: [
      { blocker: userId, blocked: otherUserId },
      { blocker: otherUserId, blocked: userId },
    ],
  })
    .select('blocker blocked')
    .lean();

  let isBlockedByMe = false;
  let isBlockingMe = false;
  for (const b of blocks) {
    if (String(b.blocker) === userId) isBlockedByMe = true;
    if (String(b.blocker) === otherUserId) isBlockingMe = true;
  }
  return { isBlockedByMe, isBlockingMe };
}

function buildItemSnapshot(item, statusOverride = null) {
  return {
    title: item.title,
    type: item.type,
    category: item.category,
    location: item.location,
    status: statusOverride || getEffectiveItemStatus(item),
  };
}

function serializeHydratedItemRef(itemRef, liveItemMap, now = new Date()) {
  if (!itemRef?.snapshot) return null;
  const liveId = itemRef.item ? String(itemRef.item?._id || itemRef.item) : null;
  const liveItem = liveId ? liveItemMap.get(liveId) : null;

  let status = itemRef.snapshot.status || 'removed';
  let imageUrl = null;
  let isAvailable = false;

  if (liveItem && !liveItem.isHidden) {
    const effective = getEffectiveItemStatus(liveItem, now);
    status = effective;
    if (effective !== 'expired') {
      imageUrl = liveItem.images?.[0]?.url || null;
      isAvailable = true;
    }
  } else if (liveItem?.isHidden) {
    status = 'removed';
  } else if (liveId && !liveItem) {
    status = 'removed';
  }

  return {
    itemId: isAvailable && liveItem ? String(liveItem._id) : null,
    title: liveItem?.title || itemRef.snapshot.title || 'Item Report',
    type: liveItem?.type || itemRef.snapshot.type || 'lost',
    category: liveItem?.category || itemRef.snapshot.category || 'other',
    location: liveItem?.location || itemRef.snapshot.location || '',
    status,
    imageUrl,
    isAvailable,
  };
}

function getVisibleMessageFilter(conversationId, viewerId, viewerClearedAt) {
  const filter = {
    conversation: conversationId,
    deletedFor: { $ne: viewerId },
  };
  if (viewerClearedAt) {
    filter.createdAt = { $gt: viewerClearedAt };
  }
  return filter;
}

function formatPreviewText(msg) {
  if (!msg) return '';
  if (msg.deletedForEveryoneAt) return DELETED_MESSAGE_PLACEHOLDER;
  const text = String(msg.text || '');
  return text.length > 140 ? `${text.slice(0, 137)}...` : text;
}

async function getLatestVisibleMessage(conversationId, viewerId, viewerClearedAt) {
  return Message.findOne(getVisibleMessageFilter(conversationId, viewerId, viewerClearedAt))
    .sort({ createdAt: -1, _id: -1 })
    .select('text createdAt deletedForEveryoneAt')
    .lean();
}

async function recomputeUnreadCounts(conversationId, participants, clearedAtMap) {
  if (!Array.isArray(participants) || participants.length !== 2) return {};
  const [u1, u2] = participants.map((p) => String(p?._id || p));
  const cleared1 = readMapDate(clearedAtMap, u1);
  const cleared2 = readMapDate(clearedAtMap, u2);

  const filter1 = {
    conversation: conversationId,
    sender: u2,
    readAt: null,
    deletedForEveryoneAt: null,
    deletedFor: { $ne: u1 },
    ...(cleared1 ? { createdAt: { $gt: cleared1 } } : {}),
  };
  const filter2 = {
    conversation: conversationId,
    sender: u1,
    readAt: null,
    deletedForEveryoneAt: null,
    deletedFor: { $ne: u2 },
    ...(cleared2 ? { createdAt: { $gt: cleared2 } } : {}),
  };

  const [unread1, unread2] = await Promise.all([
    Message.countDocuments(filter1),
    Message.countDocuments(filter2),
  ]);

  await Conversation.updateOne(
    { _id: conversationId },
    {
      $set: {
        [`unreadCounts.${u1}`]: unread1,
        [`unreadCounts.${u2}`]: unread2,
      },
    }
  );

  return { [u1]: unread1, [u2]: unread2 };
}

function serializeConversation(
  conversation,
  userId,
  blockState = {},
  now = new Date(),
  visibleLastMsg = undefined
) {
  const otherDoc = getOtherParticipantDoc(conversation, userId);
  const otherIsActive = otherDoc?.isActive !== false;
  const isBlockedByMe = Boolean(blockState.isBlockedByMe);
  const isBlockingMe = Boolean(blockState.isBlockingMe);
  const viewerClearedAt = readMapDate(conversation.clearedAt, userId);

  // Use dynamically computed visible preview when supplied so edits, deletions, and clear-chat stay exact.
  let lastMessageText = conversation.lastMessageText || '';
  let lastMessageAt = conversation.lastMessageAt;
  if (visibleLastMsg !== undefined) {
    lastMessageText = formatPreviewText(visibleLastMsg);
    lastMessageAt = visibleLastMsg?.createdAt || conversation.lastMessageAt;
  } else if (viewerClearedAt && (!conversation.lastMessageAt || new Date(conversation.lastMessageAt) <= viewerClearedAt)) {
    lastMessageText = '';
  }

  // Unified conversations stay open for messaging regardless of any item's lifecycle.
  const canSend =
    !isConversationExpired(conversation, now) &&
    !isBlockedByMe &&
    !isBlockingMe &&
    otherIsActive;

  return {
    id: String(conversation._id),
    pairKey: conversation.pairKey,
    otherUser: {
      id: String(otherDoc?._id || otherDoc || ''),
      name: otherDoc?.name || 'FindIt User',
      isActive: otherIsActive,
    },
    lastMessageText,
    lastMessageAt,
    unreadCount: readMapNumber(conversation.unreadCounts, userId),
    isBlockedByMe,
    isBlockingMe,
    canSend,
    hasClearedHistory: Boolean(viewerClearedAt),
    expiresAt: conversation.expiresAt,
    createdAt: conversation.createdAt,
  };
}

function serializeReplyTarget(rawReplyId, replyMsgMap, viewerId = null, viewerClearedAt = null) {
  if (!rawReplyId) return null;
  const idStr = String(rawReplyId);
  const orig = replyMsgMap.get(idStr);
  if (!orig) {
    return {
      messageId: idStr,
      available: false,
      deletedForEveryone: false,
      senderId: null,
      senderName: null,
      type: null,
      previewText: null,
      itemTitle: null,
      isEdited: false,
    };
  }
  if (orig.deletedForEveryoneAt) {
    return {
      messageId: idStr,
      available: false,
      deletedForEveryone: true,
      senderId: null,
      senderName: null,
      type: null,
      previewText: DELETED_MESSAGE_PLACEHOLDER,
      itemTitle: null,
      isEdited: false,
    };
  }
  const hiddenForViewer =
    (viewerId && (orig.deletedFor || []).some((d) => String(d) === viewerId)) ||
    (viewerClearedAt && orig.createdAt && new Date(orig.createdAt) <= viewerClearedAt);
  if (hiddenForViewer) {
    return {
      messageId: idStr,
      available: false,
      deletedForEveryone: false,
      senderId: null,
      senderName: null,
      type: null,
      previewText: null,
      itemTitle: null,
      isEdited: false,
    };
  }
  const text = String(orig.text || '');
  return {
    messageId: idStr,
    available: true,
    deletedForEveryone: false,
    senderId: String(orig.sender?._id || orig.sender),
    senderName: orig.sender?.name || 'FindIt User',
    type: orig.type || (orig.itemRef ? 'item_reference' : 'text'),
    previewText: text.length > 120 ? `${text.slice(0, 117)}...` : text,
    itemTitle: orig.itemRef?.snapshot?.title || null,
    isEdited: Boolean(orig.editedAt),
  };
}

function serializeMessage(
  msg,
  liveItemMap = new Map(),
  now = new Date(),
  replyMsgMap = new Map(),
  viewerId = null,
  viewerClearedAt = null
) {
  if (msg.deletedForEveryoneAt) {
    return {
      id: String(msg._id),
      conversationId: String(msg.conversation),
      senderId: String(msg.sender?._id || msg.sender),
      type: 'text',
      text: DELETED_MESSAGE_PLACEHOLDER,
      itemRef: null,
      replyTo: null,
      isEdited: false,
      editedAt: null,
      isDeletedForEveryone: true,
      deletedForEveryoneAt: msg.deletedForEveryoneAt,
      readAt: msg.readAt || null,
      clientMessageId: msg.clientMessageId || null,
      createdAt: msg.createdAt,
    };
  }

  return {
    id: String(msg._id),
    conversationId: String(msg.conversation),
    senderId: String(msg.sender?._id || msg.sender),
    type: msg.type || (msg.itemRef ? 'item_reference' : 'text'),
    text: msg.text,
    itemRef: msg.itemRef ? serializeHydratedItemRef(msg.itemRef, liveItemMap, now) : null,
    replyTo: msg.replyTo
      ? serializeReplyTarget(msg.replyTo, replyMsgMap, viewerId, viewerClearedAt)
      : null,
    isEdited: Boolean(msg.editedAt),
    editedAt: msg.editedAt || null,
    isDeletedForEveryone: false,
    deletedForEveryoneAt: null,
    readAt: msg.readAt || null,
    clientMessageId: msg.clientMessageId || null,
    createdAt: msg.createdAt,
  };
}

// Enforces 500-message sliding cap per conversation and recomputes exact unread counts.
export async function pruneConversationMessages(
  conversationId,
  maxMessages = MAX_MESSAGES_PER_CONVERSATION
) {
  const total = await Message.countDocuments({ conversation: conversationId });
  if (total <= maxMessages) return 0;

  const overflowCount = total - maxMessages;
  const oldestToDelete = await Message.find({ conversation: conversationId })
    .sort({ createdAt: 1, _id: 1 })
    .limit(overflowCount)
    .select('_id')
    .lean();

  if (oldestToDelete.length === 0) return 0;

  const delRes = await Message.deleteMany({
    _id: { $in: oldestToDelete.map((d) => d._id) },
    conversation: conversationId,
  });

  if ((delRes.deletedCount || 0) > 0) {
    const conv = await Conversation.findById(conversationId).select('participants clearedAt').lean();
    if (conv) {
      await recomputeUnreadCounts(conversationId, conv.participants, conv.clearedAt);
    }
  }

  return delRes.deletedCount || 0;
}

export async function getUnreadMessageCount(req, res, next) {
  try {
    const now = new Date();
    const convs = await Conversation.find({
      expiresAt: { $gt: now },
      participants: req.user.id,
    })
      .select('unreadCounts')
      .lean();

    let unreadCount = 0;
    for (const c of convs) {
      unreadCount += readMapNumber(c.unreadCounts, req.user.id);
    }

    return res.status(200).json({
      success: true,
      message: 'Unread message count retrieved',
      data: { unreadCount },
    });
  } catch (error) {
    return next(error);
  }
}

export async function listConversations(req, res, next) {
  try {
    const now = new Date();
    const page = Math.max(1, Number.parseInt(req.query.page || '1', 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit || '20', 10) || 20));

    const filter = {
      expiresAt: { $gt: now },
      participants: req.user.id,
      // Hide legacy never-messaged empty conversations without deleting them from Atlas.
      lastMessageSender: { $ne: null },
    };

    // Optional filter showing unified conversations that reference a given itemId.
    if (typeof req.query.itemId === 'string' && isValidObjectId(req.query.itemId)) {
      const convIdsWithItem = await Message.distinct('conversation', {
        'itemRef.item': req.query.itemId,
      });
      filter._id = { $in: convIdsWithItem };
    }

    const [conversations, totalItems] = await Promise.all([
      Conversation.find(filter)
        .sort({ lastMessageAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('participants', 'name isActive')
        .lean(),
      Conversation.countDocuments(filter),
    ]);

    const otherIds = conversations
      .map((c) => getOtherParticipantDoc(c, req.user.id))
      .filter(Boolean)
      .map((p) => p._id || p);

    const blocks =
      otherIds.length > 0
        ? await UserBlock.find({
            $or: [
              { blocker: req.user.id, blocked: { $in: otherIds } },
              { blocker: { $in: otherIds }, blocked: req.user.id },
            ],
          })
            .select('blocker blocked')
            .lean()
        : [];

    const blockMap = new Map();
    for (const b of blocks) {
      const blockerId = String(b.blocker);
      const blockedId = String(b.blocked);
      if (blockerId === req.user.id) {
        const entry = blockMap.get(blockedId) || {};
        entry.isBlockedByMe = true;
        blockMap.set(blockedId, entry);
      } else {
        const entry = blockMap.get(blockerId) || {};
        entry.isBlockingMe = true;
        blockMap.set(blockerId, entry);
      }
    }

    const latestVisibleList = await Promise.all(
      conversations.map((c) =>
        getLatestVisibleMessage(c._id, req.user.id, readMapDate(c.clearedAt, req.user.id))
      )
    );

    return res.status(200).json({
      success: true,
      message: 'Conversations retrieved successfully',
      data: {
        conversations: conversations.map((c, idx) => {
          const other = getOtherParticipantDoc(c, req.user.id);
          const otherId = String(other?._id || other || '');
          return serializeConversation(
            c,
            req.user.id,
            blockMap.get(otherId) || {},
            now,
            latestVisibleList[idx]
          );
        }),
        pagination: {
          currentPage: page,
          pageSize: limit,
          totalItems,
          totalPages: Math.max(1, Math.ceil(totalItems / limit)),
          hasNextPage: page * limit < totalItems,
          hasPrevPage: page > 1,
        },
      },
    });
  } catch (error) {
    return next(error);
  }
}

export async function createOrGetConversation(req, res, next) {
  try {
    const { itemId, recipientId: requestedRecipientId } = req.validatedBody;
    const now = new Date();

    let targetUserId = requestedRecipientId || null;
    let attachedItemRef = null;
    let targetItem = null;

    if (itemId) {
      targetItem = await Item.findById(itemId).lean();
      if (!targetItem || targetItem.isHidden) {
        return res.status(404).json({ success: false, message: 'Item not found' });
      }
      targetUserId = String(targetItem.reportedBy);
    }

    if (!targetUserId || !isValidObjectId(targetUserId)) {
      return res.status(400).json({ success: false, message: 'Invalid recipient' });
    }

    if (targetUserId === req.user.id) {
      return res.status(400).json({
        success: false,
        message: 'You cannot start a conversation with yourself.',
      });
    }

    const otherUser = await User.findById(targetUserId).select('name isActive').lean();
    if (!otherUser) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    const pairKey = buildPairKey(req.user.id, targetUserId);
    const participants = getSortedParticipants(req.user.id, targetUserId);
    const blockState = await getBlockState(req.user.id, targetUserId);

    const existing = await Conversation.findOne({ pairKey })
      .populate('participants', 'name isActive')
      .lean();

    if (targetItem) {
      const effectiveStatus = getEffectiveItemStatus(targetItem, now);
      if (!existing && effectiveStatus !== 'open') {
        return res.status(409).json({
          success: false,
          message: 'New conversations cannot be started from an expired or resolved report.',
        });
      }
      if (effectiveStatus !== 'expired') {
        attachedItemRef = {
          itemId: String(targetItem._id),
          title: targetItem.title,
          type: targetItem.type,
          category: targetItem.category,
          location: targetItem.location,
          status: effectiveStatus,
          imageUrl: targetItem.images?.[0]?.url || null,
          isAvailable: true,
        };
      }
    }

    // Reopen existing non-expired unified conversation (never auto-sends any message!).
    if (existing && !isConversationExpired(existing, now)) {
      return res.status(200).json({
        success: true,
        message: 'Conversation opened',
        data: {
          conversation: serializeConversation(existing, req.user.id, blockState, now),
          attachedItemRef,
        },
      });
    }

    // Security check: initiating a NEW conversation requires an eligible open item post.
    // Direct recipientId requests cannot cold-message users without an existing conversation.
    if (!targetItem) {
      return res.status(400).json({
        success: false,
        message: 'New conversations must be started from an eligible open Lost or Found report.',
      });
    }

    if (blockState.isBlockedByMe || blockState.isBlockingMe) {
      return res.status(403).json({
        success: false,
        message: 'Unable to start a conversation with this user.',
      });
    }

    // Return a non-persistent draft instead of inserting an empty Conversation row.
    // Persistent conversations are created only when the first valid message is sent via POST /api/conversations/messages.
    return res.status(200).json({
      success: true,
      message: 'Ready to start conversation',
      data: {
        conversation: null,
        draft: {
          itemId: String(targetItem._id),
          recipientId: targetUserId,
          otherUser: {
            id: targetUserId,
            name: otherUser.name || 'FindIt User',
            isActive: otherUser.isActive !== false,
          },
          canSend: otherUser.isActive !== false,
        },
        attachedItemRef,
      },
    });
  } catch (error) {
    return next(error);
  }
}

// Atomically opens/creates the canonical pairKey conversation ONLY when the first valid message is sent.
export async function sendFirstMessage(req, res, next) {
  let createdConvId = null;

  try {
    const { itemId, text, attachItem = true, clientMessageId } = req.validatedBody;
    const now = new Date();

    const targetItem = await Item.findById(itemId)
      .select('reportedBy title type category location status images isHidden expiresAt resolvedAt createdAt')
      .lean();
    if (!targetItem || targetItem.isHidden) {
      return res.status(404).json({ success: false, message: 'Item not found' });
    }

    const recipientId = String(targetItem.reportedBy);
    if (recipientId === req.user.id) {
      return res.status(400).json({
        success: false,
        message: 'You cannot start a conversation with yourself.',
      });
    }

    const recipient = await User.findById(recipientId).select('name isActive').lean();
    if (!recipient || !recipient.isActive) {
      return res.status(403).json({
        success: false,
        message: 'This user account is currently unavailable for messaging.',
      });
    }

    const blockState = await getBlockState(req.user.id, recipientId);
    if (blockState.isBlockedByMe || blockState.isBlockingMe) {
      return res.status(403).json({
        success: false,
        message: 'Messaging is unavailable because one participant has blocked the other.',
      });
    }

    const pairKey = buildPairKey(req.user.id, recipientId);
    const participants = getSortedParticipants(req.user.id, recipientId);
    const effectiveStatus = getEffectiveItemStatus(targetItem, now);

    let conv = await Conversation.findOne({ pairKey }).lean();
    const hasActiveConv = Boolean(conv && !isConversationExpired(conv, now));

    if (!hasActiveConv && effectiveStatus !== 'open') {
      return res.status(409).json({
        success: false,
        message: 'New conversations cannot be started from an expired or resolved report.',
      });
    }

    if (attachItem && isItemExpired(targetItem, now) && targetItem.status !== 'resolved') {
      return res.status(409).json({
        success: false,
        message: 'Cannot attach an expired item report.',
      });
    }

    // Create or reopen canonical conversation safely under concurrency.
    if (!conv) {
      try {
        const created = await Conversation.create({
          pairKey,
          participants,
          lastMessageText: '',
          lastMessageAt: now,
          lastMessageSender: null,
          expiresAt: computeConversationExpiry(now),
        });
        createdConvId = created._id;
        conv = created.toObject();
      } catch (error) {
        if (error?.code === 11000) {
          conv = await Conversation.findOne({ pairKey }).lean();
        } else {
          throw error;
        }
      }
    } else if (isConversationExpired(conv, now)) {
      await Message.deleteMany({ conversation: conv._id });
      conv = await Conversation.findOneAndUpdate(
        { _id: conv._id },
        {
          $set: {
            lastMessageText: '',
            lastMessageAt: now,
            lastMessageSender: null,
            unreadCounts: new Map(),
            lastNotifiedAt: new Map(),
            clearedAt: new Map(),
            expiryWarningSentAt: null,
            expiresAt: computeConversationExpiry(now),
          },
        },
        { returnDocument: 'after' }
      ).lean();
    }

    if (!conv) {
      const err = new Error('Unable to initialize conversation. Please try again.');
      err.statusCode = 500;
      throw err;
    }

    const viewerClearedAt = readMapDate(conv.clearedAt, req.user.id);
    const liveItemMap = new Map();

    // Idempotent retry check for clientMessageId.
    if (clientMessageId) {
      const prior = await Message.findOne({
        conversation: conv._id,
        sender: req.user.id,
        clientMessageId,
      }).lean();
      if (prior) {
        if (prior.itemRef?.item && !prior.deletedForEveryoneAt) {
          liveItemMap.set(String(targetItem._id), targetItem);
        }
        const populatedPrior = await Conversation.findById(conv._id)
          .populate('participants', 'name isActive')
          .lean();
        const latestVisible = await getLatestVisibleMessage(conv._id, req.user.id, viewerClearedAt);
        return res.status(200).json({
          success: true,
          message: 'Message sent',
          data: {
            conversation: serializeConversation(
              populatedPrior,
              req.user.id,
              blockState,
              now,
              latestVisible
            ),
            message: serializeMessage(prior, liveItemMap, now, new Map(), req.user.id, viewerClearedAt),
            expiresAt: populatedPrior.expiresAt,
          },
        });
      }
    }

    const itemRef = attachItem
      ? { item: targetItem._id, snapshot: buildItemSnapshot(targetItem) }
      : null;
    if (attachItem) {
      liveItemMap.set(String(targetItem._id), targetItem);
    }

    let createdMessage;
    try {
      createdMessage = await Message.create({
        conversation: conv._id,
        sender: req.user.id,
        type: attachItem ? 'item_reference' : 'text',
        text,
        itemRef,
        ...(clientMessageId ? { clientMessageId } : {}),
      });
    } catch (error) {
      if (error?.code === 11000 && clientMessageId) {
        const concurrent = await Message.findOne({
          conversation: conv._id,
          sender: req.user.id,
          clientMessageId,
        }).lean();
        if (concurrent) {
          const populatedConcurrent = await Conversation.findById(conv._id)
            .populate('participants', 'name isActive')
            .lean();
          return res.status(200).json({
            success: true,
            message: 'Message sent',
            data: {
              conversation: serializeConversation(populatedConcurrent, req.user.id, blockState, now),
              message: serializeMessage(concurrent, liveItemMap, now, new Map(), req.user.id, viewerClearedAt),
              expiresAt: populatedConcurrent.expiresAt,
            },
          });
        }
      }
      // Clean up newly created empty conversation if message persistence failed.
      if (createdConvId) {
        await Conversation.deleteOne({ _id: createdConvId, lastMessageSender: null }).catch(() => {});
      }
      throw error;
    }

    const preview = text.length > 140 ? `${text.slice(0, 137)}...` : text;
    const prevNotifAt = readMapDate(conv.lastNotifiedAt, recipientId);
    const shouldNotify =
      !prevNotifAt || now.getTime() - prevNotifAt.getTime() >= MESSAGE_NOTIFICATION_COOLDOWN_MS;

    const newExpiresAt = computeConversationExpiry(now);
    const updateSet = {
      lastMessageText: preview,
      lastMessageAt: now,
      lastMessageSender: req.user.id,
      expiresAt: newExpiresAt,
      expiryWarningSentAt: null,
    };
    if (shouldNotify) {
      updateSet[`lastNotifiedAt.${recipientId}`] = now;
    }

    const updatedConv = await Conversation.findOneAndUpdate(
      { _id: conv._id },
      { $set: updateSet, $inc: { [`unreadCounts.${recipientId}`]: 1 } },
      { returnDocument: 'after' }
    )
      .populate('participants', 'name isActive')
      .lean();

    await pruneConversationMessages(conv._id, MAX_MESSAGES_PER_CONVERSATION).catch(() => {});

    if (shouldNotify) {
      await createNotification({
        recipient: recipientId,
        type: 'new_message',
        title: 'New private message',
        message: 'You have received a new private message in FindIt.',
        relatedConversation: conv._id,
      }).catch(() => {});
    }

    return res.status(201).json({
      success: true,
      message: 'Message sent',
      data: {
        conversation: serializeConversation(
          updatedConv,
          req.user.id,
          blockState,
          now,
          createdMessage
        ),
        message: serializeMessage(createdMessage, liveItemMap, now, new Map(), req.user.id, viewerClearedAt),
        expiresAt: newExpiresAt,
      },
    });
  } catch (error) {
    if (createdConvId) {
      await Conversation.deleteOne({ _id: createdConvId, lastMessageSender: null }).catch(() => {});
    }
    return next(error);
  }
}

export async function getConversationById(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid conversation ID' });
    }

    const now = new Date();
    const conv = await findConversationByAnyId(id)
      .populate('participants', 'name isActive')
      .lean();

    if (!conv || isConversationExpired(conv, now)) {
      return res.status(404).json({ success: false, message: 'Conversation not found' });
    }

    if (!isParticipant(conv, req.user.id)) {
      return res.status(403).json({
        success: false,
        message: 'You do not have permission to access this conversation.',
      });
    }

    const other = getOtherParticipantDoc(conv, req.user.id);
    const [blockState, latestVisible] = await Promise.all([
      getBlockState(req.user.id, String(other?._id || other)),
      getLatestVisibleMessage(conv._id, req.user.id, readMapDate(conv.clearedAt, req.user.id)),
    ]);

    return res.status(200).json({
      success: true,
      message: 'Conversation retrieved',
      data: { conversation: serializeConversation(conv, req.user.id, blockState, now, latestVisible) },
    });
  } catch (error) {
    return next(error);
  }
}

export async function listMessages(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid conversation ID' });
    }

    const now = new Date();
    const conv = await findConversationByAnyId(id)
      .select('_id participants expiresAt clearedAt')
      .lean();

    if (!conv || isConversationExpired(conv, now)) {
      return res.status(404).json({ success: false, message: 'Conversation not found' });
    }

    if (!isParticipant(conv, req.user.id)) {
      return res.status(403).json({
        success: false,
        message: 'You do not have permission to read messages in this conversation.',
      });
    }

    const viewerClearedAt = readMapDate(conv.clearedAt, req.user.id);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit || '30', 10) || 30));
    const filter = getVisibleMessageFilter(conv._id, req.user.id, viewerClearedAt);

    if (typeof req.query.before === 'string' && req.query.before.trim()) {
      const beforeDate = new Date(req.query.before);
      if (Number.isNaN(beforeDate.getTime())) {
        return res.status(400).json({ success: false, message: 'Invalid before cursor' });
      }
      filter.createdAt = viewerClearedAt
        ? { $gt: viewerClearedAt, $lt: beforeDate }
        : { $lt: beforeDate };
    }

    const raw = await Message.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1)
      .lean();

    const hasMore = raw.length > limit;
    const slice = hasMore ? raw.slice(0, limit) : raw;
    slice.reverse();

    // Hydrate live item metadata & image URLs dynamically (zero deleted Cloudinary URLs persisted).
    const itemIds = [
      ...new Set(
        slice
          .filter((m) => !m.deletedForEveryoneAt)
          .map((m) => (m.itemRef?.item ? String(m.itemRef.item) : null))
          .filter(Boolean)
      ),
    ];
    const liveItems =
      itemIds.length > 0
        ? await Item.find({ _id: { $in: itemIds } })
            .select('title type category location status images isHidden expiresAt resolvedAt createdAt')
            .lean()
        : [];
    const liveItemMap = new Map(liveItems.map((it) => [String(it._id), it]));

    // Dynamically hydrate reply targets strictly within this conversation (no permanent quoted-text snapshots).
    const replyIds = [
      ...new Set(
        slice
          .filter((m) => !m.deletedForEveryoneAt)
          .map((m) => (m.replyTo ? String(m.replyTo) : null))
          .filter(Boolean)
      ),
    ];
    const replyDocs =
      replyIds.length > 0
        ? await Message.find({ _id: { $in: replyIds }, conversation: conv._id })
            .select('sender type text itemRef editedAt deletedForEveryoneAt deletedFor createdAt')
            .populate('sender', 'name')
            .lean()
        : [];
    const replyMsgMap = new Map(replyDocs.map((d) => [String(d._id), d]));

    return res.status(200).json({
      success: true,
      message: 'Messages retrieved',
      data: {
        messages: slice.map((m) =>
          serializeMessage(m, liveItemMap, now, replyMsgMap, req.user.id, viewerClearedAt)
        ),
        hasMore,
        nextBefore: hasMore && slice.length > 0 ? slice[0].createdAt : null,
      },
    });
  } catch (error) {
    return next(error);
  }
}

export async function sendMessage(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid conversation ID' });
    }

    const { text, itemId, replyToMessageId, clientMessageId } = req.validatedBody;
    const now = new Date();

    const conv = await findConversationByAnyId(id).lean();
    if (!conv || isConversationExpired(conv, now)) {
      return res.status(404).json({ success: false, message: 'Conversation not found or expired' });
    }

    if (!isParticipant(conv, req.user.id)) {
      return res.status(403).json({
        success: false,
        message: 'You do not have permission to send messages in this conversation.',
      });
    }

    const recipientId = String(getOtherParticipantDoc(conv, req.user.id));
    const recipient = await User.findById(recipientId).select('isActive').lean();
    if (!recipient || !recipient.isActive) {
      return res.status(403).json({
        success: false,
        message: 'This user account is currently unavailable for messaging.',
      });
    }

    const blockState = await getBlockState(req.user.id, recipientId);
    if (blockState.isBlockedByMe || blockState.isBlockingMe) {
      return res.status(403).json({
        success: false,
        message: 'Messaging is unavailable because one participant has blocked the other.',
      });
    }

    const viewerClearedAt = readMapDate(conv.clearedAt, req.user.id);

    // Check idempotency before inserting to avoid duplicate messages on retries or concurrent clicks.
    const liveItemMap = new Map();
    const replyMsgMap = new Map();
    if (clientMessageId) {
      const prior = await Message.findOne({
        conversation: conv._id,
        sender: req.user.id,
        clientMessageId,
      }).lean();
      if (prior) {
        if (prior.itemRef?.item && !prior.deletedForEveryoneAt) {
          const it = await Item.findById(prior.itemRef.item)
            .select('title type category location status images isHidden expiresAt resolvedAt createdAt')
            .lean();
          if (it) liveItemMap.set(String(it._id), it);
        }
        if (prior.replyTo && !prior.deletedForEveryoneAt) {
          const orig = await Message.findOne({ _id: prior.replyTo, conversation: conv._id })
            .select('sender type text itemRef editedAt deletedForEveryoneAt deletedFor createdAt')
            .populate('sender', 'name')
            .lean();
          if (orig) replyMsgMap.set(String(orig._id), orig);
        }
        return res.status(200).json({
          success: true,
          message: 'Message sent',
          data: { message: serializeMessage(prior, liveItemMap, now, replyMsgMap, req.user.id, viewerClearedAt) },
        });
      }
    }

    // Validate optional reply target strictly belongs to THIS conversation and is visible/undeleted.
    let replyToId = null;
    if (replyToMessageId) {
      const replyTarget = await Message.findOne({
        _id: replyToMessageId,
        conversation: conv._id,
        deletedForEveryoneAt: null,
        deletedFor: { $ne: req.user.id },
        ...(viewerClearedAt ? { createdAt: { $gt: viewerClearedAt } } : {}),
      })
        .select('sender type text itemRef editedAt deletedForEveryoneAt deletedFor createdAt')
        .populate('sender', 'name')
        .lean();

      if (!replyTarget) {
        return res.status(400).json({
          success: false,
          message: 'Referenced message was not found in this conversation.',
        });
      }
      replyToId = replyTarget._id;
      replyMsgMap.set(String(replyTarget._id), replyTarget);
    }

    // Validate optional item reference strictly on the backend (never trust client metadata).
    let itemRef = null;
    let messageType = 'text';
    if (itemId) {
      const refItem = await Item.findById(itemId)
        .select('reportedBy title type category location status images isHidden expiresAt resolvedAt createdAt')
        .lean();

      if (!refItem || refItem.isHidden) {
        return res.status(404).json({
          success: false,
          message: 'Referenced item report was not found or is no longer available.',
        });
      }

      if (isItemExpired(refItem, now) && refItem.status !== 'resolved') {
        return res.status(409).json({
          success: false,
          message: 'Cannot attach an expired item report.',
        });
      }

      itemRef = {
        item: refItem._id,
        snapshot: buildItemSnapshot(refItem),
      };
      messageType = 'item_reference';
      liveItemMap.set(String(refItem._id), refItem);
    }

    let createdMessage;
    try {
      createdMessage = await Message.create({
        conversation: conv._id,
        sender: req.user.id,
        type: messageType,
        text,
        itemRef,
        replyTo: replyToId,
        ...(clientMessageId ? { clientMessageId } : {}),
      });
    } catch (error) {
      if (error?.code === 11000 && clientMessageId) {
        const concurrent = await Message.findOne({
          conversation: conv._id,
          sender: req.user.id,
          clientMessageId,
        }).lean();
        if (concurrent) {
          return res.status(200).json({
            success: true,
            message: 'Message sent',
            data: { message: serializeMessage(concurrent, liveItemMap, now, replyMsgMap) },
          });
        }
      }
      throw error;
    }

    const preview = text.length > 140 ? `${text.slice(0, 137)}...` : text;
    const prevNotifAt = readMapDate(conv.lastNotifiedAt, recipientId);
    const shouldNotify =
      !prevNotifAt || now.getTime() - prevNotifAt.getTime() >= MESSAGE_NOTIFICATION_COOLDOWN_MS;

    const newExpiresAt = computeConversationExpiry(now);
    const updateSet = {
      lastMessageText: preview,
      lastMessageAt: now,
      lastMessageSender: req.user.id,
      expiresAt: newExpiresAt,
      expiryWarningSentAt: null,
    };
    if (shouldNotify) {
      updateSet[`lastNotifiedAt.${recipientId}`] = now;
    }

    await Conversation.updateOne(
      { _id: conv._id },
      { $set: updateSet, $inc: { [`unreadCounts.${recipientId}`]: 1 } }
    );

    await pruneConversationMessages(conv._id, MAX_MESSAGES_PER_CONVERSATION).catch(() => {});

    // Throttled content-free notification (NEVER contains private message body, email, or phone).
    if (shouldNotify) {
      await createNotification({
        recipient: recipientId,
        type: 'new_message',
        title: 'New private message',
        message: 'You have received a new private message in FindIt.',
        relatedConversation: conv._id,
      }).catch(() => {});
    }

    return res.status(201).json({
      success: true,
      message: 'Message sent',
      data: {
        message: serializeMessage(createdMessage, liveItemMap, now, replyMsgMap, req.user.id, viewerClearedAt),
        expiresAt: newExpiresAt,
      },
    });
  } catch (error) {
    return next(error);
  }
}

export async function editMessage(req, res, next) {
  try {
    const { id, messageId } = req.params;
    if (!isValidObjectId(id) || !isValidObjectId(messageId)) {
      return res.status(400).json({ success: false, message: 'Invalid conversation or message ID' });
    }

    const { text } = req.validatedBody;
    const now = new Date();
    const conv = await findConversationByAnyId(id)
      .select('_id participants expiresAt clearedAt lastMessageAt')
      .lean();

    if (!conv || isConversationExpired(conv, now)) {
      return res.status(404).json({ success: false, message: 'Conversation not found or expired' });
    }
    if (!isParticipant(conv, req.user.id)) {
      return res.status(403).json({
        success: false,
        message: 'You do not have permission to edit messages in this conversation.',
      });
    }

    const editCutoff = new Date(now.getTime() - MESSAGE_EDIT_WINDOW_MS);

    // Atomic conditional update prevents race conditions bypassing time limit, ownership, or deletion state.
    // Does NOT retain previous text versions, reset createdAt, or extend conversation expiresAt.
    const updated = await Message.findOneAndUpdate(
      {
        _id: messageId,
        conversation: conv._id,
        sender: req.user.id,
        type: 'text',
        deletedForEveryoneAt: null,
        deletedFor: { $ne: req.user.id },
        createdAt: { $gte: editCutoff },
      },
      { $set: { text, editedAt: now } },
      { returnDocument: 'after' }
    ).lean();

    if (!updated) {
      const existing = await Message.findOne({ _id: messageId, conversation: conv._id })
        .select('sender type deletedForEveryoneAt deletedFor createdAt')
        .lean();

      if (!existing) {
        return res.status(404).json({ success: false, message: 'Message not found' });
      }
      if (String(existing.sender) !== req.user.id) {
        return res.status(403).json({ success: false, message: 'You can only edit your own messages.' });
      }
      if (existing.deletedForEveryoneAt) {
        return res.status(400).json({ success: false, message: 'Deleted messages cannot be edited.' });
      }
      if (existing.type !== 'text') {
        return res.status(400).json({ success: false, message: 'Item reference messages cannot be edited.' });
      }
      if (new Date(existing.createdAt).getTime() < editCutoff.getTime()) {
        return res.status(403).json({
          success: false,
          message: 'Messages can only be edited within 15 minutes of sending.',
        });
      }
      return res.status(404).json({ success: false, message: 'Message not found' });
    }

    // Update cached preview text ONLY if this message is still the latest (never modifies expiresAt or lastMessageAt).
    const latest = await Message.findOne({ conversation: conv._id })
      .sort({ createdAt: -1, _id: -1 })
      .select('_id')
      .lean();
    if (latest && String(latest._id) === String(updated._id)) {
      await Conversation.updateOne(
        { _id: conv._id },
        { $set: { lastMessageText: formatPreviewText(updated) } }
      );
    }

    const viewerClearedAt = readMapDate(conv.clearedAt, req.user.id);
    const replyMsgMap = new Map();
    if (updated.replyTo) {
      const orig = await Message.findOne({ _id: updated.replyTo, conversation: conv._id })
        .select('sender type text itemRef editedAt deletedForEveryoneAt deletedFor createdAt')
        .populate('sender', 'name')
        .lean();
      if (orig) replyMsgMap.set(String(orig._id), orig);
    }

    return res.status(200).json({
      success: true,
      message: 'Message updated',
      data: {
        message: serializeMessage(updated, new Map(), now, replyMsgMap, req.user.id, viewerClearedAt),
      },
    });
  } catch (error) {
    return next(error);
  }
}

export async function deleteMessage(req, res, next) {
  try {
    const { id, messageId } = req.params;
    if (!isValidObjectId(id) || !isValidObjectId(messageId)) {
      return res.status(400).json({ success: false, message: 'Invalid conversation or message ID' });
    }

    const rawScope = String(req.query.scope || 'me').trim().toLowerCase();
    if (rawScope !== 'me' && rawScope !== 'everyone') {
      return res.status(400).json({
        success: false,
        message: 'Delete scope must be either "me" or "everyone".',
      });
    }

    const now = new Date();
    const conv = await findConversationByAnyId(id)
      .select('_id participants expiresAt clearedAt')
      .lean();

    if (!conv || isConversationExpired(conv, now)) {
      return res.status(404).json({ success: false, message: 'Conversation not found or expired' });
    }
    if (!isParticipant(conv, req.user.id)) {
      return res.status(403).json({
        success: false,
        message: 'You do not have permission to delete messages in this conversation.',
      });
    }

    if (rawScope === 'me') {
      const updated = await Message.findOneAndUpdate(
        { _id: messageId, conversation: conv._id },
        { $addToSet: { deletedFor: req.user.id } },
        { returnDocument: 'after' }
      ).lean();

      if (!updated) {
        return res.status(404).json({ success: false, message: 'Message not found' });
      }

      const counts = await recomputeUnreadCounts(conv._id, conv.participants, conv.clearedAt);
      return res.status(200).json({
        success: true,
        message: 'Message deleted for you.',
        data: {
          messageId: String(updated._id),
          scope: 'me',
          unreadCount: counts[req.user.id] ?? 0,
        },
      });
    }

    // Delete for everyone: sender only, within 1 hour of sending.
    // Atomically scrubs text, itemRef, and replyTo so deleted content cannot linger or be restored concurrently.
    const deleteCutoff = new Date(now.getTime() - MESSAGE_DELETE_FOR_EVERYONE_WINDOW_MS);
    const updated = await Message.findOneAndUpdate(
      {
        _id: messageId,
        conversation: conv._id,
        sender: req.user.id,
        deletedForEveryoneAt: null,
        createdAt: { $gte: deleteCutoff },
      },
      {
        $set: {
          type: 'text',
          text: '',
          itemRef: null,
          replyTo: null,
          deletedForEveryoneAt: now,
        },
      },
      { returnDocument: 'after' }
    ).lean();

    if (!updated) {
      const existing = await Message.findOne({ _id: messageId, conversation: conv._id })
        .select('sender deletedForEveryoneAt createdAt')
        .lean();

      if (!existing) {
        return res.status(404).json({ success: false, message: 'Message not found' });
      }
      if (String(existing.sender) !== req.user.id) {
        return res.status(403).json({
          success: false,
          message: 'Only the sender can delete a message for everyone.',
        });
      }
      if (existing.deletedForEveryoneAt) {
        return res.status(409).json({
          success: false,
          message: 'This message has already been deleted.',
        });
      }
      if (new Date(existing.createdAt).getTime() < deleteCutoff.getTime()) {
        return res.status(403).json({
          success: false,
          message: 'Messages can only be deleted for everyone within 1 hour of sending.',
        });
      }
      return res.status(409).json({ success: false, message: 'Unable to delete message.' });
    }

    // Redact cached preview text ONLY if this message is latest (never changes expiresAt or lastMessageAt).
    const latest = await Message.findOne({ conversation: conv._id })
      .sort({ createdAt: -1, _id: -1 })
      .select('_id deletedForEveryoneAt')
      .lean();
    if (latest && (String(latest._id) === String(updated._id) || latest.deletedForEveryoneAt)) {
      await Conversation.updateOne(
        { _id: conv._id },
        { $set: { lastMessageText: DELETED_MESSAGE_PLACEHOLDER } }
      );
    }

    await recomputeUnreadCounts(conv._id, conv.participants, conv.clearedAt);

    return res.status(200).json({
      success: true,
      message: 'Message deleted for everyone.',
      data: {
        message: serializeMessage(updated, new Map(), now, new Map(), req.user.id, null),
        scope: 'everyone',
      },
    });
  } catch (error) {
    return next(error);
  }
}

export async function clearConversation(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid conversation ID' });
    }

    const now = new Date();
    const conv = await findConversationByAnyId(id)
      .select('_id participants expiresAt')
      .lean();

    if (!conv || isConversationExpired(conv, now)) {
      return res.status(404).json({ success: false, message: 'Conversation not found or expired' });
    }
    if (!isParticipant(conv, req.user.id)) {
      return res.status(403).json({
        success: false,
        message: 'You do not have permission to clear this conversation.',
      });
    }

    // O(1) per-participant cutoff: preserves the other participant's messages and does NOT extend retention.
    await Conversation.updateOne(
      { _id: conv._id, participants: req.user.id },
      {
        $set: {
          [`clearedAt.${req.user.id}`]: now,
          [`unreadCounts.${req.user.id}`]: 0,
        },
      }
    );

    return res.status(200).json({
      success: true,
      message: 'Chat cleared for your account.',
      data: { id: String(conv._id), clearedAt: now, unreadCount: 0 },
    });
  } catch (error) {
    return next(error);
  }
}

export async function markConversationRead(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid conversation ID' });
    }

    const now = new Date();
    const conv = await findConversationByAnyId(id)
      .select('_id participants expiresAt clearedAt')
      .lean();
    if (!conv || isConversationExpired(conv, now)) {
      return res.status(404).json({ success: false, message: 'Conversation not found' });
    }

    if (!isParticipant(conv, req.user.id)) {
      return res.status(403).json({ success: false, message: 'Forbidden' });
    }

    const viewerClearedAt = readMapDate(conv.clearedAt, req.user.id);
    const readFilter = {
      conversation: conv._id,
      sender: { $ne: req.user.id },
      readAt: null,
      deletedForEveryoneAt: null,
      deletedFor: { $ne: req.user.id },
      ...(viewerClearedAt ? { createdAt: { $gt: viewerClearedAt } } : {}),
    };

    await Promise.all([
      Message.updateMany(readFilter, { $set: { readAt: now } }),
      Conversation.updateOne(
        { _id: conv._id },
        { $set: { [`unreadCounts.${req.user.id}`]: 0 } }
      ),
    ]);

    return res.status(200).json({
      success: true,
      message: 'Conversation marked as read',
      data: { id: String(conv._id), unreadCount: 0 },
    });
  } catch (error) {
    return next(error);
  }
}

export async function blockParticipant(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid conversation ID' });
    }

    const conv = await findConversationByAnyId(id).select('_id participants').lean();
    if (!conv) return res.status(404).json({ success: false, message: 'Conversation not found' });
    if (!isParticipant(conv, req.user.id)) return res.status(403).json({ success: false, message: 'Forbidden' });

    const otherId = String(getOtherParticipantDoc(conv, req.user.id));
    await UserBlock.updateOne(
      { blocker: req.user.id, blocked: otherId },
      { $setOnInsert: { blocker: req.user.id, blocked: otherId } },
      { upsert: true }
    );

    return res.status(200).json({
      success: true,
      message: 'User blocked. They can no longer message you.',
      data: { isBlockedByMe: true },
    });
  } catch (error) {
    return next(error);
  }
}

export async function unblockParticipant(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid conversation ID' });
    }

    const conv = await findConversationByAnyId(id).select('_id participants').lean();
    if (!conv) return res.status(404).json({ success: false, message: 'Conversation not found' });
    if (!isParticipant(conv, req.user.id)) return res.status(403).json({ success: false, message: 'Forbidden' });

    const otherId = String(getOtherParticipantDoc(conv, req.user.id));
    await UserBlock.deleteOne({ blocker: req.user.id, blocked: otherId });

    return res.status(200).json({
      success: true,
      message: 'User unblocked.',
      data: { isBlockedByMe: false },
    });
  } catch (error) {
    return next(error);
  }
}

export async function reportConversationAbuse(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid conversation ID' });
    }

    const { reason, messageId } = req.validatedBody;
    const conv = await findConversationByAnyId(id).select('_id participants').lean();
    if (!conv) return res.status(404).json({ success: false, message: 'Conversation not found' });
    if (!isParticipant(conv, req.user.id)) return res.status(403).json({ success: false, message: 'Forbidden' });

    const reportedUserId = String(getOtherParticipantDoc(conv, req.user.id));
    let reportedMessageExcerpt = '';
    let relatedItemId = null;

    if (messageId) {
      const msg = await Message.findOne({ _id: messageId, conversation: conv._id })
        .select('text itemRef deletedForEveryoneAt deletedFor')
        .lean();
      if (!msg || (msg.deletedFor || []).some((d) => String(d) === req.user.id)) {
        return res.status(404).json({ success: false, message: 'Message not found' });
      }
      if (msg.deletedForEveryoneAt) {
        return res.status(400).json({ success: false, message: 'Cannot report a deleted message.' });
      }
      if (msg.text) {
        reportedMessageExcerpt = String(msg.text).slice(0, 1000);
      }
      if (msg.itemRef?.item) {
        relatedItemId = msg.itemRef.item;
      }
    }

    const report = await AbuseReport.create({
      reporter: req.user.id,
      reportedUser: reportedUserId,
      conversation: conv._id,
      item: relatedItemId,
      reason,
      reportedMessageExcerpt,
      evidenceExpiresAt: new Date(Date.now() + ABUSE_EVIDENCE_TTL_MS),
    });

    return res.status(201).json({
      success: true,
      message: 'Report submitted to administrators for review.',
      data: { id: String(report._id), status: report.status },
    });
  } catch (error) {
    return next(error);
  }
}
