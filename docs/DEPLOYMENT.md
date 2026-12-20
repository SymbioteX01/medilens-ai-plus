# MediLens AI+ Deployment Guide (Zero-Cost / Competition Tier)

## 1. Supabase Setup (Database, Auth & Private Storage)
1. Create a free Supabase project at https://supabase.com.
2. Open **SQL Editor** and run the additive migrations in order:
   - `supabase/migrations/001_initial_schema.sql`
   - `supabase/migrations/002_scanned_medical_reports.sql`
   - `supabase/migrations/003_medical_evidence_explorer.sql` (adds `saved_evidence_references` table + RLS `auth.uid() = user_id` without modifying existing tables)
3. In **Authentication → URL Configuration**, set **Site URL** to `https://arya-hazel-tau.vercel.app` and add `https://arya-hazel-tau.vercel.app/reset-password` to **Redirect URLs**. This exact URL is required by the frontend password-reset flow; if it is missing, Supabase falls back to the Site URL and the recovery link lands on the homepage.
4. Collect from **Project Settings → API Keys & Database**:
   - `SUPABASE_URL`
   - `SUPABASE_PUBLISHABLE_KEY` (`sb_publishable_...`) — or legacy `SUPABASE_ANON_KEY`
   - `SUPABASE_SECRET_KEY` (`sb_secret_...`) — or legacy `SUPABASE_SERVICE_ROLE_KEY`
   - `SUPABASE_JWT_SECRET` (optional if your project uses asymmetric JWKS or Auth introspection; only needed for local HS256 JWT validation)
   - `DATABASE_URL` (PostgreSQL Session pooler URI)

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
   - `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, and `DATABASE_URL` (legacy `SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY` / `SUPABASE_JWT_SECRET` also remain supported).
   - Optional Evidence Explorer overrides (all have safe built-in defaults): `EVIDENCE_EXTERNAL_SOURCES_ENABLED=true`, `EVIDENCE_REQUEST_TIMEOUT_SECONDS=6.0`, `EVIDENCE_CACHE_TTL_SECONDS=3600`, `RATE_LIMIT_EVIDENCE_PER_HOUR=120`.
3. Verify `GET https://<backend-url>/api/health` returns `"database_connected": true` and `"llm_configured": true`.

## 3. Frontend Deployment (Vercel)
1. Import the repository on Vercel with **Root Directory** = `frontend`.
2. Set Build Command `npm run build` and Output Directory `dist`.
3. Add Environment Variables:
   - `VITE_API_BASE_URL=https://<backend-url>`
   - `VITE_SUPABASE_URL=https://<project-ref>.supabase.co`
   - `VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...` (or legacy `VITE_SUPABASE_ANON_KEY`)
4. Deploy (`vercel.json` handles React Router SPA rewrites automatically).
