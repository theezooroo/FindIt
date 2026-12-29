import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {
  abuseReportSchema,
  createConversationSchema,
  createItemSchema,
  editMessageSchema,
  listItemsQuerySchema,
  registerSchema,
  resetPasswordSchema,
  sendFirstMessageSchema,
  sendMessageSchema,
  updateItemSchema,
} from '../src/utils/validation.js';
import {
  generateNumericOtp,
  hashOtp,
  safeEqualHex,
  signAccessToken,
  verifyAccessToken,
} from '../src/utils/tokens.js';
import {
  CONVERSATION_TTL_MS,
  MAX_MESSAGES_PER_CONVERSATION,
  MESSAGE_DELETE_FOR_EVERYONE_WINDOW_MS,
  MESSAGE_EDIT_WINDOW_MS,
  OPEN_ITEM_TTL_MS,
  RESOLVED_ITEM_TTL_MS,
  buildPairKey,
  getEffectiveItemStatus,
} from '../src/utils/retention.js';
import { openApiSpec } from '../src/docs/openapi.js';
import { User } from '../src/models/User.js';
import { Item } from '../src/models/Item.js';
import { Conversation } from '../src/models/Conversation.js';
import { Message } from '../src/models/Message.js';
import { AbuseReport } from '../src/models/AbuseReport.js';
import { RateLimitBucket } from '../src/models/RateLimitBucket.js';
import { hashRateLimitKey } from '../src/middleware/rateLimiters.js';

test('registerSchema enforces 8+ chars, <=72 bytes, matching confirmPassword and rejects role', () => {
  const ok = registerSchema.safeParse({
    name: 'Campus User',
    email: 'USER@Example.com',
    password: 'StrongPassword!1',
    confirmPassword: 'StrongPassword!1',
  });
  assert.equal(ok.success, true);
  assert.equal(ok.data.email, 'user@example.com');

  const withRole = registerSchema.safeParse({
    name: 'Campus User',
    email: 'user@example.com',
    password: 'StrongPassword!1',
    confirmPassword: 'StrongPassword!1',
    role: 'admin',
  });
  assert.equal(withRole.success, false);

  const tooLong = registerSchema.safeParse({
    name: 'Campus User',
    email: 'user@example.com',
    password: 'a'.repeat(73),
    confirmPassword: 'a'.repeat(73),
  });
  assert.equal(tooLong.success, false);
});

test('createItemSchema normalizes categories, requires image on found, rejects legacy private/contact fields and mass assignment', () => {
  const lostOk = createItemSchema.safeParse({
    type: 'lost',
    title: 'Lab Keys',
    description: 'Lost keys near chemistry lab.',
    category: 'ID Cards',
    location: 'Chemistry Block',
    itemDate: '2026-12-01',
  });
  assert.equal(lostOk.success, true);
  assert.equal(lostOk.data.category, 'id_cards');

  const foundNoImg = createItemSchema.safeParse({
    type: 'found',
    title: 'Blue Wallet',
    description: 'Found near cafeteria desk.',
    category: 'Others',
    location: 'Cafeteria',
    itemDate: '2026-12-01',
  });
  assert.equal(foundNoImg.success, false);

  const injectedOwner = createItemSchema.safeParse({
    type: 'lost',
    title: 'Wallet',
    description: 'Lost wallet description.',
    category: 'Wallets',
    location: 'Hall',
    itemDate: '2026-12-01',
    reportedBy: new mongoose.Types.ObjectId().toString(),
  });
  assert.equal(injectedOwner.success, false);

  const legacyContact = createItemSchema.safeParse({
    type: 'lost',
    title: 'Wallet',
    description: 'Lost wallet description.',
    category: 'Wallets',
    location: 'Hall',
    itemDate: '2026-12-01',
    contactInfo: '+91 9876543210',
  });
  assert.equal(legacyContact.success, false);

  assert.equal(updateItemSchema.safeParse({ status: 'resolved' }).success, true);
  assert.equal(updateItemSchema.safeParse({ status: 'claimed' }).success, false);
});

test('listItemsQuerySchema enforces max page size 50 and simplified statuses', () => {
  assert.equal(listItemsQuerySchema.safeParse({ limit: 12, status: 'open' }).success, true);
  assert.equal(listItemsQuerySchema.safeParse({ limit: 12, status: 'expired' }).success, true);
  assert.equal(listItemsQuerySchema.safeParse({ limit: 12, status: 'claimed' }).success, false);
  assert.equal(listItemsQuerySchema.safeParse({ limit: 51 }).success, false);
});

test('messaging, abuse report, and reset schemas validate strictly', () => {
  assert.equal(createConversationSchema.safeParse({}).success, false);
  assert.equal(createConversationSchema.safeParse({ itemId: 'invalid' }).success, false);
  assert.equal(
    createConversationSchema.safeParse({ itemId: new mongoose.Types.ObjectId().toString() }).success,
    true
  );
  assert.equal(
    createConversationSchema.safeParse({ recipientId: new mongoose.Types.ObjectId().toString() }).success,
    true
  );

  assert.equal(sendMessageSchema.safeParse({ text: '   ' }).success, false);
  assert.equal(sendMessageSchema.safeParse({ text: 'a'.repeat(1001) }).success, false);
  assert.equal(
    sendMessageSchema.safeParse({
      text: 'Hi, is this still available?',
      sender: new mongoose.Types.ObjectId().toString(),
    }).success,
    false
  );
  assert.equal(
    sendMessageSchema.safeParse({
      text: 'Is this still available?',
      itemId: new mongoose.Types.ObjectId().toString(),
      replyToMessageId: new mongoose.Types.ObjectId().toString(),
      clientMessageId: 'msg-1234',
    }).success,
    true
  );
  assert.equal(
    sendMessageSchema.safeParse({
      text: 'Bad reply',
      replyToMessageId: 'not-an-object-id',
    }).success,
    false
  );

  assert.equal(editMessageSchema.safeParse({ text: 'Updated message' }).success, true);
  assert.equal(editMessageSchema.safeParse({ text: '   ' }).success, false);
  assert.equal(editMessageSchema.safeParse({ text: 'x'.repeat(1001) }).success, false);
  assert.equal(editMessageSchema.safeParse({ text: 'x', editedAt: new Date().toISOString() }).success, false);

  assert.equal(
    sendFirstMessageSchema.safeParse({
      itemId: new mongoose.Types.ObjectId().toString(),
      text: 'Hello, I found this!',
    }).success,
    true
  );
  assert.equal(sendFirstMessageSchema.safeParse({ text: 'Missing itemId' }).success, false);
  assert.equal(
    sendFirstMessageSchema.safeParse({
      itemId: new mongoose.Types.ObjectId().toString(),
      text: '   ',
    }).success,
    false
  );

  assert.equal(abuseReportSchema.safeParse({ reason: 'bad' }).success, false);
  assert.equal(abuseReportSchema.safeParse({ reason: 'Spam messages repeated' }).success, true);

  assert.equal(
    resetPasswordSchema.safeParse({
      token: 'a'.repeat(32),
      password: 'NewPassword!1',
      confirmPassword: 'OtherPassword!2',
    }).success,
    false
  );
});

test('retention helpers derive open/resolved/expired statuses accurately', () => {
  const now = new Date('2026-12-29T00:00:00Z');
  assert.equal(OPEN_ITEM_TTL_MS, 30 * 24 * 60 * 60 * 1000);
  assert.equal(RESOLVED_ITEM_TTL_MS, 7 * 24 * 60 * 60 * 1000);
  assert.equal(CONVERSATION_TTL_MS, 10 * 24 * 60 * 60 * 1000);
  assert.equal(MAX_MESSAGES_PER_CONVERSATION, 500);
  assert.equal(MESSAGE_EDIT_WINDOW_MS, 15 * 60 * 1000);
  assert.equal(MESSAGE_DELETE_FOR_EVERYONE_WINDOW_MS, 60 * 60 * 1000);
  assert.equal(buildPairKey('bbb', 'aaa'), 'aaa:bbb');
  assert.equal(buildPairKey('aaa', 'bbb'), buildPairKey('bbb', 'aaa'));

  assert.equal(
    getEffectiveItemStatus({ status: 'open', expiresAt: new Date(now.getTime() + 1000) }, now),
    'open'
  );
  assert.equal(
    getEffectiveItemStatus({ status: 'open', expiresAt: new Date(now.getTime() - 1000) }, now),
    'expired'
  );
  assert.equal(
    getEffectiveItemStatus({ status: 'resolved', expiresAt: new Date(now.getTime() + 1000) }, now),
    'resolved'
  );
});

test('OTP HMAC-SHA256 and JWT signing/verification work with configured test secrets', () => {
  process.env.JWT_ACCESS_SECRET =
    process.env.JWT_ACCESS_SECRET || 'unit-test-jwt-secret-minimum-32-characters-ok';
  process.env.OTP_HASH_SECRET =
    process.env.OTP_HASH_SECRET || 'unit-test-otp-secret-minimum-32-characters-ok';

  const otp = generateNumericOtp();
  assert.match(otp, /^\d{6}$/);
  const cid = new mongoose.Types.ObjectId();
  assert.equal(safeEqualHex(hashOtp(otp, cid), hashOtp(otp, cid)), true);
  assert.equal(safeEqualHex(hashOtp('000000', cid), hashOtp('111111', cid)), false);

  const uid = new mongoose.Types.ObjectId();
  const sid = new mongoose.Types.ObjectId();
  const token = signAccessToken({ userId: uid, role: 'user', sessionId: sid, tokenVersion: 3 });
  const payload = verifyAccessToken(token);
  assert.equal(payload.sub, String(uid));
  assert.equal(payload.role, 'user');
  assert.equal(payload.tv, 3);
});

test('model schemas reflect refactored messaging architecture and OpenAPI excludes claim routes', () => {
  assert.equal(User.schema.path('passwordHash').options.select, false);
  assert.equal(Item.schema.path('privateVerificationDetails'), undefined);
  assert.equal(Item.schema.path('contactInfo'), undefined);
  assert.ok(Conversation.schema.path('expiresAt'));
  assert.ok(Conversation.schema.path('clearedAt'));
  assert.ok(Message.schema.path('text'));
  assert.ok(Message.schema.path('editedAt'));
  assert.ok(Message.schema.path('deletedForEveryoneAt'));
  assert.ok(Message.schema.path('deletedFor'));
  assert.ok(AbuseReport.schema.path('evidenceExpiresAt'));
  assert.ok(RateLimitBucket.schema.path('keyHash'));
  assert.ok(RateLimitBucket.schema.path('resetAt'));
  const rlIndexes = RateLimitBucket.schema.indexes();
  assert.equal(
    rlIndexes.some(([spec, opts]) => spec.keyHash === 1 && opts?.unique === true),
    true,
    'RateLimitBucket must enforce unique keyHash index'
  );
  assert.equal(
    rlIndexes.some(([spec, opts]) => spec.resetAt === 1 && opts?.expireAfterSeconds === 0),
    true,
    'RateLimitBucket must define TTL index on resetAt'
  );
  const digestA = hashRateLimitKey('login', '127.0.0.1:secret@example.com');
  const digestB = hashRateLimitKey('otp_verify', '127.0.0.1:secret@example.com');
  assert.match(digestA, /^[a-f0-9]{64}$/);
  assert.notEqual(digestA, digestB, 'Rate-limit namespaces must produce distinct digests');
  assert.equal(digestA.includes('secret@example.com'), false, 'Raw email must never appear in keyHash');
  assert.equal(openApiSpec.paths['/claims'], undefined);
  assert.ok(openApiSpec.paths['/internal/cleanup'].get);
  assert.ok(openApiSpec.paths['/internal/cleanup'].post);

  // Confirm obsolete indexes are removed from Mongoose schema definitions
  const itemIndexes = Item.schema.indexes();
  assert.equal(
    itemIndexes.some(([spec]) => spec.title === 'text'),
    false,
    'Item schema must not recreate legacy text index'
  );
  assert.equal(
    itemIndexes.some(([spec]) => spec.type === 1 && spec.status === 1 && !('isHidden' in spec)),
    false,
    'Item schema must not recreate superseded type_1_status_1_createdAt_-1 index'
  );
  const convIndexes = Conversation.schema.indexes();
  assert.equal(
    convIndexes.some(([, opts]) => typeof opts?.expireAfterSeconds === 'number'),
    false,
    'Conversation schema must not define a raw TTL index that could orphan messages'
  );
  assert.equal(
    convIndexes.some(([spec, opts]) => spec.pairKey === 1 && opts?.unique === true),
    true,
    'Conversation schema must enforce unique pairKey index'
  );
  assert.equal(
    convIndexes.some(([spec]) => spec.item === 1 && spec.interestedUser === 1),
    false,
    'Conversation schema must not define legacy item-specific index'
  );
  assert.ok(openApiSpec.paths['/conversations']);
  assert.ok(openApiSpec.paths['/conversations/{id}/messages']);
  assert.ok(openApiSpec.paths['/items/{id}/renew']);
  assert.ok(openApiSpec.paths['/admin/abuse-reports']);
  assert.ok(openApiSpec.paths['/internal/cleanup']);
});
