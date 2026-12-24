# MediLens AI+ Testing Guide

## Local Test Prerequisites
- Backend tests run isolated against `AUTH_PROVIDER=local` and a temporary SQLite database + local upload storage configured by `backend/tests/conftest.py` (no live Supabase or Gemini API keys required for automated tests).
- Frontend tests run under Vitest + React Testing Library (`jsdom`).

## Backend Automated Tests (`pytest`)
Run from `backend/`:
```bash
.\.venv\Scripts\python.exe -m pytest -v
```

Test suites:
- `test_auth.py` — Registration, password strength, duplicate rejection, login, refresh/logout, password recovery/reset, account deletion, and unauthenticated `401` enforcement.
- `test_security_isolation.py` & `test_uuid_and_cors.py` — Cross-user isolation across reports, downloads, explanations, PDF export, chat conversations, UUID validation, and CORS configuration.
- `test_supabase_keys.py` — Supabase configuration and key format resolution guards.
- `test_document_processing.py` & `test_scanned_and_clinical_reports.py` — Digital PDF extraction (PyMuPDF), bounded RapidOCR on synthetic PNGs and scanned multi-page PDFs, MIME normalization (including mobile variants), magic-byte validation, clinical section classification, verify/correct persistence, and blank/unreadable uncertainty handling.
- `test_ai_safety_and_languages.py` — HTTP `503` error when unconfigured, 13-language prompt grounding, Explain Anything 6-part output, and emergency symptom detection (`112` / `108`).
- `test_comparison_and_export.py` & `test_health_trends.py` — Unit equivalence (`UNIT_EQUIVALENCE_MAP`), explicit validated conversions, incompatible-unit separation, consistent reference bands, verified-only trend interpretation, and ReportLab PDF export.
- `test_health_companion.py` & `test_voice_agent.py` — Longitudinal Health Companion context/evidence references, voice session scoping, and WebSocket relay lifecycle.
- `test_evidence_foundation.py`, `test_evidence_retrieval_and_mapping.py`, & `test_evidence_api.py` — Evidence schemas, domain allowlists, non-fabricated dates, mocked MedlinePlus XML + PubMed JSON retrieval, timeout/DTD/fallback handling, TTL cache & refresh, semantic relevance, conflict detection, claim mapping, PDF evidence section, saved references CRUD, and cross-user isolation.
- `test_utilities.py` — `SlidingWindowRateLimiter` window expiration/bucket isolation and `knowledge_base` monograph retrieval/fallback context formatting.

## Frontend Automated Tests (`vitest`), TypeScript & Build
Run from `frontend/`:
```bash
npm run lint
npm test
npm run build
```

Checks and suites:
- `npm run lint` (`tsc --noEmit`) — Strict TypeScript type-checking across all pages, components, hooks, and i18n dictionaries.
- `npm run build` (`tsc -b && vite build`) — Verifies the production Vite bundle compiles cleanly.
- `i18n.test.ts` & `MultilingualUi.test.tsx` — Key parity and non-emptiness across all 13 languages (`en`, `hi`, `mr`, `bn`, `gu`, `kn`, `ml`, `or`, `pa`, `ta`, `te`, `ur`, `as`) plus Urdu `dir="rtl"` and `lang="ur"` rendering.
- `App.test.tsx`, `LoginPage.test.tsx`, `ResetPasswordPage.test.tsx` — Routing, landing/auth flows, and recovery validation.
- `ScannedReportWorkflow.test.tsx`, `AssistantPage.test.tsx`, `ProgressPage.test.tsx`, `VoiceAgentPanel.test.tsx` — Upload & clinical report detail flows, Health Companion evidence cards, Health Trend Intelligence charts, and Voice Agent UI states.
- `EvidenceExplorerPage.test.tsx` & `ReportEvidenceSection.test.tsx` — Medical Evidence Explorer search, quality/authority filters, modal details, saved references CRUD, fallback alerts, error retry, Urdu RTL, and Report Detail 4-part evidence mapping.

Targeted Evidence Explorer test runs:
```bash
# Backend (from backend/)
.\.venv\Scripts\python.exe -m pytest tests/test_evidence_*.py -v

# Frontend (from frontend/)
npx vitest run src/pages/EvidenceExplorerPage.test.tsx src/components/evidence/ReportEvidenceSection.test.tsx
```
