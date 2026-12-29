# FindIt — Smart Campus Lost & Found Management System

> **Lost something? Let's find it.**

FindIt is a modern, secure, mobile-first MERN stack platform designed to help college students report, discover, verify and recover lost belongings on campus.

## Current Progress

- [x] **Phase 1:** Project foundation, responsive public landing page, auth page UI, light/dark mode and frontend–backend proxy setup
- [x] **Phase 2:** MongoDB Atlas database integration, reusable Mongoose connection pool, core schemas/indexes and database health check
- [ ] **Phase 3:** Authentication, RBAC & security middleware
- [ ] **Phase 4:** Core item reporting, Cloudinary image uploads & discovery
- [ ] **Phase 5:** Ownership claims & handover recovery workflow
- [ ] **Phase 6:** In-app notifications, user dashboard & admin dashboard
- [ ] **Phase 7:** Automated testing, indexing, Redis caching & optimization
- [ ] **Phase 8:** GitHub Actions CI & Vercel deployment

## Tech Stack (Phases 1–2)

- **Frontend:** React 19, Vite 6, Tailwind CSS v4, React Router DOM, Axios, Lucide React
- **Backend:** Node.js, Express 5, Helmet, CORS, dotenv
- **Database:** MongoDB Atlas (M0 free tier) with Mongoose 9
- **Language:** Modern JavaScript (ES6+ modules)

## Local Setup

### 1. Configure MongoDB Atlas

1. Create a free **M0 cluster** in [MongoDB Atlas](https://www.mongodb.com/atlas).
2. Create a database user with **Read and write to any database** permissions.
3. Add your IP address under **Network Access** (avoid leaving `0.0.0.0/0` open permanently in production).
4. Copy the Node.js connection string (`mongodb+srv://...`) from **Connect → Drivers**.

### 2. Configure environment files

Copy the example templates (never commit real `.env` files):

```powershell
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env
```

Update `backend/.env` with your MongoDB Atlas URI:

```env
NODE_ENV=development
PORT=5000
CLIENT_ORIGIN=http://localhost:5173
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster-host>/<database-name>?retryWrites=true&w=majority
```

### 3. Install dependencies

*(If PowerShell blocks `npm`, use `npm.cmd` instead.)*

```powershell
cd backend
npm.cmd install

cd ..\frontend
npm.cmd install
```

### 4. Run both development servers

In terminal 1 (Backend connects to MongoDB Atlas before listening on `http://localhost:5000`):

```powershell
cd backend
npm.cmd run dev
```

In terminal 2 (Frontend on `http://localhost:5173`):

```powershell
cd frontend
npm.cmd run dev
```

The Vite dev server proxies `/api/*` requests to `http://localhost:5000` so frontend and backend share an origin during development.

## Database Architecture

The database layer lives under `backend/src/`:

- `config/env.js` — Loads environment variables and validates `MONGODB_URI` before connecting.
- `config/db.js` — Manages a cached Mongoose connection (`maxPoolSize: 5`, `serverSelectionTimeoutMS: 5000`) to avoid duplicate pools locally and on future serverless platforms like Vercel.
- `server.js` — Connects to MongoDB Atlas before starting HTTP listening, exits safely on startup failure and closes both HTTP and database connections on shutdown.

### Models & Collections

| Model | Collection | Purpose & Key Protections |
| --- | --- | --- |
| `User` | `users` | Campus user accounts (`role`: `student` default / `admin`). Unique lowercase `email`; `passwordHash` excluded by default (`select: false`). |
| `Item` | `items` | Lost/found reports linked to `User` via `reportedBy`. Rejects base64 `data:` URLs in `images`; `privateVerificationDetails` excluded by default; compound & text indexes for discovery and manual search. |
| `Claim` | `claims` | Ownership claims linking `Item` and `User`. `verificationDetails` excluded by default; partial unique indexes prevent duplicate active claims per user/item and conflicting approved claims. |
| `Notification` | `notifications` | In-app notifications linked to recipient `User` and optional `Item`/`Claim`, indexed on `{ recipient, isRead, createdAt }`. |
| `Session` | `sessions` | Refresh token session storage (`refreshTokenHash` excluded by default, unique). TTL index on `expiresAt` automatically removes expired sessions. |

## Database Health Check

```http
GET /api/health
```

- Returns **`200 OK`** when Express and MongoDB are both healthy (`database.status: "connected"`).
- Returns **`503 Service Unavailable`** when the database is disconnected or unavailable.
- Intentionally omits connection strings, credentials, cluster hostnames and raw error details.
