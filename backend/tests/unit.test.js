import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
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
  getRefreshCookieOptions,
  hashOtp,
  safeEqualHex,
  signAccessToken,
  verifyAccessToken,
} from '../src/utils/tokens.js';
import { validateProductionConfig } from '../src/config/env.js';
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
import {
  sendPasswordChangedEmail,
  sendPasswordResetEmail,
  sendRegistrationOtpEmail,
  verifyEmailTransport,
} from '../src/services/emailService.js';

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

test('Brevo HTTPS email delivery handles success, quota, auth, 5xx, timeout, network failure, and recovery without leaking secrets', async () => {
  const prevProvider = process.env.EMAIL_PROVIDER;
  const prevKey = process.env.BREVO_API_KEY;
  const prevFrom = process.env.MAIL_FROM;
  const prevFetch = globalThis.fetch;

  const fakeKey = 'xkeysib-unit-test-secret-do-not-leak-123456';
  const fakeOtp = '482917';
  process.env.EMAIL_PROVIDER = 'brevo';
  process.env.BREVO_API_KEY = fakeKey;
  process.env.MAIL_FROM = 'FindIt <finditcampushelp@gmail.com>';

  try {
    // 1. Success + exact sender/header/payload verification
    let capturedUrl = '';
    let capturedInit = null;
    globalThis.fetch = async (url, init) => {
      capturedUrl = url;
      capturedInit = init;
      return new Response(JSON.stringify({ messageId: '<mock-id>' }), { status: 201 });
    };

    assert.equal(await verifyEmailTransport(), true);
    await sendRegistrationOtpEmail({ to: 'student@example.test', name: 'Test User', otp: fakeOtp });
    assert.equal(capturedUrl, 'https://api.brevo.com/v3/smtp/email');
    assert.equal(capturedInit.headers['api-key'], fakeKey);
    const body = JSON.parse(capturedInit.body);
    assert.deepEqual(body.sender, { name: 'FindIt', email: 'finditcampushelp@gmail.com' });
    assert.deepEqual(body.to, [{ email: 'student@example.test', name: 'Test User' }]);
    assert.ok(body.htmlContent.includes(fakeOtp) && body.textContent.includes(fakeOtp));

    // Also verify reset & password-changed emails work cleanly
    await sendPasswordResetEmail({ to: 'student@example.test', name: 'Test User', resetUrl: 'https://example.test/reset?t=abc' });
    await sendPasswordChangedEmail({ to: 'student@example.test', name: 'Test User' });

    // 2. Error classification without leaking API key or OTP
    const assertErrorCode = async (mockFetch, expectedCode) => {
      globalThis.fetch = mockFetch;
      await assert.rejects(
        () => sendRegistrationOtpEmail({ to: 'student@example.test', name: 'Test User', otp: fakeOtp }),
        (err) => {
          assert.equal(err.code, expectedCode);
          assert.equal(err.statusCode, 503);
          assert.equal(err.message.includes(fakeKey), false, 'Error must never expose API key');
          assert.equal(err.message.includes(fakeOtp), false, 'Error must never expose OTP');
          return true;
        }
      );
    };

    await assertErrorCode(async () => new Response('quota', { status: 429 }), 'BREVO_QUOTA_EXCEEDED');
    await assertErrorCode(async () => new Response('billing', { status: 402 }), 'BREVO_QUOTA_EXCEEDED');
    await assertErrorCode(async () => new Response('bad key', { status: 401 }), 'BREVO_AUTH_FAILED');
    await assertErrorCode(async () => new Response('unverified', { status: 403 }), 'BREVO_AUTH_FAILED');
    await assertErrorCode(async () => new Response('down', { status: 502 }), 'BREVO_PROVIDER_ERROR');
    await assertErrorCode(async () => {
      const err = new Error('aborted');
      err.name = 'AbortError';
      throw err;
    }, 'BREVO_TIMEOUT');
    await assertErrorCode(async () => {
      throw new TypeError('fetch failed');
    }, 'BREVO_NETWORK_ERROR');

    // 3. Recovery: next call succeeds cleanly after transient failures
    globalThis.fetch = async () => new Response('{}', { status: 201 });
    await sendRegistrationOtpEmail({ to: 'student@example.test', name: 'Test User', otp: fakeOtp });

    // 4. Missing API key fails safely
    process.env.BREVO_API_KEY = '';
    await assert.rejects(
      () => sendRegistrationOtpEmail({ to: 'student@example.test', name: 'Test User', otp: fakeOtp }),
      (err) => err.code === 'BREVO_BAD_CONFIG' && err.statusCode === 503
    );

    // 5. Invalid provider rejected safely
    process.env.EMAIL_PROVIDER = 'unknown';
    await assert.rejects(
      () => sendRegistrationOtpEmail({ to: 'student@example.test', name: 'Test User', otp: fakeOtp }),
      (err) => err.code === 'EMAIL_PROVIDER_INVALID' && err.statusCode === 503
    );
  } finally {
    globalThis.fetch = prevFetch;
    if (prevProvider === undefined) delete process.env.EMAIL_PROVIDER;
    else process.env.EMAIL_PROVIDER = prevProvider;
    if (prevKey === undefined) delete process.env.BREVO_API_KEY;
    else process.env.BREVO_API_KEY = prevKey;
    if (prevFrom === undefined) delete process.env.MAIL_FROM;
    else process.env.MAIL_FROM = prevFrom;
  }
});

test('validateProductionConfig enforces all required settings without leaking secret values', () => {
  const validProd = {
    NODE_ENV: 'production',
    PORT: '10000',
    MONGODB_URI: 'mongodb+srv://produser:prodpass@cluster0.example.mongodb.net/findit',
    JWT_ACCESS_SECRET: 'J'.repeat(40),
    OTP_HASH_SECRET: 'O'.repeat(40),
    CLIENT_ORIGIN: 'https://find-it-teal-ten.vercel.app',
    FRONTEND_URL: 'https://find-it-teal-ten.vercel.app',
    EMAIL_PROVIDER: 'brevo',
    BREVO_API_KEY: 'xkeysib-valid-synthetic-key-value-987654',
    MAIL_FROM: 'FindIt <finditcampushelp@gmail.com>',
    CLOUDINARY_CLOUD_NAME: 'findit-prod-cloud',
    CLOUDINARY_API_KEY: '123456789012345',
    CLOUDINARY_API_SECRET: 'C'.repeat(32),
    CLEANUP_CRON_SECRET: 'R'.repeat(24),
  };

  // Valid Brevo production config passes
  assert.deepEqual(validateProductionConfig(validProd), { ok: true });

  // Multiple exact HTTPS origins + CRON_SECRET alias also pass
  const { CLEANUP_CRON_SECRET: _omitCron, ...withoutCron } = validProd;
  assert.deepEqual(
    validateProductionConfig({
      ...withoutCron,
      CLIENT_ORIGIN: 'https://find-it-teal-ten.vercel.app, https://www.findit.example',
      CRON_SECRET: 'S'.repeat(20),
    }),
    { ok: true }
  );

  // Valid SMTP production config passes
  assert.deepEqual(
    validateProductionConfig({
      ...validProd,
      EMAIL_PROVIDER: 'smtp',
      SMTP_HOST: 'smtp.gmail.com',
      SMTP_PORT: '465',
      SMTP_USER: 'mailer@findit.example',
      SMTP_PASS: 'synthetic-app-password-value',
    }),
    { ok: true }
  );

  // Helper that asserts failure lists expected field name(s) and leaks zero sentinels
  const expectConfigFailure = (envMap, expectedSubstrings, forbiddenValues = []) => {
    assert.throws(
      () => validateProductionConfig(envMap),
      (err) => {
        assert.equal(err.code, 'INVALID_PRODUCTION_CONFIG');
        for (const text of expectedSubstrings) {
          assert.ok(
            err.message.includes(text),
            `Expected error message to mention "${text}", got:\n${err.message}`
          );
        }
        for (const secret of forbiddenValues) {
          if (secret) {
            assert.equal(
              err.message.includes(secret),
              false,
              `Error message leaked sensitive value for "${secret.slice(0, 6)}..."`
            );
          }
        }
        return true;
      }
    );
  };

  // Sentinel non-leakage across malformed/weak secrets
  const shortJwt = 'LEAK_JWT_918273';
  const shortOtp = 'LEAK_OTP_918273';
  const badMongo = 'http://LEAK_MONGO_USER:LEAK_MONGO_PASS@bad';
  const badCron = 'LEAK_CRON_1';
  const badBrevo = 'replace-with-LEAK_BREVO_999';
  const badCloudSecret = 'replace-with-LEAK_CLOUD_999';
  expectConfigFailure(
    {
      PORT: '99999',
      MONGODB_URI: badMongo,
      JWT_ACCESS_SECRET: shortJwt,
      OTP_HASH_SECRET: shortOtp,
      CLIENT_ORIGIN: 'http://find-it-teal-ten.vercel.app/',
      FRONTEND_URL: 'https://localhost:5173',
      EMAIL_PROVIDER: 'brevo',
      BREVO_API_KEY: badBrevo,
      MAIL_FROM: 'not-an-email',
      CLOUDINARY_CLOUD_NAME: '',
      CLOUDINARY_API_KEY: 'your-cloudinary-api-key',
      CLOUDINARY_API_SECRET: badCloudSecret,
      CLEANUP_CRON_SECRET: badCron,
    },
    [
      'PORT',
      'MONGODB_URI',
      'JWT_ACCESS_SECRET',
      'OTP_HASH_SECRET',
      'CLIENT_ORIGIN',
      'FRONTEND_URL',
      'BREVO_API_KEY',
      'MAIL_FROM',
      'CLOUDINARY_CLOUD_NAME',
      'CLOUDINARY_API_KEY',
      'CLOUDINARY_API_SECRET',
      'CLEANUP_CRON_SECRET',
    ],
    [shortJwt, shortOtp, badMongo, 'LEAK_MONGO_PASS', badCron, badBrevo, badCloudSecret]
  );

  // Identical JWT & OTP secrets rejected without leaking the secret
  const reusedSecret = 'Z'.repeat(40);
  expectConfigFailure(
    { ...validProd, JWT_ACCESS_SECRET: reusedSecret, OTP_HASH_SECRET: reusedSecret },
    ['distinct'],
    [reusedSecret]
  );

  // Wildcard and trailing-slash CLIENT_ORIGIN rejected
  expectConfigFailure(
    { ...validProd, CLIENT_ORIGIN: '*' },
    ['CLIENT_ORIGIN', 'wildcards']
  );
  expectConfigFailure(
    { ...validProd, CLIENT_ORIGIN: 'https://find-it-teal-ten.vercel.app/' },
    ['CLIENT_ORIGIN', 'exact origin']
  );

  // Missing or invalid EMAIL_PROVIDER rejected
  expectConfigFailure(
    { ...validProd, EMAIL_PROVIDER: '' },
    ['EMAIL_PROVIDER']
  );
  expectConfigFailure(
    { ...validProd, EMAIL_PROVIDER: 'sendgrid' },
    ['EMAIL_PROVIDER']
  );

  // Refresh cookie security defaults preserved
  const cookieOpts = getRefreshCookieOptions();
  assert.equal(cookieOpts.httpOnly, true);
  assert.equal(cookieOpts.sameSite, 'lax');
  assert.equal(cookieOpts.path, '/api/auth');
});

test('Express trust proxy prevents X-Forwarded-For spoofing under direct/conservative modes and demonstrates why hop=2 is unsafe', async () => {
  const createProbeServer = async (trustProxyValue) => {
    const testApp = express();
    testApp.set('trust proxy', trustProxyValue);
    const limiter = rateLimit({
      windowMs: 60 * 1000,
      limit: 2,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      keyGenerator: (req) => ipKeyGenerator(req.ip || ''),
      validate: { xForwardedForHeader: false, trustProxy: false },
    });
    testApp.get('/probe', limiter, (req, res) => {
      res.status(200).json({ ip: req.ip });
    });

    const server = await new Promise((resolve) => {
      const s = testApp.listen(0, '127.0.0.1', () => resolve(s));
    });
    const { port } = server.address();
    return {
      url: `http://127.0.0.1:${port}/probe`,
      close: () => new Promise((resolve) => server.close(resolve)),
    };
  };

  // 1. trust proxy = false (local dev): spoofed X-Forwarded-For completely ignored
  const devProbe = await createProbeServer(false);
  try {
    const r1 = await fetch(devProbe.url, { headers: { 'X-Forwarded-For': '203.0.113.1' } });
    const r2 = await fetch(devProbe.url, { headers: { 'X-Forwarded-For': '203.0.113.2' } });
    const r3 = await fetch(devProbe.url, { headers: { 'X-Forwarded-For': '203.0.113.3' } });
    assert.equal(r1.status, 200);
    assert.equal((await r1.json()).ip, '127.0.0.1');
    assert.equal(r2.status, 200);
    assert.equal(r3.status, 429, 'Rotating spoofed XFF must not bypass dev rate limit');
  } finally {
    await devProbe.close();
  }

  // 2. trust proxy = 1 (current production setting): Render appends real client IP on right
  const prodProbe = await createProbeServer(1);
  try {
    const r1 = await fetch(prodProbe.url, {
      headers: { 'X-Forwarded-For': '203.0.113.10, 198.51.100.42' },
    });
    const r2 = await fetch(prodProbe.url, {
      headers: { 'X-Forwarded-For': '203.0.113.11, 198.51.100.42' },
    });
    const r3 = await fetch(prodProbe.url, {
      headers: { 'X-Forwarded-For': '203.0.113.12, 198.51.100.42' },
    });
    assert.equal(r1.status, 200);
    assert.equal((await r1.json()).ip, '198.51.100.42');
    assert.equal(r2.status, 200);
    assert.equal(r3.status, 429, 'Rotating spoofed leftmost XFF must not bypass trust proxy=1');
  } finally {
    await prodProbe.close();
  }

  // 3. Demonstrate risk: if trust proxy = 2 while Render is directly reachable,
  //    an attacker rotating the leftmost XFF entry bypasses the limit completely.
  const unsafeHop2Probe = await createProbeServer(2);
  try {
    const r1 = await fetch(unsafeHop2Probe.url, {
      headers: { 'X-Forwarded-For': '203.0.113.21, 198.51.100.42' },
    });
    const r2 = await fetch(unsafeHop2Probe.url, {
      headers: { 'X-Forwarded-For': '203.0.113.22, 198.51.100.42' },
    });
    const r3 = await fetch(unsafeHop2Probe.url, {
      headers: { 'X-Forwarded-For': '203.0.113.23, 198.51.100.42' },
    });
    assert.equal((await r1.json()).ip, '203.0.113.21');
    assert.equal((await r2.json()).ip, '203.0.113.22');
    assert.equal(r3.status, 200, 'Proves trust proxy=2 allows spoofed bypass on direct Render requests');
  } finally {
    await unsafeHop2Probe.close();
  }
});
