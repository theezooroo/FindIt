/**
 * FindIt v2 Messaging Refactor — Safe, Reversible Migration Script
 *
 * Usage (from backend/):
 *   node scripts/migrate_v2_messaging.mjs                      # Dry-run (default, read-only)
 *   node scripts/migrate_v2_messaging.mjs --dry-run            # Dry-run (explicit, read-only)
 *   node scripts/migrate_v2_messaging.mjs --apply              # Archive & migrate (reversible)
 *   node scripts/migrate_v2_messaging.mjs --apply --drop-stale-indexes
 *   node scripts/migrate_v2_messaging.mjs --rollback           # Restore archived fields/notifs/claims
 *
 * Safety guarantees:
 * - Default mode is strictly READ-ONLY dry-run.
 * - Never deletes real Lost/Found items or User accounts.
 * - Archives legacy claims, legacy notifications, and stripped item fields BEFORE modifying.
 * - Requires explicit owner approval before running with --apply or --drop-stale-indexes.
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
const dropStaleIndexes = args.has('--drop-stale-indexes');
const mode = isRollback ? 'rollback' : isApply ? 'apply' : 'dry-run';

if (isApply && isRollback) {
  console.error('Error: Cannot combine --apply and --rollback.');
  process.exit(1);
}

const LEGACY_NOTIF_TYPES = [
  'claim_submitted',
  'claim_approved',
  'claim_rejected',
  'claim_status_changed',
  'handover_confirmed',
  'item_returned',
];

const STALE_ITEM_INDEXES = [
  'type_1_status_1_createdAt_-1',
  'title_text_description_text_location_text',
];

const STALE_CONVERSATION_INDEXES = [
  'conversation_ttl_safety',
];

const OPEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;

async function collectionExists(db, name) {
  const found = await db.listCollections({ name }).toArray();
  return found.length > 0;
}

async function runDryRun(db) {
  const hasClaims = await collectionExists(db, 'claims');
  const claimsCount = hasClaims ? await db.collection('claims').countDocuments() : 0;

  const legacyNotifs = await db.collection('notifications').countDocuments({
    $or: [{ type: { $in: LEGACY_NOTIF_TYPES } }, { relatedClaim: { $exists: true } }],
  });

  const legacyItems = await db.collection('items').find(
    {
      $or: [
        { privateVerificationDetails: { $exists: true } },
        { contactInfo: { $exists: true } },
        { expiresAt: { $exists: false } },
        { expiresAt: null },
        { status: { $in: ['claimed', 'closed'] } },
      ],
    },
    { projection: { _id: 1, status: 1, expiresAt: 1, privateVerificationDetails: 1, contactInfo: 1 } }
  ).toArray();

  const itemIndexes = await db.collection('items').indexes();
  const foundStaleIndexes = itemIndexes
    .map((i) => i.name)
    .filter((n) => STALE_ITEM_INDEXES.includes(n));

  const convIndexes = (await collectionExists(db, 'conversations'))
    ? await db.collection('conversations').indexes()
    : [];
  const foundStaleConvIndexes = convIndexes
    .map((i) => i.name)
    .filter((n) => STALE_CONVERSATION_INDEXES.includes(n));

  console.log('\n=== DRY-RUN PLAN (NO CHANGES MADE) ===');
  console.log(`1. Archive legacy 'claims' collection -> 'archived_claims': ${claimsCount} document(s)`);
  console.log(`2. Archive legacy claim notifications -> 'archived_claim_notifications': ${legacyNotifs} document(s)`);
  console.log(`3. Items requiring field cleanup / expiresAt backfill: ${legacyItems.length} document(s)`);
  for (const it of legacyItems) {
    console.log(
      `   - item ...${String(it._id).slice(-6)}: status=${it.status}, hasPrivate=${it.privateVerificationDetails !== undefined}, hasContact=${it.contactInfo !== undefined}, hasExpiresAt=${Boolean(it.expiresAt)}`
    );
  }
  console.log(`4. Stale indexes present on 'items': ${foundStaleIndexes.length ? foundStaleIndexes.join(', ') : 'none'}`);
  console.log(`5. Legacy TTL index present on 'conversations': ${foundStaleConvIndexes.length ? foundStaleConvIndexes.join(', ') : 'none'} (replace with non-TTL conversation_expires_at to eliminate orphan risk)`);
  console.log('   (Only dropped if --apply --drop-stale-indexes is explicitly passed.)');
  console.log('\nRe-run with --apply only after creating an Atlas backup snapshot and confirming approval.');
}

async function runApply(db) {
  const now = new Date();
  console.log('\n=== APPLYING REVERSIBLE MIGRATION ===');

  // 1. Copy claims -> archived_claims and verify counts (do NOT auto-drop claims!).
  if (await collectionExists(db, 'claims')) {
    const claimsDocs = await db.collection('claims').find({}).toArray();
    if (claimsDocs.length > 0) {
      for (const doc of claimsDocs) {
        await db.collection('archived_claims').replaceOne(
          { _id: doc._id },
          { ...doc, _archivedAt: now },
          { upsert: true }
        );
      }
      const archivedCount = await db.collection('archived_claims').countDocuments();
      console.log(`[OK] Archived ${archivedCount}/${claimsDocs.length} docs into 'archived_claims'. Original 'claims' preserved intact.`);
    } else {
      console.log('[OK] claims collection is empty; nothing to archive.');
    }
  } else {
    console.log('[SKIP] No claims collection found.');
  }

  // 2. Archive legacy claim notifications and remove them from active notifications list.
  const legacyNotifs = await db
    .collection('notifications')
    .find({ $or: [{ type: { $in: LEGACY_NOTIF_TYPES } }, { relatedClaim: { $exists: true } }] })
    .toArray();
  if (legacyNotifs.length > 0) {
    for (const n of legacyNotifs) {
      await db.collection('archived_claim_notifications').replaceOne(
        { _id: n._id },
        { ...n, _archivedAt: now },
        { upsert: true }
      );
    }
    const ids = legacyNotifs.map((n) => n._id);
    const del = await db.collection('notifications').deleteMany({ _id: { $in: ids } });
    console.log(`[OK] Archived & moved ${del.deletedCount} legacy notification(s) to 'archived_claim_notifications'.`);
  } else {
    console.log('[OK] No legacy claim notifications found.');
  }

  // 3. Archive legacy item fields, unset them, and backfill missing expiresAt.
  const itemsToUpdate = await db
    .collection('items')
    .find({
      $or: [
        { privateVerificationDetails: { $exists: true } },
        { contactInfo: { $exists: true } },
        { expiresAt: { $exists: false } },
        { expiresAt: null },
        { status: { $in: ['claimed', 'closed'] } },
      ],
    })
    .toArray();

  let updatedItems = 0;
  for (const item of itemsToUpdate) {
    const backup = {
      _id: item._id,
      _archivedAt: now,
      hadExpiresAt: Boolean(item.expiresAt),
      previousStatus: item.status,
      ...(item.privateVerificationDetails !== undefined
        ? { privateVerificationDetails: item.privateVerificationDetails }
        : {}),
      ...(item.contactInfo !== undefined ? { contactInfo: item.contactInfo } : {}),
    };
    await db.collection('archived_item_legacy_fields').replaceOne({ _id: item._id }, backup, { upsert: true });

    const setFields = {};
    const unsetFields = {};
    if (item.privateVerificationDetails !== undefined) unsetFields.privateVerificationDetails = '';
    if (item.contactInfo !== undefined) unsetFields.contactInfo = '';
    if (!item.expiresAt) {
      const baseMs = item.createdAt ? new Date(item.createdAt).getTime() : now.getTime();
      setFields.expiresAt = new Date(baseMs + OPEN_TTL_MS);
    }
    if (item.status === 'claimed') setFields.status = 'open';
    if (item.status === 'closed') setFields.status = 'expired';

    const updateDoc = {};
    if (Object.keys(setFields).length) updateDoc.$set = setFields;
    if (Object.keys(unsetFields).length) updateDoc.$unset = unsetFields;
    if (Object.keys(updateDoc).length) {
      await db.collection('items').updateOne({ _id: item._id }, updateDoc);
      updatedItems += 1;
    }
  }
  console.log(`[OK] Migrated ${updatedItems} item(s); original fields backed up in 'archived_item_legacy_fields'.`);

  // 4. Optional stale index cleanup on items & legacy TTL on conversations (explicit flag only).
  if (dropStaleIndexes) {
    const existing = (await db.collection('items').indexes()).map((i) => i.name);
    for (const idxName of STALE_ITEM_INDEXES) {
      if (existing.includes(idxName)) {
        await db.collection('items').dropIndex(idxName);
        console.log(`[OK] Dropped stale index '${idxName}' from 'items'.`);
      }
    }
    if (await collectionExists(db, 'conversations')) {
      const existingConv = (await db.collection('conversations').indexes()).map((i) => i.name);
      for (const idxName of STALE_CONVERSATION_INDEXES) {
        if (existingConv.includes(idxName)) {
          await db.collection('conversations').dropIndex(idxName);
          console.log(`[OK] Dropped legacy TTL index '${idxName}' from 'conversations'.`);
        }
      }
      await db.collection('conversations').createIndex({ expiresAt: 1 }, { name: 'conversation_expires_at' });
      console.log("[OK] Ensured non-TTL index 'conversation_expires_at' on 'conversations'.");
    }
  } else {
    console.log('[SKIP] Stale indexes left intact (pass --drop-stale-indexes to drop).');
  }
}

async function runRollback(db) {
  console.log('\n=== ROLLING BACK FROM ARCHIVE COLLECTIONS ===');

  if (await collectionExists(db, 'archived_claim_notifications')) {
    const docs = await db.collection('archived_claim_notifications').find({}).toArray();
    for (const doc of docs) {
      const { _archivedAt, ...orig } = doc;
      await db.collection('notifications').replaceOne({ _id: orig._id }, orig, { upsert: true });
    }
    console.log(`[OK] Restored ${docs.length} legacy notification(s) to 'notifications'.`);
  }

  if (await collectionExists(db, 'archived_item_legacy_fields')) {
    const docs = await db.collection('archived_item_legacy_fields').find({}).toArray();
    for (const doc of docs) {
      const setFields = {};
      const unsetFields = {};
      if (doc.privateVerificationDetails !== undefined) {
        setFields.privateVerificationDetails = doc.privateVerificationDetails;
      }
      if (doc.contactInfo !== undefined) {
        setFields.contactInfo = doc.contactInfo;
      }
      if (doc.previousStatus) setFields.status = doc.previousStatus;
      if (!doc.hadExpiresAt) unsetFields.expiresAt = '';

      const updateDoc = {};
      if (Object.keys(setFields).length) updateDoc.$set = setFields;
      if (Object.keys(unsetFields).length) updateDoc.$unset = unsetFields;
      if (Object.keys(updateDoc).length) {
        await db.collection('items').updateOne({ _id: doc._id }, updateDoc);
      }
    }
    console.log(`[OK] Restored legacy fields on ${docs.length} item(s).`);
  }

  console.log('[INFO] Original claims collection was never dropped; archived_* collections kept for safety.');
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
