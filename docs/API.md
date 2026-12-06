# MediLens AI+ REST API Reference

Base URL: `/api`

## Health
- `GET /api/health` — Returns service, database, OCR, and LLM configuration status.

## Authentication (`/api/auth`)
- `POST /api/auth/register` — Register user (`full_name`, `email`, `password`, `preferred_language`).
- `POST /api/auth/login` — Authenticate and receive Bearer `access_token`.
- `POST /api/auth/logout` — Terminate session.
- `POST /api/auth/forgot-password` — Trigger password recovery flow.
- `POST /api/auth/reset-password` — Update password using recovery token.

## Profile & Language (`/api/profile`, Bearer Token Required)
- `GET /api/profile/me` — Fetch authenticated user profile.
- `PATCH /api/profile/me` — Update `full_name` and/or `preferred_language`.
- `PATCH /api/profile/language` — Persist preferred language and `onboarding_completed`.
- `DELETE /api/profile/me` — Permanently delete user account, files, reports, and chats.

## Medical Reports (`/api/reports`, Bearer Token Required)
- `GET /api/reports` — List reports owned by current user.
- `POST /api/reports/upload` — Multipart upload (`file`, optional `title`, optional `report_date`). Validates, extracts OCR/PDF text, parses measurements, and saves.
- `GET /api/reports/{report_id}?language=mr` — Get report details, measurements, and explanation.
- `GET /api/reports/{report_id}/file` — Stream private original PDF/image bytes to owner only.
- `POST /api/reports/{report_id}/explain` — Generate & cache context-aware explanation in target `language`.
- `POST /api/reports/{report_id}/explain-term` — Explain Anything 6-part explanation for a selected medical term.
- `GET /api/reports/{report_id}/export-pdf?language=en` — Download ReportLab PDF summary.
- `POST /api/reports/compare` — Compare 2+ owned reports (matching canonical tests with compatible units; separating incompatible ones).
- `DELETE /api/reports/{report_id}` — Permanently delete report and private file.

## Multilingual AI Assistant (`/api/chat`, Bearer Token Required)
- `GET /api/chat/conversations` — List saved conversations.
- `GET /api/chat/conversations/{conversation_id}` — Get messages in a conversation.
- `POST /api/chat/message` — Send a question (`message`, `language`, optional `report_id`, optional `conversation_id`). Includes emergency symptom detection.
- `DELETE /api/chat/conversations/{conversation_id}` — Delete a conversation.

## Health Trend Intelligence (`/api/trends`, Bearer Token Required)
- `GET /api/trends/timeline` — Chronological timeline of the authenticated user's reports with inferred report types, extracted biomarker counts, available trend comparisons, extraction status, and insufficient-data metadata.
- `GET /api/trends/biomarkers` — List all observed biomarkers across the user's reports with units seen, observation counts, and compatibility flags.
- `GET /api/trends/biomarkers/{canonical_name}` — Historical observations for a biomarker, ordered chronologically, preserving original values/units/reference ranges, applying only explicit validated unit conversions when compatible, and surfacing consistent reference bands only when lab limits agree.
- `POST /api/trends/compare` — Compare two authorized reports (`report_id_a`, `report_id_b`) chronologically, computing absolute and valid percentage differences for unit-compatible biomarkers while marking incompatible units or non-numeric results as unavailable.
- `POST /api/trends/explain` — Generate a structured, strictly grounded AI educational trend explanation (`language`, optional `canonical_name`, optional `report_ids`), excluding unverified/low-confidence observations from confident trend interpretation and returning an honest insufficient-evidence state when fewer than 2 verified compatible observations exist.

## Conversational Voice Agent (`/api/voice`, Bearer Token Required)
- `GET /api/voice/capabilities` — Report Gemini Live availability, fallback availability, and supported language metadata.
- `GET /api/voice/health-history/context` — Retrieve compact, authorized longitudinal health-history summary metrics for Personal Health Companion mode.
- `POST /api/voice/sessions` — Issue a short-lived opaque voice session token scoped to the authenticated user, `assistant_mode` (`report_assistant` or `health_companion`), and optional owned report (when in `report_assistant` mode).
- `WebSocket /api/voice/live?session_token=...` — Bidirectional audio/transcript bridge to Gemini Live (`gemini-3.1-flash-live-preview`), returning supporting `evidence_references` in `turn_complete` frames for Health Companion mode.
