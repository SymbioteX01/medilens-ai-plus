# MediLens AI+ Architecture

## High-Level System Flow

1. **Client (React + Vite + Tailwind + Framer Motion)**:
   - Renders landing page, auth flows, 13-language UI (including `dir="rtl"` for Urdu), report upload, interactive measurement inspection, Explain Anything modal, multilingual chat, and Recharts progress trends.
   - Communicates exclusively over HTTPS with the FastAPI backend using Bearer JWT tokens.
2. **Backend API (FastAPI)**:
   - Verifies JWTs against Supabase Auth (via `SUPABASE_JWT_SECRET` or JWKS) or local test JWTs when `AUTH_PROVIDER=local`.
   - Enforces user ownership (`user_id == current_user.id`) on every query and streams private report files through `/api/reports/{id}/file` (never exposing public storage URLs).
3. **Document Processing & Medical Extraction**:
   - Validates extension, size (`<= 10 MB`), and file magic bytes.
   - Extracts text from digital PDFs via PyMuPDF; falls back to page rendering + RapidOCR for scanned PDFs and image uploads.
   - Reconstructs horizontal table lines and extracts `test_name`, `measured_value_raw`, `measured_value_num`, `unit`, `reference_range_raw`, `abnormality_flag` (evaluated strictly against the uploaded report's printed reference range), and confidence scores.
4. **Medical Knowledge & Context-Aware AI Engine**:
   - Retrieves curated reference metadata (`knowledge_base.py`, citing MedlinePlus/NIH) for extracted tests.
   - Invokes the configured LLM (`gemini` or `openai_compatible`) with strict non-diagnostic, non-prescriptive prompts and target-language rendering instructions.
   - Returns HTTP `503` if no API key is configured rather than fabricating AI answers.
5. **Relational Persistence & Private Storage**:
   - Supabase PostgreSQL stores `profiles`, `language_preferences`, `reports`, `extracted_measurements`, `report_explanations`, `conversations`, and `messages` with Row Level Security enabled on every table.
   - Supabase Storage (`medical-reports`, private bucket) stores uploaded report binaries under `{user_id}/{report_id}.{ext}`.
