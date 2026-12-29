/**
 * FindIt v3 Unified Private Messaging — Safe, Reversible Migration Script
 *
 * Merges item-specific v2 conversations belonging to the same pair of users into
 * one canonical conversation keyed by sorted `pairKey` ("<minUserId>:<maxUserId>").
 *
 * Usage (from backend/):
 *   node scripts/migrate_v3_unified_messaging.mjs            # Dry-run (default, read-only)
 *   node scripts/migrate_v3_unified_messaging.mjs --dry-run  # Dry-run (explicit, read-only)
 *   node scripts/migrate_v3_unified_messaging.mjs --apply    # Backup & migrate (requires approval)
 *   node scripts/migrate_v3_unified_messaging.mjs --rollback # Restore v2 state from archive collections
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import mongoose from 'mongoose';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env'), quiet: true });

const args = new Set(process.argv.slice(2));
const isApply = args.has('--apply');
const isRollback = args.has('--rollback');
const mode = isRollback ? 'rollback' : isApply ? 'apply' : 'dry-run';

if (isApply && isRollback) {
  console.error('Error: Cannot combine --apply and --rollback.');
  process.exit(1);
}

const MAX_MESSAGES = 500;
const CONVERSATION_TTL_MS = 10 * 24 * 60 * 60 * 1000;
const OBSOLETE_CONV_INDEXES = [
  'unique_conversation_per_item_user',
  'owner_1_lastMessageAt_-1',
  'interestedUser_1_lastMessageAt_-1',
];

function getPairParticipants(conv) {
  if (Array.isArray(conv.participants) && conv.participants.length === 2) {
    return conv.participants.map(String).sort();
  }
  return [String(conv.owner), String(conv.interestedUser)].sort();
}

function getPairKey(conv) {
  if (conv.pairKey) return conv.pairKey;
  return getPairParticipants(conv).join(':');
}

function buildPlan(convs, msgs) {
  const groups = new Map();
  for (const conv of convs) {
    const pairKey = getPairKey(conv);
    const list = groups.get(pairKey) || [];
    list.push(conv);
    groups.set(pairKey, list);
  }

  const msgsByConv = new Map();
  for (const m of msgs) {
    const cid = String(m.conversation);
    const list = msgsByConv.get(cid) || [];
    list.push(m);
    msgsByConv.set(cid, list);
  }

  const plan = [];
  for (const [pairKey, groupConvs] of groups.entries()) {
    // Keep the most recently active conversation as the canonical doc.
    groupConvs.sort((a, b) => new Date(b.lastMessageAt || b.createdAt).getTime() - new Date(a.lastMessageAt || a.createdAt).getTime());
    const canonical = groupConvs[0];
    const merged = groupConvs.slice(1);
    const legacyIds = [
      ...(canonical.legacyConversationIds || []).map(String),
      ...merged.map((c) => String(c._id)),
    ].filter((id, idx, arr) => id !== String(canonical._id) && arr.indexOf(id) === idx);

    const allGroupMsgs = [];
    for (const c of groupConvs) {
      const list = msgsByConv.get(String(c._id)) || [];
      for (const m of list) {
        allGroupMsgs.push({ msg: m, sourceConv: c });
      }
    }
    allGroupMsgs.sort((a, b) => new Date(a.msg.createdAt).getTime() - new Date(b.msg.createdAt).getTime());

    // Detect duplicate clientMessageId values within the merged pair.
    const seenClientIds = new Set();
    const clientIdCollisions = [];
    for (const entry of allGroupMsgs) {
      if (entry.msg.clientMessageId) {
        const key = `${String(entry.msg.sender)}:${entry.msg.clientMessageId}`;
        if (seenClientIds.has(key)) {
          clientIdCollisions.push(entry.msg._id);
        } else {
          seenClientIds.add(key);
        }
      }
    }

    plan.push({
      pairKey,
      participants: getPairParticipants(canonical),
      canonical,
      merged,
      legacyIds,
      allGroupMsgs,
      clientIdCollisions,
    });
  }
  return plan;
}

async function runDryRun(db) {
  const convs = await db.collection('conversations').find({}).toArray();
  const msgs = await db.collection('messages').find({}).toArray();
  const notifs = await db.collection('notifications').countDocuments({ relatedConversation: { $ne: null } });
  const abuses = await db.collection('abusereports').countDocuments({ conversation: { $ne: null } });
  const convIdxs = (await db.collection('conversations').indexes()).map((i) => i.name);
  const obsoleteIdxs = convIdxs.filter((n) => OBSOLETE_CONV_INDEXES.includes(n));

  const plan = buildPlan(convs, msgs);
  console.log('\n=== V3 UNIFIED MESSAGING DRY-RUN PLAN (NO CHANGES MADE) ===');
  console.log(`Total conversations: ${convs.length} -> Canonical unified conversations: ${plan.length}`);
  console.log(`Total messages preserved: ${msgs.length}`);
  console.log(`Notifications referencing conversations: ${notifs}`);
  console.log(`Abuse reports referencing conversations: ${abuses}`);
  console.log(`Obsolete indexes to drop: ${obsoleteIdxs.length ? obsoleteIdxs.join(', ') : 'none'}`);

  for (const g of plan) {
    console.log(
      ` - pair ${g.pairKey.split(':').map((x) => `...${x.slice(-6)}`).join(':')}: keep ...${String(g.canonical._id).slice(-6)}, merge ${g.merged.length} conv(s), messages=${g.allGroupMsgs.length}, clientMessageIdCollisions=${g.clientIdCollisions.length}, willPrune=${Math.max(0, g.allGroupMsgs.length - MAX_MESSAGES)}`
    );
  }
  console.log('\nRun with --apply ONLY after explicit approval and verified backup.');
}

async function runApply(db) {
  const now = new Date();
  const convs = await db.collection('conversations').find({}).toArray();
  const msgs = await db.collection('messages').find({}).toArray();
  const notifs = await db.collection('notifications').find({ relatedConversation: { $ne: null } }).toArray();
  const abuses = await db.collection('abusereports').find({ conversation: { $ne: null } }).toArray();

  console.log('\n=== APPLYING V3 UNIFIED MESSAGING MIGRATION ===');

  // 1. Archive full pre-migration state for full rollback safety.
  for (const c of convs) {
    await db.collection('archived_v2_conversations').replaceOne({ _id: c._id }, { ...c, _archivedAt: now }, { upsert: true });
  }
  for (const m of msgs) {
    await db.collection('archived_v2_message_refs').replaceOne(
      { _id: m._id },
      {
        _id: m._id,
        conversation: m.conversation,
        type: m.type || 'text',
        itemRef: m.itemRef || null,
        clientMessageId: m.clientMessageId,
        _archivedAt: now,
      },
      { upsert: true }
    );
  }
  for (const n of notifs) {
    await db.collection('archived_v2_notification_refs').replaceOne(
      { _id: n._id },
      { _id: n._id, relatedConversation: n.relatedConversation, _archivedAt: now },
      { upsert: true }
    );
  }
  for (const a of abuses) {
    await db.collection('archived_v2_abuse_refs').replaceOne(
      { _id: a._id },
      { _id: a._id, conversation: a.conversation, _archivedAt: now },
      { upsert: true }
    );
  }

  // 2. Drop obsolete item-specific indexes before updating Conversation docs.
  const existingConvIdxs = (await db.collection('conversations').indexes()).map((i) => i.name);
  for (const idxName of OBSOLETE_CONV_INDEXES) {
    if (existingConvIdxs.includes(idxName)) {
      await db.collection('conversations').dropIndex(idxName);
      console.log(`[OK] Dropped obsolete index '${idxName}'.`);
    }
  }

  const plan = buildPlan(convs, msgs);
  const convRedirectMap = new Map();

  for (const g of plan) {
    const canonicalId = g.canonical._id;
    const [u1, u2] = g.participants.map((id) => new mongoose.Types.ObjectId(id));
    const collisionSet = new Set(g.clientIdCollisions.map(String));

    for (const m of g.merged) {
      convRedirectMap.set(String(m._id), canonicalId);
    }

    // Track first message per source v2 conversation that carried an itemSnapshot so item context is preserved!
    const attachedSourceConv = new Set();

    for (const { msg, sourceConv } of g.allGroupMsgs) {
      const updateSet = { conversation: canonicalId };
      if (!msg.type) updateSet.type = 'text';

      const srcKey = String(sourceConv._id);
      if (!msg.itemRef && sourceConv.itemSnapshot && !attachedSourceConv.has(srcKey)) {
        attachedSourceConv.add(srcKey);
        updateSet.type = 'item_reference';
        updateSet.itemRef = {
          item: sourceConv.item || null,
          snapshot: {
            title: sourceConv.itemSnapshot.title || 'Item Report',
            type: sourceConv.itemSnapshot.type || 'lost',
            category: sourceConv.itemSnapshot.category || 'other',
            location: sourceConv.itemSnapshot.location || '',
            status: sourceConv.item ? sourceConv.itemSnapshot.status || 'open' : 'removed',
          },
        };
      }

      if (collisionSet.has(String(msg._id)) && msg.clientMessageId) {
        updateSet.clientMessageId = `${msg.clientMessageId}_m_${String(msg._id).slice(-6)}`.slice(0, 80);
      }

      await db.collection('messages').updateOne({ _id: msg._id }, { $set: updateSet });
    }

    // Enforce 500-message sliding cap cleanly.
    const totalAfter = await db.collection('messages').countDocuments({ conversation: canonicalId });
    if (totalAfter > MAX_MESSAGES) {
      const oldest = await db
        .collection('messages')
        .find({ conversation: canonicalId })
        .sort({ createdAt: 1, _id: 1 })
        .limit(totalAfter - MAX_MESSAGES)
        .project({ _id: 1 })
        .toArray();
      await db.collection('messages').deleteMany({ _id: { $in: oldest.map((d) => d._id) } });
    }

    // Recompute unread counts & last-message metadata from retained messages.
    const [unread1, unread2, lastMsg] = await Promise.all([
      db.collection('messages').countDocuments({ conversation: canonicalId, sender: u2, readAt: null }),
      db.collection('messages').countDocuments({ conversation: canonicalId, sender: u1, readAt: null }),
      db.collection('messages').find({ conversation: canonicalId }).sort({ createdAt: -1, _id: -1 }).limit(1).toArray(),
    ]);

    const latest = lastMsg[0] || null;
    const latestAt = latest ? new Date(latest.createdAt) : new Date(g.canonical.lastMessageAt || g.canonical.createdAt || now);
    const maxExpiresAt = new Date(
      Math.max(
        latestAt.getTime() + CONVERSATION_TTL_MS,
        ...g.canonical ? [new Date(g.canonical.expiresAt || 0).getTime()] : [0],
        ...g.merged.map((c) => new Date(c.expiresAt || 0).getTime())
      )
    );

    const preview = latest?.text ? (latest.text.length > 140 ? `${latest.text.slice(0, 137)}...` : latest.text) : '';

    await db.collection('conversations').updateOne(
      { _id: canonicalId },
      {
        $set: {
          pairKey: g.pairKey,
          participants: [u1, u2],
          legacyConversationIds: g.legacyIds.map((id) => new mongoose.Types.ObjectId(id)),
          lastMessageText: preview,
          lastMessageAt: latestAt,
          lastMessageSender: latest?.sender || null,
          unreadCounts: { [String(u1)]: unread1, [String(u2)]: unread2 },
          lastNotifiedAt: {},
          expiresAt: maxExpiresAt,
        },
        $unset: {
          item: '',
          itemSnapshot: '',
          owner: '',
          interestedUser: '',
          ownerLastNotifiedAt: '',
          interestedLastNotifiedAt: '',
        },
      }
    );

    if (g.merged.length > 0) {
      await db.collection('conversations').deleteMany({ _id: { $in: g.merged.map((c) => c._id) } });
    }
    console.log(`[OK] Unified pair ...${g.pairKey.slice(-6)} into ...${String(canonicalId).slice(-6)} (merged ${g.merged.length} doc(s), retained ${Math.min(totalAfter, MAX_MESSAGES)} msg(s)).`);
  }

  // 3. Update notification and abuse report conversation pointers.
  for (const [oldId, newId] of convRedirectMap.entries()) {
    const oldObj = new mongoose.Types.ObjectId(oldId);
    await db.collection('notifications').updateMany({ relatedConversation: oldObj }, { $set: { relatedConversation: newId } });
    await db.collection('abusereports').updateMany({ conversation: oldObj }, { $set: { conversation: newId } });
  }

  // 4. Create new unified indexes cleanly.
  await db.collection('conversations').createIndex({ pairKey: 1 }, { unique: true, name: 'unique_conversation_pair_key' });
  await db.collection('conversations').createIndex({ participants: 1, lastMessageAt: -1 }, { name: 'participants_last_message_at' });
  await db.collection('conversations').createIndex({ legacyConversationIds: 1 }, { name: 'legacy_conversation_ids' });
  await db.collection('messages').createIndex({ 'itemRef.item': 1 }, { name: 'message_item_ref' });
  console.log('[OK] Created unified pairKey, participants, legacyConversationIds & itemRef indexes.');
}

async function runRollback(db) {
  console.log('\n=== ROLLING BACK TO V2 CONVERSATIONS ===');
  const convCol = db.collection('archived_v2_conversations');
  const convs = await convCol.find({}).toArray();
  if (convs.length === 0) {
    console.log('[SKIP] No archived v2 conversations found.');
    return;
  }

  for (const c of convs) {
    const { _archivedAt, ...orig } = c;
    await db.collection('conversations').replaceOne({ _id: orig._id }, orig, { upsert: true });
  }
  const msgRefs = await db.collection('archived_v2_message_refs').find({}).toArray();
  for (const m of msgRefs) {
    const update = { $set: { conversation: m.conversation, type: m.type, itemRef: m.itemRef } };
    if (m.clientMessageId !== undefined) update.$set.clientMessageId = m.clientMessageId;
    else update.$unset = { clientMessageId: '' };
    await db.collection('messages').updateOne({ _id: m._id }, update);
  }
  const nRefs = await db.collection('archived_v2_notification_refs').find({}).toArray();
  for (const n of nRefs) {
    await db.collection('notifications').updateOne({ _id: n._id }, { $set: { relatedConversation: n.relatedConversation } });
  }
  const aRefs = await db.collection('archived_v2_abuse_refs').find({}).toArray();
  for (const a of aRefs) {
    await db.collection('abusereports').updateOne({ _id: a._id }, { $set: { conversation: a.conversation } });
  }
  console.log(`[OK] Restored ${convs.length} v2 conversation(s), ${msgRefs.length} message ref(s), ${nRefs.length} notification ref(s), ${aRefs.length} abuse ref(s).`);
}

if (!process.env.MONGODB_URI) {
  console.error('MONGODB_URI is missing in backend/.env');
  process.exit(1);
}

try {
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  const db = mongoose.connection.db;
  console.log(`Connected to database '${db.databaseName}' in mode: ${mode.toUpperCase()}`);
  if (mode === 'dry-run') await runDryRun(db);
  else if (mode === 'apply') await runApply(db);
  else await runRollback(db);
} finally {
  await mongoose.disconnect();
}
