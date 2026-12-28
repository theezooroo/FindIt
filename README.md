# FindIt — Smart Campus Lost & Found Management System

> **Lost something? Let's find it.**

FindIt is a modern, secure, mobile-first MERN stack platform designed to help college students report, discover, verify and recover lost belongings on campus.

## Current Progress

- [x] **Phase 1:** Project foundation, Express health API, frontend–backend communication, responsive app shell and design system
- [ ] **Phase 2:** MongoDB Atlas database integration & Mongoose schemas
- [ ] **Phase 3:** Authentication, RBAC & security middleware
- [ ] **Phase 4:** Core item reporting, Cloudinary image uploads & discovery
- [ ] **Phase 5:** Ownership claims & handover recovery workflow
- [ ] **Phase 6:** In-app notifications, user dashboard & admin dashboard
- [ ] **Phase 7:** Automated testing, indexing, Redis caching & optimization
- [ ] **Phase 8:** GitHub Actions CI & Vercel deployment

## Tech Stack (Phase 1)

- **Frontend:** React 19, Vite 6, Tailwind CSS v4, React Router DOM, Axios, Lucide React
- **Backend:** Node.js, Express 5, Helmet, CORS, dotenv
- **Language:** Modern JavaScript (ES6+ modules)

## Local Setup

### 1. Configure environment files

Copy the example files (never commit real `.env` files):

```powershell
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env
```

### 2. Install dependencies

*(If PowerShell blocks `npm`, use `npm.cmd` instead.)*

```powershell
cd backend
npm.cmd install

cd ..\frontend
npm.cmd install
```

### 3. Run both development servers

In terminal 1 (Backend on `http://localhost:5000`):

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

## Health Check Endpoint

```http
GET /api/health
```

Returns service status, environment, uptime and timestamp.

