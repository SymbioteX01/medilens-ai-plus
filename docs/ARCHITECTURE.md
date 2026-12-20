# MediLens AI+ Architecture

## High-Level System Flow

1. **Client (`frontend/` — React, Vite, TypeScript, Tailwind CSS, Framer Motion, Recharts)**:
   - Responsive healthcare UI built around a unified `AppShell` (desktop sidebar, compact mobile drawer, header language switcher, notifications, and profile menu) with shared design primitives (`Primitives.tsx`, `EvidenceCard.tsx`).
   - Full localization across 13 Indian and regional languages (`LanguageContext`) with automatic `dir="rtl"` layout mirroring for Urdu while preserving numeric measurements and clinical units.
   - Communicates exclusively over HTTPS/WSS with the FastAPI backend using Bearer JWT tokens via `apiClient.ts` (`getWebSocketBaseUrl()` handles direct WebSocket connections).

2. **Backend API & Security (`backend/app/api/`, `backend/app/core/`)**:
   - Verifies JWTs against Supabase Auth (via `SUPABASE_JWT_SECRET` or JWKS) or local HS256 test JWTs when `AUTH_PROVIDER=local`.
   - Enforces strict user ownership (`user_id == current_user.id`) on every report, trend, conversation, and voice session query, and streams private report files through `/api/reports/{id}/file` without exposing public storage URLs.
   - Protects compute-heavy endpoints using an in-memory `SlidingWindowRateLimiter` (`app/core/rate_limit.py`).

3. **Document Processing & Clinical Extraction (`document_processor.py`, `image_preprocessor.py`, `medical_extractor.py`)**:
   - Validates file extension, MIME normalization (including mobile/Android browser variants), file size (`<= 10 MB`), PDF page limits (`MAX_PDF_PAGES = 20`), and magic bytes (`PDF`, `JPEG`, `PNG`).
   - Extracts selectable text from digital PDFs via PyMuPDF; renders scanned PDF pages or photographed images and preprocesses them for OCR.
   - Runs RapidOCR with bounded ONNX threads and detector/input dimension caps (`intra_op_num_threads=1`, `inter_op_num_threads=1`, `det_limit_side_len=1088`, `max_side_len=1440`, `rec_batch_num=1`) plus explicit garbage collection between pages so OCR executes reliably inside memory-constrained containers.
   - Reconstructs horizontal table rows and classifies both quantitative lab reports and qualitative clinical reports (e.g., endoscopy, imaging, discharge summaries), extracting `test_name`, `measured_value_raw`, `measured_value_num`, `unit`, `reference_range_raw`, `abnormality_flag` (evaluated against the report's printed reference range), clinical sections/findings, and OCR confidence scores with user verify/correct persistence.

4. **Medical Knowledge, Health Companion & Trend Intelligence (`ai_engine.py`, `knowledge_base.py`, `chat_service.py`, `health_history_service.py`, `trend_service.py`)**:
   - Retrieves curated MedlinePlus/NIH reference summaries from `MEDICAL_KNOWLEDGE_STORE` (`knowledge_base.py`) to ground report explanations and term breakdowns.
   - Invokes the configured LLM (`gemini` or `openai_compatible`) with non-diagnostic, non-prescriptive medical safety guardrails and target-language rendering instructions; returns HTTP `503` when no API key is configured rather than fabricating responses.
   - **Health Companion (`health_history_service.py`, `chat_service.py`)**: Builds compact summaries across the user's authorized report history, flags urgent symptom keywords, and attaches supporting `evidence_references` linked to source reports.
   - **Health Trend Intelligence (`trend_service.py`)**: Normalizes exact 1:1 unit notations (`UNIT_EQUIVALENCE_MAP`), applies only explicit validated unit conversions, displays shared reference bands only when report limits match, separates verified vs. low-confidence/unverified observations, and refuses to fabricate missing trends.

5. **Medical Evidence Explorer (`evidence_registry.py`, `evidence_sources.py`, `evidence_assessment.py`, `evidence_quality.py`, `evidence_mapper.py`, `/api/evidence/*`)**:
   - **Authoritative Source Registry (`evidence_registry.py`)**: Wraps `knowledge_base.py` without duplicating clinical copy (`22` deduplicated institutional records), validates URLs against approved government/institutional HTTPS domains (`medlineplus.gov`, `nih.gov`, `ncbi.nlm.nih.gov`, `niddk.nih.gov`, `cdc.gov`, `who.int`, `nhs.uk`, `icmr.gov.in`, `mohfw.gov.in`), and leaves unverified publication/review dates `None`.
   - **External Retrieval & TTL Cache (`evidence_sources.py`, `evidence_cache.py`)**: Queries official MedlinePlus Health Topics Web Service XML and NCBI E-utilities PubMed JSON using sanitized clinical concepts (zero PHI leakage), normalizes/deduplicates citations, caches results cleanly, and degrades gracefully to stale cache or curated NIH/MedlinePlus monographs on timeout/rate-limit/HTTP errors.
   - **Semantic Mapping & Deterministic Quality Grading (`evidence_assessment.py`, `evidence_mapper.py`, `evidence_quality.py`)**: Separates original report values/ranges, AI explanations, external references, and uncertain OCR items; evaluates multi-token semantic overlap and source conflicts; and assigns one of 6 inspectable quality labels without fabricated percentages.
   - **PDF & UI Integration (`pdf_export.py`, `EvidenceExplorerPage.tsx`, `ReportEvidenceSection.tsx`, `AssistantPage.tsx`)**: Renders claim-to-source mappings, saved bookmarks (`SavedEvidenceReference`), ReportLab evidence tables, and full 13-language / Urdu RTL support.

6. **Conversational Voice Agent (`voice_service.py`, `/api/voice/*`, `useVoiceAgent.ts`)**:
   - Issues short-lived opaque voice session tokens via `POST /api/voice/sessions` scoped to `user_id`, `assistant_mode` (`report_assistant` or `health_companion`), and optional `report_id`.
   - `WebSocket /api/voice/live` bridges `16 kHz` microphone PCM frames to Gemini Live and streams `24 kHz` audio responses, live transcripts, interruptions, and Health Companion `evidence_references`.
   - When Gemini Live is unavailable, `useVoiceAgent` falls back cleanly to browser `SpeechRecognition` -> `POST /api/chat/message` -> `speechSynthesis`.

7. **Relational Persistence & Private Storage (`backend/app/db/`, `supabase/migrations/`)**:
   - PostgreSQL stores `profiles`, `language_preferences`, `reports`, `extracted_measurements`, `report_explanations`, `conversations`, `messages`, and `saved_evidence_references` with Row Level Security (RLS) policies on every table (plus local SQLite + filesystem fallback for `AUTH_PROVIDER=local` development and testing).
   - Private Supabase Storage (`medical-reports` bucket) stores uploaded report binaries under `{user_id}/{report_id}.{ext}`.
