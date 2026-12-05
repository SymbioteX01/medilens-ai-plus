# MediLens AI+ — Feature Test Matrix

All tests executed on **2026-12-05** using synthetic `DEMO DATA` only (zero real patient records).

| Feature | Expected result | Actual result | Status |
|---|---|---|---|
| Production Backend Health (`/api/health`) | Returns `200 OK` with DB, OCR, Gemini, and 13 languages ready | `GET https://medilens-ai-backend-sgpo.onrender.com/api/health` returned `200 OK` (`database_connected: true`, `ocr_ready: true`, `llm_configured: true`, `supported_languages_count: 13`) | PASS |
| Production CORS Preflight | Allows `https://arya-hazel-tau.vercel.app` with credentials | `OPTIONS /api/auth/login` returned `200 OK` with `access-control-allow-origin: https://arya-hazel-tau.vercel.app` | PASS |
| Production Frontend & SPA Routing | Public URL and deep routes (`/login`, `/reset-password`, `/dashboard`) return `200 OK` | All tested Vercel routes returned `200 OK`; bundle references `medilens-ai-backend-sgpo.onrender.com` | PASS |
| Production Unauthenticated Guard | `GET /api/reports` without token returns `401` | Live `GET https://medilens-ai-backend-sgpo.onrender.com/api/reports` returned `401` | PASS |
| User Registration & Password Validation | Valid signup succeeds; weak password (`422`) and duplicate email (`409`) rejected | Verified in `backend/tests/test_auth.py::test_registration_login_and_invalid_credentials` | PASS |
| Email Verification Signup Handling | Supabase signup without `access_token` returns `requires_email_verification: true` and renders verification UI | Verified in `test_supabase_email_confirmation_registration_and_unconfirmed_login` (mocked Supabase HTTP) and `App.test.tsx` (`fetch` spy) | PASS |
| Login & Unconfirmed Email Error | Valid login returns Bearer JWT; invalid credentials return `401`; unconfirmed email returns `403` | Verified in `backend/tests/test_auth.py` | PASS |
| Token Refresh (`/api/auth/refresh`) | Valid refresh token issues new `access_token` | Verified in `test_protected_routes_and_password_recovery_and_account_delete` | PASS |
| Forgot & Reset Password (Hash + Token) | Recovery link `#access_token=` parsed on `/reset-password`; reset updates password and rejects old password | Verified in `App.test.tsx` (hash parsing) and `test_auth.py` (local JWT recovery flow) | PASS |
| Logout & Account Deletion | Logout returns `200`; `DELETE /api/profile/me` deletes user and revokes access (`401`) | Verified in `test_auth.py` | PASS |
| 13-Language Completeness & Urdu RTL | All 13 locales have identical non-empty keys; Urdu switches `<html lang="ur" dir="rtl">` | Verified in `frontend/src/i18n/i18n.test.ts` (3/3 passed) and `frontend/src/App.test.tsx` | PASS |
| Digital PDF Extraction (PyMuPDF) | Extracts exact values, units, report date, and evaluates against report range | Verified in `test_valid_pdf_extraction_and_reference_ranges` | PASS |
| Image OCR Extraction (RapidOCR) | Reads synthetic lab PNG and handles blank/unreadable image with `low_confidence` | Verified in `test_valid_png_ocr_extraction` and `test_invalid_files_and_unreadable_blank_image` | PASS |
| Indian Lakh Numbers & One-Sided Ranges | Parses `1,50,000`, `< 200`, `> 40` accurately without silent unit corruption | Verified in `test_indian_lakh_numbers_one_sided_ranges_and_duplicate_upload` | PASS |
| Invalid, Oversized & Duplicate Uploads | Rejects `.txt` / spoofed magic bytes (`400`), `> 10 MB` (`413`), and duplicate report (`409`) | Verified in `test_document_processing.py` | PASS |
| Missing LLM Key Configuration Guard | Returns explicit `503` instead of faking AI output when API key is missing | Verified in `test_missing_llm_api_key_returns_configuration_error` | PASS |
| Multilingual Explanations & Explain Anything | Generates grounded explanations across `mr`, `hi`, `bn`, `ta`, `te`, `gu`, `ur` and 6-part term modal | Verified in `test_multilingual_explanations_explain_anything_and_language_switch` (`FakeGroundedLLM`) | PASS |
| Multilingual Chat & Emergency Triage | Accepts mixed-language queries; flags chest pain/breathing emergencies (`112 / 108`) | Verified in `test_chat_grounding_mixed_language_and_emergency_safety` (`FakeGroundedLLM`) | PASS |
| Multi-Report Comparison & PDF Export | Matches compatible units (`g/dL`), separates incompatible ones, exports valid `%PDF` | Verified in `test_report_comparison_separates_incompatible_units_and_exports_pdf` | PASS |
| Cross-User Security Isolation | User B blocked (`404`) from viewing, downloading, explaining, exporting, chatting, or deleting User A's data | Verified in `test_user_data_isolation_across_reports_files_and_chats` | PASS |
| Frontend TypeScript & Production Build | `tsc --noEmit` and `tsc -b && vite build` succeed with zero errors | Executed `npm run lint` and `npm run build` (`dist/` built in 41.28s, exit code 0) | PASS |
| Live E2E Authenticated Flow w/ Real Inbox & Live Gemini | Live signup email click, live Supabase storage download, and live Gemini responses on production URLs | Not executed because updated fixes are uncommitted/undeployed per Rules 12–13 and require a real test inbox + deployment approval | BLOCKED |
