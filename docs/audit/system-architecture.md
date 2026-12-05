# MediLens AI+ — System Architecture & Dependency Map

**Audit Date:** 2026-12-05  
**Production Frontend:** `https://arya-hazel-tau.vercel.app/`  
**Production Backend:** `https://medilens-ai-backend-sgpo.onrender.com`  
**Repository:** `https://github.com/SymbioteX01/medilens-ai-plus`

---

## 1. End-to-End Dependency Map

```text
+-------------------------------------------------------------------+
| React 18 + Vite SPA (Vercel: https://arya-hazel-tau.vercel.app)   |
| - Pages: Landing, Login, Register, Forgot/Reset Password,         |
|   OnboardingLanguage, Dashboard, Upload, ReportDetail, Assistant, |
|   Progress, Profile, LegalPrivacy                                 |
| - Contexts: LanguageContext (13 locales + Urdu RTL), AuthContext  |
| - HTTP Client: apiClient.ts (Bearer JWT + auto refresh + timeout) |
+---------------------------------+---------------------------------+
                                  | HTTPS REST + CORS
                                  v
+-------------------------------------------------------------------+
| FastAPI Backend (Render Docker: medilens-ai-backend-sgpo)         |
| - Routes: /api/health, /api/auth/*, /api/profile/*,               |
|           /api/reports/*, /api/chat/*                             |
| - Security: PyJWT/JWKS + Auth introspection, SlidingWindowRateLim |
| - Document Pipeline: PyMuPDF + RapidOCR + MedicalExtractor        |
| - Knowledge & AI: KnowledgeBase (MedlinePlus/NIH) + AIEngine      |
| - Export: ReportLab PDF generator                                 |
+----+-----------------------+-----------------------+--------------+
     |                       |                       |
     v                       v                       v
+---------------+   +------------------+   +------------------------+
| Supabase Auth |   | Supabase         |   | Google Gemini API      |
| & Storage     |   | PostgreSQL       |   | (gemini-2.5-flash)     |
| - /auth/v1/*  |   | (Session Pooler) |   | - Context explanations |
| - Built-in    |   | - 7 tables + RLS |   | - Explain Anything     |
|   email       |   | - SQLAlchemy +   |   | - Multilingual Q&A     |
| - Private     |   |   psycopg v3     |   | - Trend summaries      |
|   bucket      |   +------------------+   +------------------------+
+---------------+
```

---

## 2. Frontend Architecture (`frontend/src/`)
- **Routing (`App.tsx`)**: Public routes (`/`, `/login`, `/register`, `/forgot-password`, `/reset-password`, `/privacy`) and `ProtectedRoute`-guarded routes (`/onboarding/language`, `/dashboard`, `/reports/upload`, `/reports/:reportId`, `/assistant`, `/progress`, `/profile`), lazy-loaded with React `Suspense`.
- **State Synchronization**:
  - `LanguageContext` manages active `LanguageCode` across all 13 Indian languages, sets `<html lang>` and `dir="rtl"` for Urdu (`ur`), and persists locally (`localStorage`) + remotely via `PATCH /api/profile/language` when authenticated.
  - `AuthContext` manages user profile state, parses Supabase `#access_token=...` verification fragments on mount, refreshes expired access tokens transparently via `apiClient.ts` + `POST /api/auth/refresh`, and syncs sign-out across browser tabs via `storage` events.

---

## 3. Backend Architecture (`backend/app/`)
- **Entry & Middleware (`main.py`)**: FastAPI app with `CORSMiddleware` configured from `CORS_ORIGINS` and `Base.metadata.create_all` startup lifespan hook.
- **Auth & Profile (`auth_service.py`, `security.py`, `routes/auth.py`, `routes/profile.py`)**: Proxies registration, login, token refresh, server-side logout, email recovery, password update, and account deletion to Supabase Auth (`/auth/v1/*`) while synchronizing `profiles` and `language_preferences` in PostgreSQL.
- **Document & AI Pipeline (`document_processor.py`, `medical_extractor.py`, `knowledge_base.py`, `ai_engine.py`, `comparison_service.py`, `pdf_export.py`)**:
  - Validates uploads (`.pdf`, `.jpg`, `.jpeg`, `.png`, max 10 MB, magic bytes).
  - Prevents identical duplicate uploads per user (`409 Conflict`).
  - Extracts text via PyMuPDF (digital PDFs) or PyMuPDF rendering + RapidOCR ONNX Runtime (scanned PDFs & images).
  - Parses measurements, Indian lakh numbers (`1,50,000`), two-sided (`12.0 - 15.5`) and one-sided (`< 200`, `> 40`) reference ranges, abnormality flags, and confidence scores.
  - Grounds Gemini prompts in MedlinePlus/NIH metadata and strictly isolates cross-report comparisons by canonical test + compatible unit.

---

## 4. Database & Storage (`supabase/migrations/001_initial_schema.sql`)
- **Tables**: `profiles`, `language_preferences`, `reports`, `extracted_measurements`, `report_explanations`, `conversations`, `messages`.
- **Storage**: Private `medical-reports` bucket with folder-scoped RLS (`storage.foldername(name)[1] = auth.uid()::text`) accessed exclusively via backend `GET /api/reports/{id}/file`.
