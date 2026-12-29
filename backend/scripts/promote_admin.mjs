/**
 * FindIt — Secure Administrator Promotion Script
 *
 * Promotes an EXISTING, EMAIL-VERIFIED, ACTIVE user account to `admin`.
 * - Never accepts or hardcodes passwords.
 * - Never bypasses registration or email OTP verification.
 * - Increments tokenVersion and revokes all existing sessions (fresh login required).
 * - Writes an immutable AuditLog entry.
 *
 * Usage (from backend/):
 *   node scripts/promote_admin.mjs --email finditcampushelp@gmail.com --confirm
 */

import dotenv from 'dotenv';
import mongoose from 'mongoose';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AuditLog } from '../src/models/AuditLog.js';
import { Session } from '../src/models/Session.js';
import { User } from '../src/models/User.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env'), quiet: true });

const args = process.argv.slice(2);
const emailIdx = args.indexOf('--email');
const confirmed = args.includes('--confirm');
const rawEmail = emailIdx !== -1 ? args[emailIdx + 1] : '';
const email = String(rawEmail || '').trim().toLowerCase();

if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
  console.error('Usage: node scripts/promote_admin.mjs --email <verified-email> --confirm');
  process.exit(1);
}

if (!confirmed) {
  console.error('Refusing to change privileges without explicit --confirm flag.');
  process.exit(1);
}

if (!process.env.MONGODB_URI) {
  console.error('MONGODB_URI is missing in backend/.env');
  process.exit(1);
}

try {
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });

  const user = await User.findOne({ email });
  if (!user) {
    console.error('Account not found. Register and complete email OTP verification first.');
    process.exit(1);
  }
  if (!user.isEmailVerified) {
    console.error('Account email is not verified. Complete OTP verification first.');
    process.exit(1);
  }
  if (!user.isActive) {
    console.error('Account is inactive/suspended. Reactivate before promoting.');
    process.exit(1);
  }
  if (user.role === 'admin') {
    console.log(`Account ...${String(user._id).slice(-6)} is already an administrator.`);
    process.exit(0);
  }

  const prevRole = user.role;
  const now = new Date();

  await User.updateOne(
    { _id: user._id },
    { $set: { role: 'admin' }, $inc: { tokenVersion: 1 } }
  );

  const revoked = await Session.updateMany(
    { user: user._id, revokedAt: null },
    { $set: { revokedAt: now, revokeReason: 'role_promoted' } }
  );

  await AuditLog.create({
    admin: user._id,
    action: 'admin_promoted',
    targetType: 'user',
    targetId: user._id,
    previousState: `role=${prevRole}`,
    newState: 'role=admin',
    reason: 'Explicit CLI administrator provisioning after email verification',
  });

  console.log(
    `[OK] Promoted account ...${String(user._id).slice(-6)} to admin. Revoked ${revoked.modifiedCount || 0} active session(s). Fresh login required.`
  );
} finally {
  await mongoose.disconnect();
}
