# MediLens AI+ Deployment Guide (Zero-Cost / Competition Tier)

## 1. Supabase Setup (Database, Auth & Private Storage)
1. Create a free Supabase project at https://supabase.com.
2. Open **SQL Editor** and run `supabase/migrations/001_initial_schema.sql`.
3. In **Authentication → URL Configuration**, set Site URL to your Vercel frontend URL and add `https://your-app.vercel.app/reset-password` to Redirect URLs.
4. Collect from **Project Settings → API & Database**:
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `SUPABASE_JWT_SECRET`
   - `DATABASE_URL` (PostgreSQL Session/Transaction pooler URI using `postgresql+psycopg://...`)

## 2. Backend Deployment (Render / Hugging Face Spaces / Railway)
1. Deploy `backend/Dockerfile` (e.g. via `render.yaml` on Render Free Web Service).
2. Configure environment variables:
   - `APP_ENV=production`
   - `AUTH_PROVIDER=supabase`
   - `STORAGE_BACKEND=supabase`
   - `SUPABASE_STORAGE_BUCKET=medical-reports`
   - `LLM_PROVIDER=gemini`
   - `GEMINI_API_KEY=<your-key>`
   - `CORS_ORIGINS=https://your-app.vercel.app`
   - `FRONTEND_URL=https://your-app.vercel.app`
   - All `SUPABASE_*` and `DATABASE_URL` secrets.
3. Verify `GET https://<backend-url>/api/health` returns `"database_connected": true` and `"llm_configured": true`.

## 3. Frontend Deployment (Vercel)
1. Import the repository on Vercel with **Root Directory** = `frontend`.
2. Set Build Command `npm run build` and Output Directory `dist`.
3. Add Environment Variable:
   - `VITE_API_BASE_URL=https://<backend-url>`
4. Deploy (`vercel.json` handles React Router SPA rewrites automatically).
