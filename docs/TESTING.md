# MediLens AI+ Testing Guide

## Backend Automated Tests (`pytest`)
Run from `backend/`:
```bash
.\.venv\Scripts\python.exe -m pytest -v
```
Covers:
- Authentication: registration, password strength, duplicate rejection, invalid login, password recovery + reset, logout, account deletion, unauthenticated 401 rejection.
- Document Processing: digital PDF extraction (PyMuPDF), image OCR extraction (RapidOCR on synthetic PNG), invalid extension/magic-byte rejection, blank unreadable image low-confidence handling, missing reference range uncertainty flagging.
- AI Safety & 13 Languages: HTTP 503 configuration error when LLM API key is missing, Marathi/Hindi/Bengali/Tamil/Telugu/Gujarati/Urdu prompt grounding, Explain Anything 6-part output, mixed-language chat, emergency symptom detection (`112 / 108` triage).
- Comparison & PDF Export: unit-safe matching (`g/dL` vs incompatible `10^3/µL`), ReportLab PDF export validation.
- Security Isolation: cross-user access blocked across reports, file downloads, explanations, PDF export, chat conversations, and deletions.

## Frontend Automated Tests (`vitest`) & Build
Run from `frontend/`:
```bash
npm test
npm run build
```
Covers:
- Completeness & non-emptiness of all translation keys across all 13 Indian languages.
- Urdu `dir="rtl"` and `lang="ur"` verification.
- Landing page rendering and interactive language switching.
