# UrbanMind — Deployment Guide

## Architecture

```
[Vercel]  ← Frontend (Next.js)
    ↕  HTTPS API calls
[Railway / Render / Fly.io]  ← Backend (FastAPI)
    ↕
[PostgreSQL]  ← Database (Railway, Neon, Supabase, etc.)
```

---

## 1. Deploy Backend (Railway — recommended free tier)

### Steps
1. Push the `backend/` folder to a GitHub repo.
2. Go to [railway.app](https://railway.app) → New Project → Deploy from GitHub.
3. Select your repo. Railway auto-detects Python.
4. Add a **PostgreSQL** plugin from the Railway dashboard.
5. Set these **environment variables** in Railway:

```
DATABASE_URL      = <auto-filled by Railway PostgreSQL plugin>
SECRET_KEY        = <run: python -c "import secrets; print(secrets.token_hex(32))">
ALGORITHM         = HS256
CORS_ORIGINS      = https://your-app.vercel.app
UPLOAD_DIR        = ./uploads
```

6. Railway gives you a URL like `https://urbanmind-api.up.railway.app`.
7. Run the seed script once:
   ```bash
   railway run python scripts/seed.py
   ```

### Alternative: Render
- Create a "Web Service" → connect GitHub repo
- Build command: `pip install -r requirements.txt`
- Start command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- Same env vars as above.

---

## 2. Deploy Frontend (Vercel)

### Steps
1. Push the `frontend/` folder to GitHub.
2. Go to [vercel.com](https://vercel.com) → New Project → Import GitHub repo.
3. Vercel auto-detects Next.js. Use defaults.
4. Set this **environment variable** in Vercel:

```
NEXT_PUBLIC_API_URL = https://your-backend.up.railway.app/api
```

5. Click **Deploy**. You get a URL like `https://urbanmind.vercel.app`.
6. Go back to Railway and update `CORS_ORIGINS` to include your Vercel URL.

### Automatic redeploys
Every push to `main` branch redeploys automatically on both Vercel and Railway.

---

## 3. Local Development

```bash
# Backend
cd backend
cp .env.example .env          # edit DATABASE_URL and SECRET_KEY
pip install -r requirements.txt
python scripts/seed.py
uvicorn app.main:app --reload --port 8000

# Frontend (separate terminal)
cd frontend
cp .env.example .env.local    # NEXT_PUBLIC_API_URL=http://localhost:8000/api
npm install
npm run dev
```

Open http://localhost:3000

### Demo accounts (after seed.py)
| Role        | Email                         | Password       |
|-------------|-------------------------------|----------------|
| Admin       | admin@urbanmind.com           | admin123       |
| Citizen     | citizen@urbanmind.com         | citizen123     |
| Maintenance | maintenance@urbanmind.com     | maintenance123 |

---

## 4. Mobile App (PWA — no rebuild required)

UrbanMind already works on mobile browsers. To make it installable as an app:

### Step 1 — Add web manifest
Create `frontend/public/manifest.json`:
```json
{
  "name": "UrbanMind",
  "short_name": "UrbanMind",
  "description": "Smart city infrastructure reporting",
  "start_url": "/",
  "display": "standalone",
  "background_color": "#f8fafc",
  "theme_color": "#1d6af1",
  "icons": [
    { "src": "/icon-192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "/icon-512.png", "sizes": "512x512", "type": "image/png" }
  ]
}
```

### Step 2 — Add to layout.tsx
```tsx
export const metadata = {
  manifest: "/manifest.json",
  themeColor: "#1d6af1",
  appleWebApp: { capable: true, statusBarStyle: "default" },
};
```

### Step 3 — Add app icons
Place `icon-192.png` and `icon-512.png` in `frontend/public/`.

Users can then tap "Add to Home Screen" in Safari/Chrome to install it.

### React Native (future)
If you want a native app later, the backend API is already REST — you can build
a React Native app that calls the same `/api` endpoints. No backend changes needed.

---

## 5. Image Uploads in Production

FastAPI serves uploaded images from `./uploads` via StaticFiles. In production:
- Set `UPLOAD_DIR` to an absolute path (`/app/uploads`)
- Or use cloud storage (S3, Cloudflare R2) and update the `_save_photo()` function
  in `backend/app/routers/reports.py` to upload there instead.

For Railway/Render with ephemeral filesystems, cloud storage is required for
persistent uploads. Add `boto3` to `requirements.txt` and swap the save logic.
