# UrbanMind — Authentication Fix Guide

## What Was Broken & What Was Fixed

### Backend Fixes

| File | Bug | Fix |
|---|---|---|
| `requirements.txt` | `bcrypt >= 4.1` silently breaks `passlib 1.7.4` — `verify_password` always returned `False` | Pinned `bcrypt==4.0.1` |
| `app/core/security.py` | passlib printed warnings; crash on unexpected hash format | Added `logging` suppression + `try/except` in `verify_password` |
| `app/schemas/user.py` | Schema accepted `name` but no fallback for `full_name`; `Optional` types had no default | Added `full_name` alias via `@model_validator`; fixed `Optional[str] = None` defaults |
| `app/routers/auth.py` | Error messages were generic; import of unused `JSONResponse` | Per-failure error messages: "No account found", "Incorrect password", etc. |
| `app/main.py` | `allow_credentials=True` + `allow_origins=["*"]` is rejected by browsers | Changed to `allow_credentials=False` with `allow_origins=["*"]`; added global 422 JSON handler |
| `scripts/seed.py` | `sys.path.insert` used relative path — failed when run from any directory other than project root | Changed to `os.path.abspath` |

### Frontend Fixes

| File | Bug | Fix |
|---|---|---|
| `src/lib/store.ts` | No `isHydrated` flag — layouts redirected to login *before* localStorage was read | Added `isHydrated: boolean`; set to `true` after hydration completes |
| `src/lib/api.ts` | No `getErrorMessage()` helper — Pydantic errors (array format) displayed as `[object Object]` | Added `getErrorMessage()` that handles both string and array `detail` |
| `src/app/page.tsx` | Redirected immediately on mount before hydration finished | Now waits for `isHydrated` |
| `src/app/layout.tsx` | SSR/localStorage mismatch warnings | Added `suppressHydrationWarning` to `<body>` |
| `src/app/auth/login/page.tsx` | Errors swallowed silently; no inline error display | Added red error banner, `getErrorMessage`, password show/hide toggle, spinner |
| `src/app/auth/register/page.tsx` | Form sent `name` correctly but no client-side validation; errors not shown | Added inline error banner, client validation, password toggle, sends correct fields |
| `src/app/citizen/layout.tsx` | Rendered children before auth check — caused flicker + sometimes wrong redirect | Guards render with `!isHydrated \|\| !user` spinner |
| `src/app/admin/layout.tsx` | Same flicker bug as citizen layout | Same fix |
| `src/app/maintenance/layout.tsx` | Same flicker bug | Same fix |

---

## Quick Start

### Option A — Docker (easiest, everything in one command)

```bash
cd urbanmind
docker compose up --build
```

Wait ~30s, then:
- Frontend: http://localhost:3000
- Backend API: http://localhost:8000
- API docs: http://localhost:8000/docs

---

### Option B — Manual (local Python + Node)

#### Step 1 — Create the database

```bash
psql -U postgres -c "CREATE DATABASE urbanmind;"
```

#### Step 2 — Start the backend

```bash
cd backend

# Copy env file (edit DATABASE_URL if your Postgres credentials differ)
cp .env.example .env

# Create and activate virtual environment
python -m venv venv
source venv/bin/activate      # Windows: venv\Scripts\activate

# Install dependencies (bcrypt==4.0.1 is pinned — this matters)
pip install -r requirements.txt

# Create tables + seed demo accounts + sample data
python scripts/seed.py

# Start API server
uvicorn app.main:app --reload --port 8000
```

You should see:
```
✓ Tables created / verified
INFO:     Uvicorn running on http://0.0.0.0:8000
```

Test it works:
```bash
curl http://localhost:8000/api/health
# {"status":"ok","service":"UrbanMind API"}
```

#### Step 3 — Start the frontend

```bash
cd frontend

# Copy env file
cp .env.local.example .env.local

# Install dependencies
npm install

# Start dev server
npm run dev
```

Open http://localhost:3000 — you will be redirected to the login page.

---

## Demo Accounts

These are created by `scripts/seed.py`. All passwords work with normal bcrypt hashing.

| Role        | Email                          | Password         | Redirects to      |
|-------------|--------------------------------|------------------|-------------------|
| Admin       | admin@urbanmind.com            | admin123         | /admin            |
| Citizen     | citizen@urbanmind.com          | citizen123       | /citizen          |
| Maintenance | maintenance@urbanmind.com      | maintenance123   | /maintenance      |
| Citizen 2   | carol@example.com              | carol123         | /citizen          |

---

## Registering a New Account

1. Go to http://localhost:3000/auth/register
2. Fill in **Full name**, **Email**, **Password** (min 6 chars), **Role**
3. Click **Create account**
4. You are immediately redirected to your dashboard — no extra steps

The registration endpoint `POST /api/auth/register` accepts:
```json
{
  "name": "Jane Smith",
  "email": "jane@example.com",
  "password": "mypassword",
  "role": "citizen"
}
```

And returns:
```json
{
  "access_token": "eyJ...",
  "token_type": "bearer",
  "user": { "id": "...", "name": "Jane Smith", "email": "jane@example.com", "role": "citizen", ... }
}
```

---

## Troubleshooting

**"incorrect password" even after registering**
Your old `bcrypt` was `>= 4.1`. Run: `pip install bcrypt==4.0.1` then re-seed.

**CORS error in browser console**
Backend must be running on port 8000. Check `.env.local` has `NEXT_PUBLIC_API_URL=http://localhost:8000/api`.

**"relation users does not exist"**
You haven't run seed: `cd backend && python scripts/seed.py`

**Stuck on loading spinner after login**
Open DevTools → Application → Local Storage → clear `um_token` and `um_user`, then refresh.

**422 Unprocessable Entity on register**
Check the JSON body. Required fields: `name`, `email`, `password`. Password must be ≥ 6 characters.

---

## API Quick Test (curl)

```bash
# Register
curl -X POST http://localhost:8000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"name":"Test User","email":"test@test.com","password":"test1234","role":"citizen"}'

# Login
curl -X POST http://localhost:8000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"test@test.com","password":"test1234"}'

# Get current user (replace TOKEN with access_token from login response)
curl http://localhost:8000/api/auth/me \
  -H "Authorization: Bearer TOKEN"
```
