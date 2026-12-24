# MediLens AI+ REST API Reference

Base URL: `/api`

All authenticated routes require `Authorization: Bearer <access_token>`. Standard FastAPI JSON error responses follow `{ "detail": "<message>" }`, including `401` (invalid/expired token), `404` (resource not found or not owned by the caller), `409` (duplicate report upload), `422` (validation or unsupported file/language), `429` (hourly AI/upload rate limit exceeded), and `503` (LLM provider not configured).

## Health
- `GET /api/health` — Returns service, database, OCR readiness, supported language count (`13`), and LLM configuration status.

```bash
curl -s http://localhost:8000/api/health
```

```json
{
  "status": "ok",
  "app_name": "MediLens AI+",
  "auth_provider": "local",
  "database_connected": true,
  "ocr_ready": true,
  "llm_configured": true,
  "llm_provider": "gemini",
  "supported_languages_count": 13
}
```

## Authentication (`/api/auth`)
- `POST /api/auth/register` — Register user (`full_name`, `email`, `password`, `preferred_language`).
- `POST /api/auth/login` — Authenticate and receive Bearer `access_token` and `refresh_token`.
- `POST /api/auth/refresh` — Exchange `refresh_token` for a fresh session token pair.
- `POST /api/auth/logout` — Terminate session.
- `POST /api/auth/forgot-password` — Trigger password recovery flow.
- `POST /api/auth/reset-password` — Update password using recovery token.

```bash
curl -X POST http://localhost:8000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"demo@example.com","password":"your-password"}'
```

## Profile & Language (`/api/profile`, Bearer Token Required)
- `GET /api/profile/me` — Fetch authenticated user profile.
- `PATCH /api/profile/me` — Update `full_name` and/or `preferred_language`.
- `PATCH /api/profile/language` — Persist preferred language (`en`, `hi`, `mr`, `bn`, `gu`, `kn`, `ml`, `or`, `pa`, `ta`, `te`, `ur`, `as`) and `onboarding_completed`.
- `DELETE /api/profile/me` — Permanently delete user account, files, reports, and chats.

## Medical Reports (`/api/reports`, Bearer Token Required)
- `GET /api/reports` — List reports owned by current user.
- `POST /api/reports/upload` — Multipart upload (`file`, optional `title`, optional `report_date`). Validates magic bytes and file size (`<= 10 MB`), extracts digital PDF or bounded RapidOCR text, classifies clinical sections and lab measurements, and saves privately.
- `GET /api/reports/{report_id}?language=mr` — Get report details, measurements, clinical sections, OCR confidence, and cached explanation.
- `PATCH /api/reports/{report_id}/fields` — Verify or user-correct extracted `measurements`, `sections`, and/or `report_date` while preserving verbatim `original_text`, recomputing overall confidence, and clearing stale cached explanations.
- `GET /api/reports/{report_id}/file` — Stream private original PDF/image bytes to owner only.
- `POST /api/reports/{report_id}/explain` — Generate & cache context-aware plain-language explanation in target `language`.
- `POST /api/reports/{report_id}/explain-term` — Explain Anything 6-part breakdown for a selected medical term.
- `GET /api/reports/{report_id}/export-pdf?language=en` — Download ReportLab PDF summary.
- `POST /api/reports/compare` — Compare 2+ owned reports (matching canonical tests with compatible units; separating incompatible ones).
- `DELETE /api/reports/{report_id}` — Permanently delete report and private file.

```bash
# Upload a medical report (PDF, JPG, JPEG, PNG)
curl -X POST http://localhost:8000/api/reports/upload \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -F "file=@sample-cbc-report.pdf" \
  -F "title=Annual CBC Panel"

# Generate an explanation in Hindi
curl -X POST http://localhost:8000/api/reports/$REPORT_ID/explain \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"language":"hi"}'

# Verify or correct an extracted field
curl -X PATCH http://localhost:8000/api/reports/$REPORT_ID/fields \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"report_date":"2025-01-18","sections":[],"measurements":[{"id":"$MEASUREMENT_ID","measured_value_raw":"13.8","unit":"g/dL","confirm_verified":true}]}'
```

## Multilingual AI Assistant (`/api/chat`, Bearer Token Required)
- `GET /api/chat/conversations` — List saved conversations.
- `GET /api/chat/conversations/{conversation_id}` — Get messages in a conversation.
- `POST /api/chat/message` — Send a question (`message`, `language`, optional `report_id`, optional `conversation_id`). Includes emergency symptom detection and optional longitudinal Health Companion context.
- `DELETE /api/chat/conversations/{conversation_id}` — Delete a conversation.

```bash
curl -X POST http://localhost:8000/api/chat/message \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"message":"What does mild antral gastritis mean?","language":"en","report_id":"$REPORT_ID"}'
```

## Health Trend Intelligence (`/api/trends`, Bearer Token Required)
- `GET /api/trends/timeline` — Chronological timeline of the authenticated user's reports with inferred report types, extracted biomarker counts, available trend comparisons, extraction status, and insufficient-data metadata.
- `GET /api/trends/biomarkers` — List all observed biomarkers across the user's reports with units seen, observation counts, and compatibility flags.
- `GET /api/trends/biomarkers/{canonical_name}` — Historical observations for a biomarker, ordered chronologically, preserving original values/units/reference ranges, applying only explicit validated unit conversions when compatible, and surfacing consistent reference bands only when lab limits agree.
- `POST /api/trends/compare` — Compare two authorized reports (`report_id_a`, `report_id_b`) chronologically, computing absolute and valid percentage differences for unit-compatible biomarkers while marking incompatible units or non-numeric results as unavailable.
- `POST /api/trends/explain` — Generate a structured, strictly grounded AI educational trend explanation (`language`, optional `canonical_name`, optional `report_ids`), excluding unverified/low-confidence observations from confident trend interpretation and returning an honest insufficient-evidence state when fewer than 2 verified compatible observations exist.

```bash
curl -X POST http://localhost:8000/api/trends/compare \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"report_id_a":"$OLDER_REPORT_ID","report_id_b":"$NEWER_REPORT_ID"}'
```

## Conversational Voice Agent (`/api/voice`, Bearer Token Required)
- `GET /api/voice/capabilities` — Report Gemini Live availability, fallback availability, and supported language metadata.
- `GET /api/voice/health-history/context` — Retrieve compact, authorized longitudinal health-history summary metrics for Personal Health Companion mode.
- `POST /api/voice/sessions` — Issue a short-lived opaque voice session token scoped to the authenticated user, `assistant_mode` (`report_assistant` or `health_companion`), and optional owned report (when in `report_assistant` mode).
- `WebSocket /api/voice/live?session_token=...` — Bidirectional audio/transcript bridge to Gemini Live (`gemini-3.1-flash-live-preview`), returning supporting `evidence_references` in `turn_complete` frames for Health Companion mode.

```bash
curl -X POST http://localhost:8000/api/voice/sessions \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"language":"en","assistant_mode":"health_companion"}'
```

## Medical Evidence Explorer (`/api/evidence`, Bearer Token Required)
- `GET /api/evidence/rules` — Return deterministic rules defining all 6 evidence quality classifications (`strong_supporting_evidence`, `limited_supporting_evidence`, `insufficient_evidence`, `conflicting_information`, `unverified`, `source_unavailable`).
- `GET /api/evidence/sources` — Browse and filter the curated NIH/MedlinePlus/NIDDK registry (`q`, `authority_tier`).
- `GET /api/evidence/search` — Search across curated and official external MedlinePlus Health Topics & NCBI PubMed E-utilities adapters (`q`, `authority_tier`, `include_external`, `force_refresh`) with TTL caching and automatic fallback.
- `GET /api/evidence/sources/{source_id}` — Fetch full normalized source metadata, quality classification, and limitations.
- `GET /api/evidence/reports/{report_id}?language=en` — Map extracted measurements, clinical sections, and cached explanation claims in an owned report to supporting/conflicting sources while preserving raw measurements, units, and uncertainty flags.
- `POST /api/evidence/reports/{report_id}/refresh` — Bypass stale cache and refresh external source lookups for an owned report (rate-limited).
- `GET /api/evidence/claims/{claim_id}?report_id=...` — Inspect an individual mapped claim scoped to an owned report.
- `GET /api/evidence/saved` — List saved evidence references owned by the authenticated user.
- `POST /api/evidence/saved` — Bookmark an institutional reference or claim-source link (`source_id`, `concept`, optional owned `report_id`).
- `DELETE /api/evidence/saved/{evidence_id}` — Remove a saved evidence reference owned by the caller.

```bash
# Search official NIH / MedlinePlus / PubMed evidence
curl -s "http://localhost:8000/api/evidence/search?q=hemoglobin&include_external=true" \
  -H "Authorization: Bearer $ACCESS_TOKEN"

# Inspect claim-to-source mapping for an uploaded report
curl -s "http://localhost:8000/api/evidence/reports/$REPORT_ID?language=en" \
  -H "Authorization: Bearer $ACCESS_TOKEN"

# Save a verified medical reference bookmark
curl -X POST http://localhost:8000/api/evidence/saved \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"source_id":"medlineplus-hb","concept":"hemoglobin","report_id":"$REPORT_ID","evidence_quality":"strong_supporting_evidence"}'

# Delete a saved medical reference bookmark
curl -X DELETE http://localhost:8000/api/evidence/saved/$SAVED_ID \
  -H "Authorization: Bearer $ACCESS_TOKEN"
```
