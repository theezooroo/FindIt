# FindIt — Smart Campus Lost & Found Management System

> **Lost something? Let's find it.**

FindIt is a secure, mobile-first MERN stack platform enabling students to report lost and found belongings, discover reports manually through search and filters, connect privately via text-only messaging to verify ownership and arrange safe campus collection, receive in-app notifications, and allow administrators to moderate reports and submitted abuse reports with full audit trails.

**No AI, no automatic matching, no embeddings, and no similarity scoring** — item discovery and ownership verification are intentionally user-driven. Private messaging is transport- and access-control protected, **not end-to-end encrypted**.

## Status

| Phase | Scope | Status |
| --- | --- | --- |
| Phase 1 | Foundation & minimal public landing page | COMPLETE |
| Phase 2 | MongoDB Atlas integration & core models | COMPLETE |
| Phase 3 | Auth, email OTP verification, JWT access/refresh rotation & password recovery | COMPLETE |
| Phase 4 | Cloudinary signed uploads, item discovery, report modal, dashboard & My Reports | COMPLETE (live browser screenshot review pending) |
| Refactor v2 | Replaced claim/handover workflow with private text-only messaging, 10-day chat TTL, 30-day item expiry / 7-day resolved retention, owner renewal, blocking & abuse reporting | COMPLETE (live Atlas verified; browser screenshots pending) |
| Phase 6 | Notifications, admin analytics, moderation, user suspension & abuse review | COMPLETE |
| Phase 7–8 | MongoDB-backed distributed rate limiting, retention/cleanup cron endpoint, unit tests, OpenAPI v2, Vercel config & GitHub Actions CI | IMPLEMENTED (live Atlas rate-limit verified; external deploy pending) |

## Architecture

**Production Deployment:**
- **Frontend (Vercel Hobby):** https://find-it-teal-ten.vercel.app (same-origin `/api/:path*` proxy rewrite in `frontend/vercel.json`)
- **Backend (Render Free — Singapore):** https://findit-backend-6g0b.onrender.com (health check: `GET /api/health`)
- **Database:** MongoDB Atlas Free (`findit` DB, restricted IP allowlisting)
- **Email:** Brevo HTTPS transactional API (`EMAIL_PROVIDER=brevo`, bypassing blocked SMTP ports on Render Free)
- **Images:** Cloudinary (direct signed browser uploads)

```mermaid
flowchart LR
  Browser["React 19 + Vite (Vercel Hobby)"]
  API["Express 5 REST API (Render Free - Singapore)"]
  DB["MongoDB Atlas (Mongoose 9)"]
  CLD["Cloudinary (Direct Signed Image Uploads)"]
  EMAIL["Brevo HTTPS API / Local Gmail SMTP"]

  Browser -->|"Same-origin /api/* HTTPS + Bearer JWT + HttpOnly Cookie"| API
  Browser -->|"Direct Signed Multipart Upload"| CLD
  API --> DB
  API -->|"Verify & Cleanup Assets"| CLD
  API -->|"OTP & Password Recovery"| EMAIL
```

### Unified Private Messaging Workflow (v3)

1. A user reports a **Lost** or **Found** item (open for **30 days**, renewable manually for another 30 days).
2. Another user opens the item details and clicks **Contact Reporter** (or **Open Conversation** if a unified thread already exists with that reporter).
3. **One unified conversation per unique pair of users** (`pairKey = "<minUserId>:<maxUserId>"`, unique index) opens in `/app/messages` — multiple Lost/Found posts shared between the same two people live in one chronological inbox thread.
4. Clicking **Contact Reporter** pre-attaches a **removable item reference card** above the composer (**never** auto-sends any message). Attaching sends a validated `item_reference` message (`{ text, itemId }`).
5. **WhatsApp-style replies & message controls:** Swipe right on mobile or click the hover/keyboard Reply icon on desktop to quote any text or item-reference message (`replyTo` stores only the message `ObjectId` — zero permanent quoted-text snapshots). Contextual action menus (mobile long-press / desktop three-dot menu) support **Reply**, **Copy**, **Edit** (own text messages within **15 minutes**, no previous version history retained), and **Delete** (**Delete for me** anytime; **Delete for everyone** sender-only within **1 hour**, atomically scrubbing text/`itemRef`/`replyTo` and displaying *"This message was deleted."*). Conversation header menu supports **Clear Chat** via an O(1) per-participant `clearedAt` cutoff without deleting the other user's history or extending the 10-day retention timer.
6. **Item lifecycle independence:** Resolving, expiring, or deleting an item updates the inline reference card (`Resolved` / `Expired` / `Removed`, disables `View Item`, strips deleted Cloudinary URLs) **without** disabling the unified conversation.
7. Users can **Block** or **Report Abuse** (attaching at most one single message excerpt, retained 30 days max). Unrelated users and administrators cannot browse private chats (`403`).

### Administrator Provisioning

Public registration **never** grants `admin` privileges (even for matching emails). After the owner registers and completes email OTP verification for the designated account (`finditcampushelp@gmail.com`), promote explicitly via CLI:

```powershell
cd backend
node scripts/promote_admin.mjs --email finditcampushelp@gmail.com --confirm
```

This checks `isEmailVerified === true` and `isActive === true`, sets `role: 'admin'`, increments `tokenVersion`, revokes existing sessions (requiring fresh login), and logs an `admin_promoted` audit entry. Never use the Gmail SMTP app password as the FindIt login password.

## Retention & Cleanup Policy

| Resource | Retention | Behavior |
| --- | --- | --- |
| Open Lost/Found items | 30 days from creation/renewal | Warning notification 3 days before expiry; owner can renew manually for 30 days; disappears from discovery immediately upon expiry; Cloudinary images safely cleaned up after DB status update |
| Resolved items | 7 days after resolution | Read-only for existing conversation participants; scheduled cleanup deletes item and Cloudinary images while preserving minimal text-only `itemSnapshot` (no image URLs) on retained chats |
| Private conversations & messages | 10 days from last sent message + latest **500 messages/chat** sliding cap (no 60-day max lifetime) | Warning notification 2 days before deletion; API enforces `expiresAt` immediately; oldest messages past 500 pruned cleanly with recomputed unread counts; cron deletes `Message` docs **before** `Conversation` docs (`0` orphans) + orphan-message sweep; plain non-TTL `conversation_expires_at` index |
| Abuse report message excerpts | 30 days | Excerpt automatically cleared after `evidenceExpiresAt`; admins never have unrestricted access to private conversations |
| Unattached Cloudinary uploads | 75-minute cutoff | Covers Cloudinary's 1-hour signature window (+15m buffer) |

All automated retention runs through `POST /api/internal/cleanup` (authenticated via `Authorization: Bearer <CLEANUP_CRON_SECRET>`), compatible with external schedulers or Vercel Cron without requiring a continuously running server.

## Database Architecture & Legacy `claims` Migration Strategy

Active MongoDB collections: `users`, `items`, `conversations`, `messages`, `userblocks`, `abusereports`, `notifications`, `sessions`, `emailverifications`, `passwordresettokens`, `uploadauthorizations`, `idempotencykeys`, `auditlogs`, `ratelimitbuckets`.

**Non-destructive migration from v1 (`claims`):**
- The refactor **does not** automatically drop or delete the existing `claims` collection, its documents, or real Lost/Found `items`.
- Recommended archival steps before manual removal (with owner approval):
  1. Export a backup snapshot via Atlas Backup or `mongodump --collection=claims`.
  2. Rename `claims` to `archived_claims` if historical reference is desired.
  3. Existing `items` lacking `expiresAt` are handled safely in application code via derived 30-day effective expiry (`getEffectiveItemExpiresAt`).
  4. Legacy `privateVerificationDetails` and `contactInfo` fields are excluded from Mongoose schemas, validation, serializers, and UI — never returned or exposed.

## Tech Stack

- **Frontend:** React 19, Vite 6, Tailwind CSS v4, React Router DOM 7, Axios, Lucide React, Context API (route-based lazy splitting)
- **Backend:** Node.js, Express 5, Mongoose 9, bcrypt (12 rounds), jsonwebtoken (HS256, 15m), Zod, Helmet, CORS, cookie-parser, express-rate-limit (MongoDB-backed distributed store reusing Mongoose pool), Nodemailer (local SMTP) + Brevo HTTPS API (native `fetch()` for Render Free), Cloudinary v2
- **CI:** GitHub Actions (`.github/workflows/ci.yml` — Node 22, unit tests, production build; no auto-deploy)

## Local Setup

```powershell
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env
```

*(Use `npm.cmd` in Windows PowerShell if execution policy blocks `npm`.)*

```powershell
# Recommended backend startup (auto-allowlists current public IPv4 for 24h via Atlas CLI, no watch mode)
powershell -ExecutionPolicy Bypass -File .\start-backend.ps1

# Or standard dev server (requires current IP to already be allowlisted in Atlas)
cd backend; npm.cmd install; npm.cmd run dev

# Frontend (http://localhost:5173)
cd frontend; npm.cmd install; npm.cmd run dev

# Unit tests & production build
cd backend; npm.cmd test
cd ..\frontend; npm.cmd run build
```

### Automatic Atlas IP Allowlisting (`start-backend.ps1` — Local Development Only)

For Windows local development with dynamic ISP IPs, `start-backend.ps1` uses your authenticated Atlas CLI UserAccount profile (`findit`) to ensure your current public IPv4 has an active `/32` entry in MongoDB Atlas before running `node src/server.js`:

- Detects your public IPv4 via `https://api.ipify.org` (strictly validated; rejects invalid/private/IPv6/CIDR values).
- Lists all paginated access list entries via `atlas accessLists list` and **fails safely** if an unrestricted entry (`0.0.0.0/0` or `::/0`) exists.
- Skips creation if a valid permanent or unexpired temporary `/32` entry already exists.
- Otherwise creates a **temporary 24-hour** entry (`--type ipAddress --deleteAfter <UTC> --comment "FindIt Local Development"`).
- Handles concurrent duplicate-entry errors safely by rechecking Atlas, retries MongoDB connectivity while rules propagate, refuses to kill an existing process on port `5000`, and never stores/prints credentials or tokens.
- Does **not** alter system-wide PowerShell execution policy (`-ExecutionPolicy Bypass` applies only to the single invocation).

**Troubleshooting:**
- **Atlas CLI authentication expired:** Run `atlas auth login -P findit` and verify with `atlas auth whoami -P findit`.
- **`atlas` not found:** Open a new terminal after installing MongoDB Atlas CLI (the script also checks standard Windows installation paths automatically).
- **Port `5000` already in use:** Stop the reported PID manually before re-running `start-backend.ps1`.
- **Unrestricted entry detected (`0.0.0.0/0` or `::/0`):** Remove it in Atlas **Network Access** before restarting.
- **Propagation timeout:** Re-run `start-backend.ps1` or verify `MONGODB_URI` and database user permissions in `backend/.env`.

## API Overview

Live OpenAPI v2 JSON (disabled in production unless `ENABLE_API_DOCS=true`): `GET /api/docs/openapi.json` (`backend/src/docs/openapi.js`).

- `/api/health` — API + MongoDB status
- `/api/auth/*` — Register, verify OTP, resend OTP, login, refresh, logout, me, forgot/reset password
- `/api/items/*` — Upload signature, dashboard summary, my reports, browse/search/filter non-expired open items, item details (`myConversationId`, `canMessage`, `conversationCount`), update/resolve, `POST /:id/renew`, delete
- `/api/conversations/*` — `unread-count`, list, create/reopen, details, paginated visible messages (`before` cursor), send (`<=1000` chars, `clientMessageId` dedupe), `PATCH /:id/messages/:messageId` (15m edit), `DELETE /:id/messages/:messageId?scope=me|everyone` (1h everyone), `POST /:id/clear` (per-user cutoff), mark read, block/unblock, report abuse
- `/api/notifications/*` — List (`relatedConversation` / `relatedItem`), unread count, mark read, mark all read
- `/api/admin/*` — Stats (`totalUsers`, `openLostItems`, `openFoundItems`, `openAbuseReports`, status breakdown, category counts, recent audit logs), users, report moderation, abuse report review (single excerpt only), audit logs
- `POST /api/internal/cleanup` — Bearer `CLEANUP_CRON_SECRET` retention warnings, item expiry/deletion, coordinated chat/message cleanup, abuse evidence clearing, and Cloudinary orphan reconciliation

## Estimated Atlas Storage (M0 Free Tier = 512 MB)

*(Calculated engineering estimates — not measured production metrics. Assumptions: text-only messages averaging ~350 bytes doc + ~250 bytes indexes; conversations ~550 bytes doc + ~350 bytes indexes; 10-day chat retention; 30-day open / 7-day resolved item retention; images stored in Cloudinary, not MongoDB.)*

| Daily Active Users | Est. Active Items | Est. Active Chats | Est. Retained Messages | Total Est. Storage (Docs + Indexes) | % of 512 MB M0 |
| --- | --- | --- | --- | --- | --- |
| 100 | ~150 | ~120 | ~2,400 | ~2.5 MB | < 1% |
| 500 | ~750 | ~600 | ~12,000 | ~10 MB | ~2% |
| 1,000 | ~1,500 | ~1,200 | ~24,000 | ~19 MB | ~3.7% |
| 5,000 | ~7,500 | ~6,000 | ~120,000 | ~92 MB | ~18% |

## Known Limitations

- Private messaging is **not end-to-end encrypted**. Avoid sharing passwords, PINs, or sensitive financial/ID numbers.
- Standard Cloudinary `secure_url` links are accessible to anyone possessing the URL (not gated by FindIt auth).
- **Distributed rate limiting:** Uses the dedicated `ratelimitbuckets` collection in MongoDB Atlas (zero external Redis/Upstash dependency, keyed HMAC-SHA256 digests so no raw emails/IPs are stored, atomic fixed-window resets independent of async TTL timing, and fail-closed HTTP `503` when MongoDB is unavailable). Estimated M0 footprint: ~180–250 bytes/active bucket (well under 1 MB even at campus-scale peak).
- `CLEANUP_CRON_SECRET`, restricted production Cloudinary key, and Chrome visual screenshots remain pending.
- **Vercel Cron compatibility:** Vercel Cron always sends **`HTTP GET`** with `Authorization: Bearer <CRON_SECRET>`. `/api/internal/cleanup` now accepts **both `GET` and `POST`**, validating `CLEANUP_CRON_SECRET || CRON_SECRET` with timing-safe comparison (`401` on invalid/missing, `503` when unconfigured). Optional daily `backend/vercel.json` snippet: `"crons": [{ "path": "/api/internal/cleanup", "schedule": "0 3 * * *" }]` (Hobby plan runs daily, not hourly).
- **Render Free cold-start handling:** The frontend Axios client ([api.js](frontend/src/services/api.js)) uses a `90000ms` timeout in production builds (`15000ms` in local development), preserves the `60000ms` direct Cloudinary upload timeout, never auto-retries `POST`/`PATCH`/`PUT`/`DELETE`, and sends no periodic keep-alive pings. Timeout (`ECONNABORTED`/`ETIMEDOUT`) and temporary gateway errors (`502`/`503`/`504`) in production display clear wake-up retry guidance. *Limitation:* Vercel's external `/api/:path*` proxy rewrite has its own upstream timeout, so cold starts longer than Vercel's proxy limit may still return a gateway error that resolves on the user's retry.
- **Fail-fast production startup validation:** When `NODE_ENV=production`, `server.js` runs `validateProductionConfig()` **before** connecting to MongoDB or opening the HTTP port. It validates `MONGODB_URI`, distinct 32+ char `JWT_ACCESS_SECRET` and `OTP_HASH_SECRET`, exact `https://` `CLIENT_ORIGIN` and `FRONTEND_URL` (no wildcards/localhost/trailing slashes on CORS origins), explicit `EMAIL_PROVIDER` (`brevo` with `BREVO_API_KEY`, or `smtp`), Cloudinary credentials, and 16+ char `CLEANUP_CRON_SECRET` (`CRON_SECRET` fallback) — reporting only variable names and rules, never secret values.
- **Express `trust proxy` hardening (Vercel → Render vs direct Render):** Production conservatively keeps `app.set('trust proxy', 1)` (never `true`, and not `2` blindly). With a direct request to Render, `trust proxy = 1` reads Render's rightmost appended client IP and ignores client-spoofed leftmost `X-Forwarded-For` values. Blindly setting `trust proxy = 2` while `<service>.onrender.com` remains publicly reachable allows attackers to bypass IP rate limits by hitting Render directly with rotated leftmost `X-Forwarded-For` headers. Safe free-tier path: inspect the real `X-Forwarded-For` chain on Render after deploying, and only add a second trusted hop if direct-to-Render requests are rejected or authenticated (e.g., via a verified shared proxy header). Until then, user-keyed limits and IP+email login limits remain active alongside `trust proxy = 1`.
- **Safe migration script:** `backend/scripts/migrate_v2_messaging.mjs` supports `--dry-run` (default), `--apply`, `--drop-stale-indexes`, and `--rollback`. **Executed & verified on 2026-12-29** (backed up legacy `claims`, claim notifications, and stripped item fields into `archived_*` collections plus verified external JSON backup; dropped stale `items` indexes and replaced legacy `conversation_ttl_safety` TTL index with non-TTL `conversation_expires_at`). Original `claims` collection remains preserved intact until owner approves manual removal.
