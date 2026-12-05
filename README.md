# MediLens AI+

**Medical Intelligence Without Language Barriers.**  
*Understand your medical report, not just its words.*

Built for **Techfest 2026–27 SparkX National AI Challenge (Senior Category — Generative AI Track, Theme S2: HealGen — Accessible Healthcare & Diagnostics)**.

---

## Core Capabilities

- **13 Indian Languages + Native Scripts + True Urdu RTL**: English, Hindi, Marathi, Bengali, Gujarati, Kannada, Malayalam, Odia, Punjabi, Tamil, Telugu, Urdu (`dir="rtl"`), and Assamese.
- **Medical Document Intelligence**: Validates PDF, JPG, JPEG, and PNG uploads (magic-byte + size limits), extracts text via PyMuPDF and RapidOCR (with spatial table-line reconstruction), and parses structured lab measurements while preserving exact values, units, and each report's printed reference range.
- **Context-Aware Explanation Engine**: Grounds explanations in retrieved medical references (MedlinePlus/NIH metadata) and the user's exact uploaded report without diagnosing or prescribing.
- **Explain Anything**: Tap any extracted medical term to learn what it is, what it does in the body, why doctors measure it, what the uploaded report says, how it compares to the printed range, and what questions to ask a doctor.
- **Multilingual AI Health Assistant**: Conversational Q&A supporting native and mixed-language questions grounded in the selected report, with emergency symptom triage guidance.
- **Conversational Voice Agent**: Real-time bidirectional audio assistant powered by Gemini Live API (`gemini-3.1-flash-live-preview` over authenticated backend WebSocket relay) with instant interruption, pause/resume/replay controls, live transcripts, report grounding, and automatic modular fallback (`Browser SpeechRecognition → Gemini /api/chat/message → Browser speechSynthesis`).
- **Health Progress Intelligence**: Multi-report comparison matching canonical tests only when units are compatible, rendered with Recharts and accessible tables.
- **Downloadable PDF Summary**: Export extracted values, disclaimers, and explanations via ReportLab.

---

## Architecture & Repository Layout

```text
HealGen/
├── frontend/               # React 18 + Vite + TypeScript + Tailwind CSS + Framer Motion + Recharts
├── backend/                # Python 3.12 + FastAPI + SQLAlchemy + PyMuPDF + RapidOCR + ReportLab
├── supabase/migrations/    # PostgreSQL schema + Row Level Security + private Storage policies
├── docs/                   # Architecture, API, Deployment, and Testing documentation
├── .env.example            # Template environment variables (zero secrets committed)
└── render.yaml             # Render backend deployment blueprint
```

---

## Local Setup & Installation

### Prerequisites
- Node.js 20+ and npm
- Python 3.12+

### 1. Environment Variables
Copy `.env.example` to `backend/.env` and `frontend/.env` and fill in your credentials (`GEMINI_API_KEY`, `SUPABASE_*`, `DATABASE_URL`). Never commit `.env` files.

### 2. Database Setup (Supabase PostgreSQL)
Run `supabase/migrations/001_initial_schema.sql` inside your Supabase SQL Editor to create all 7 tables (`profiles`, `language_preferences`, `reports`, `extracted_measurements`, `report_explanations`, `conversations`, `messages`), enable Row Level Security, and provision the private `medical-reports` Storage bucket.

### 3. Backend Setup
```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS/Linux:
# source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

### 4. Frontend Setup
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`.

---

## Running Automated Tests

### Backend (`pytest`)
```bash
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```

### Frontend (`vitest` & production build)
```bash
cd frontend
npm test
npm run build
```

---

## Cost-Conscious Design (≤ ₹5,000 Competition Budget)
- **Frontend Hosting**: Vercel Hobby / Cloudflare Pages (₹0 free tier)
- **Backend Hosting**: Render Free Web Service / Hugging Face Spaces Docker (₹0 free tier)
- **Database, Auth & Private Storage**: Supabase Free Tier (₹0)
- **OCR & PDF Extraction**: Open-source PyMuPDF + RapidOCR ONNX Runtime (₹0, no external OCR billing)
- **AI Provider**: Google Gemini API Free Tier (`gemini-3.5-flash-lite` for structured explanations/chat; `gemini-3.1-flash-live-preview` for bidirectional Live audio) with per-user sliding-window rate limits (`RATE_LIMIT_UPLOADS_PER_HOUR`, `RATE_LIMIT_AI_PER_HOUR`)

---

## Conversational Voice Agent

### Architecture
1. **Primary Mode (`gemini_live`)**:
   - The frontend requests a short-lived, single-use ephemeral session token from `POST /api/voice/sessions` using standard Bearer authentication. Report and conversation ownership are verified on the server.
   - The browser opens a WebSocket to `/api/voice/live?session_token=...` and streams 16 kHz mono PCM microphone audio.
   - The FastAPI backend connects upstream to Google's Gemini Live API (`BidiGenerateContent` over `wss://`) using the `x-goog-api-key` header (`GEMINI_API_KEY` never leaves the backend) and streams 24 kHz PCM audio + input/output transcriptions back to the browser.
   - Supports live interruption (`interrupt`), pause/resume, replay of the last spoken turn, and automatic reconnection.
2. **Fallback Pipeline (`fallback_pipeline`)**:
   - If Gemini Live is unavailable or disconnected, the client transitions cleanly to Browser `SpeechRecognition` → existing `POST /api/chat/message` (`gemini-3.5-flash-lite`) → Browser `speechSynthesis` (with editable text input when browser speech recognition is unsupported).

### Required Environment Variables
- `GEMINI_API_KEY`: Backend-only Google Gemini API key.
- `GEMINI_MODEL`: REST generation model (`gemini-3.5-flash-lite`).
- `GEMINI_LIVE_MODEL`: Live bidirectional WebSocket model (`gemini-3.1-flash-live-preview`).
- `GEMINI_LIVE_VOICE`: Prebuilt Gemini Live voice name (default `Aoede`).

### Language Support & Provider Limitations
- All 13 MediLens languages are selectable in the Voice Agent (prioritizing English, Hindi, Marathi, and Urdu with full `dir="rtl"` rendering for Urdu).
- Gemini Live native audio handles multilingual speech directly, while **browser fallback** `SpeechRecognition` / `speechSynthesis` quality and voice availability vary by browser and OS (Chromium browsers provide the broadest `en-IN`/`hi-IN`/`mr-IN` support; Firefox/Linux/some mobile browsers may lack regional STT/TTS voices, in which case the text input remains available).
- Free-tier Gemini Live sessions are subject to Google API quota/rate limits and Render free-tier WebSocket idle/sleep limits.

### Voice Privacy
- Microphone audio is streamed transiently in memory and **never persisted to disk, Supabase Storage, or the database**.
- Only finalized text transcripts (without audio bytes) are saved in the user's `conversations` / `messages` history under existing user-isolation rules.
- `GEMINI_API_KEY` and Supabase secrets remain strictly on the backend and are never exposed in client bundles, WebSocket URLs, or error messages.

---

## Known Limitations & Safety Notice
- MediLens AI+ is strictly an **educational health-report understanding tool**—it is not a diagnostic system and does not prescribe medications or dosages.
- Handwritten prescriptions or severely blurred camera photos may yield lower extraction confidence; MediLens flags uncertain rows for user verification rather than guessing.
- ReportLab's built-in Helvetica font falls back to Latin-1 replacement characters in exported PDFs for non-Latin scripts, while the web UI renders all 13 native Indic & Arabic scripts via Noto Sans webfonts.
- Medical explanation quality across regional languages depends on the configured LLM's proficiency in each language and should always be reviewed with a qualified clinician.
