# MediLens AI+ — Security Audit

## 1. Authentication & Secret Hygiene
- **Backend-Only Sensitive Keys**: `SUPABASE_SECRET_KEY`, `SUPABASE_JWT_SECRET`, `DATABASE_URL`, and `GEMINI_API_KEY` exist solely in backend environment configuration ([config.py](file:///c:/Users/Admin/Desktop/HealGen/backend/app/core/config.py)). None are referenced in `frontend/`.
- **Git Hygiene**: `.gitignore` excludes `.env`, `.env.*`, `*.db`, `*.sqlite3`, `local_storage/`, `.venv/`, and `node_modules/`.
- **Password Storage**: In Supabase mode, passwords are managed by Supabase Auth; in local test mode, passwords are hashed with `bcrypt` via `passlib` ([security.py](file:///c:/Users/Admin/Desktop/HealGen/backend/app/core/security.py)).
- **JWT Verification**:
  - Supports asymmetric Supabase tokens (`ES256`/`RS256`) via `{SUPABASE_URL}/auth/v1/.well-known/jwks.json`.
  - Supports `HS256` via `SUPABASE_JWT_SECRET` or authenticated `GET /auth/v1/user` introspection fallback.
  - Server-side `logout_supabase_session` revokes active sessions on sign-out.
- **Supabase Secret Key Headers**: `build_supabase_secret_headers()` sends `apikey` without `Authorization: Bearer` for non-JWT `sb_secret_...` keys to prevent gateway rejection.

---

## 2. Authorization, Ownership & Row Level Security
- **Database RLS (`supabase/migrations/001_initial_schema.sql`)**:
  - RLS is enabled (`ENABLE ROW LEVEL SECURITY`) on all 7 tables (`profiles`, `language_preferences`, `reports`, `extracted_measurements`, `report_explanations`, `conversations`, `messages`) scoped to `auth.uid() = user_id` (or `auth.uid() = id` on `profiles`).
- **Backend Endpoint Enforcement**:
  - Every report, measurement, explanation, PDF export, file stream, comparison, and chat query filters explicitly by `user_id == current_user.id`.
  - Cross-user isolation is verified by [test_security_isolation.py](file:///c:/Users/Admin/Desktop/HealGen/backend/tests/test_security_isolation.py) (returns `404` when User B attempts to read, download, explain, export, chat on, or delete User A's records).
- **Private Document Storage**:
  - Bucket `medical-reports` is private (`public = false`) with folder-scoped RLS (`storage.foldername(name)[1] = auth.uid()::text`).
  - Frontend previews files exclusively through `GET /api/reports/{id}/file` with a Bearer token and creates ephemeral client `Blob` URLs (`URL.createObjectURL`), never exposing direct public storage URLs.

---

## 3. Input Validation, Rate Limiting & Responsible AI Guardrails
- **File Upload Validation**: Extension whitelist (`pdf`, `jpg`, `jpeg`, `png`), non-empty check, 10 MB size cap (`413`), and magic-byte header verification (`%PDF`, JPEG SOI, PNG signature).
- **Rate Limiting**: `SlidingWindowRateLimiter` (`rate_limit.py`) protects upload and AI endpoints against runaway API costs.
- **Medical AI Safety**:
  - Missing LLM API key returns explicit `503` (never faked).
  - System prompts prohibit diagnosis, prescriptions, dosage advice, and fabricated lab values.
  - `detect_emergency_intent()` flags urgent symptom descriptions and injects emergency medical care guidance (`112 / 108` in India).
