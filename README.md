<div align="center">

<img src="frontend/public/favicon.svg" alt="MediLens AI+ Logo" width="76" height="76" />

# MediLens AI+

**Medical Intelligence Without Language Barriers**  
*Understand your medical report, not just its words.*

Context-aware multilingual medical report intelligence, OCR biomarker extraction, longitudinal trend comparison, and real-time Gemini Live conversational voice assistance across 13 Indian languages.

[![Live Demo](https://img.shields.io/badge/Live_Demo-arya--hazel--tau.vercel.app-0B625B?style=for-the-badge&logo=vercel&logoColor=white)](https://arya-hazel-tau.vercel.app/)
[![GitHub Repo](https://img.shields.io/badge/GitHub-SymbioteX01%2Fmedilens--ai--plus-0A192F?style=for-the-badge&logo=github&logoColor=white)](https://github.com/SymbioteX01/medilens-ai-plus)
[![Backend API](https://img.shields.io/badge/Backend_Swagger-Render_API_Docs-06B6D4?style=for-the-badge&logo=fastapi&logoColor=white)](https://medilens-ai-backend-sgpo.onrender.com/docs)
[![Health Endpoint](https://img.shields.io/badge/API_Health-%2Fapi%2Fhealth-0A192F?style=for-the-badge&logo=render&logoColor=06B6D4)](https://medilens-ai-backend-sgpo.onrender.com/api/health)

<br />

![React 18](https://img.shields.io/badge/React-18.3-0A192F?style=flat-square&logo=react&logoColor=06B6D4)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-0B625B?style=flat-square&logo=typescript&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.115-0B625B?style=flat-square&logo=fastapi&logoColor=white)
![Python 3.12](https://img.shields.io/badge/Python-3.12-0A192F?style=flat-square&logo=python&logoColor=06B6D4)
![Gemini Live & Flash](https://img.shields.io/badge/Google_Gemini-Live_%2B_3.5_Flash--Lite-06B6D4?style=flat-square&logo=googlegemini&logoColor=0A192F)
![Supabase](https://img.shields.io/badge/Supabase-Auth_%2B_Postgres_%2B_Storage-0B625B?style=flat-square&logo=supabase&logoColor=white)

> **Competition Track:** Built for **Techfest 2026–27 SparkX National AI Challenge (Senior Category — Generative AI Track, Theme S2: HealGen — Accessible Healthcare & Diagnostics)**.

---

[Overview](#project-overview) • [Feature Showcase](#feature-showcase) • [Architecture](#system-architecture) • [Tech Stack](#tech-stack) • [Getting Started](#getting-started) • [API Docs](#api-documentation) • [Safety & Security](#security-and-medical-safety) • [Roadmap](#roadmap)

</div>

---

## Table of Contents

1. [Project Overview](#project-overview)
2. [Feature Showcase](#feature-showcase)
3. [Screenshots & Visuals](#screenshots-and-visuals)
4. [Tech Stack](#tech-stack)
5. [System Architecture](#system-architecture)
6. [Project Structure](#project-structure)
7. [Getting Started](#getting-started)
8. [API Documentation](#api-documentation)
9. [Security & Medical Safety](#security-and-medical-safety)
10. [Roadmap](#roadmap)
11. [Contributing & License](#contributing-and-license)

---

## Project Overview

Diagnostic lab reports are written in dense clinical shorthand and almost exclusively in English, leaving millions of patients unable to understand what a test measures, how their result relates to the lab's printed reference range, or what to ask their clinician.

**MediLens AI+** bridges that gap with an end-to-end educational pipeline:
- **Upload & Extract:** Users upload digital PDFs or camera/scanned lab images (`PDF`, `JPG`, `JPEG`, `PNG`). PyMuPDF and RapidOCR extract text and reconstruct spatial lab table rows while preserving exact numbers, units, and the report's own printed reference ranges.
- **Ground & Explain:** Retrieved MedlinePlus/NIH metadata and the report's structured measurements are passed to Google Gemini (`gemini-3.5-flash-lite`) with strict non-diagnostic, non-prescriptive guardrails.
- **Communicate Naturally:** Explanations, interactive term breakdowns (*Explain Anything*), chat, and voice conversations adapt naturally across **13 Indian languages**—including native scripts and true right-to-left (**Urdu RTL**) typography.

> [!IMPORTANT]
> **Educational Support Tool Only:** MediLens AI+ provides educational medical report understanding. It does **not** diagnose diseases, prescribe medications, recommend dosage changes, or replace a qualified healthcare professional.

---

## Feature Showcase

> [!NOTE]
> **Production Deployment Status:** The redesigned MediLens AI+ frontend (Vercel) and memory-bounded OCR/clinical extraction backend (Render) are deployed from `main`, including Health Trend Intelligence, Health Companion, Conversational Voice Agent, and 13-language / Urdu RTL support.

| Capability | Status | Live Demo | Repository (`main`) |
| :--- | :--- | :---: | :---: |
| **Report Upload & Magic-Byte Validation** (`PDF`, `JPG`, `JPEG`, `PNG`) | Production | Live | Included |
| **PDF & OCR Table Extraction** (PyMuPDF + bounded RapidOCR + clinical section parsing) | Production | Live | Included |
| **AI Report Explanations** (Structured JSON, MedlinePlus/NIH grounded) | Production | Live | Included |
| **Medical Evidence Explorer** (Claim-to-source mapping, 6 quality labels, MedlinePlus/PubMed adapters & saved bookmarks) | Repository Ready | Pending Deploy | Included |
| **Explain Anything** (6-part plain-language breakdown per biomarker) | Production | Live | Included |
| **13 Indian Languages + True Urdu RTL** (UI & AI output) | Production | Live | Included |
| **Multilingual Health Companion** (Report-grounded Q&A, evidence cards + emergency triage) | Production | Live | Included |
| **Health Progress Comparisons** (Unit-safe multi-report Recharts trends) | Production | Live | Included |
| **Health Trend Intelligence** (Timeline, Biomarker Explorer, 2-Report Comparison, Verified-Only AI Trend Notes) | Production | Live | Included |
| **PDF Summary Export** (Downloadable ReportLab report summary) | Production | Live | Included |
| **Gemini Live Voice Agent** (`gemini-3.1-flash-live-preview` bidirectional PCM WS) | Production | Live | Included |
| **Voice Fallback Pipeline** (`SpeechRecognition` → `/api/chat/message` → `speechSynthesis`) | Production | Live | Included |

<details>
<summary><strong>Deep Dive: Supported Languages, Extraction Intelligence & Voice Capabilities</strong></summary>

### 13 Supported Languages
MediLens AI+ renders full localized UI and AI explanations across 13 languages, with automatic `dir="rtl"` layout switching for Urdu:

| Code | Language | Native Script | Direction | Voice Fallback Note |
| :--- | :--- | :--- | :---: | :--- |
| `en` | English | Latin | LTR | Broadest browser `SpeechRecognition` & `speechSynthesis` support |
| `hi` | Hindi | हिन्दी (Devanagari) | LTR | Broad browser `hi-IN` STT/TTS support in Chromium |
| `mr` | Marathi | मराठी (Devanagari) | LTR | Full Gemini Live audio; browser fallback varies by OS |
| `ur` | Urdu | اردو (Arabic) | **RTL** | Full Gemini Live audio + RTL UI; browser fallback varies |
| `bn` | Bengali | বাংলা | LTR | Full Gemini Live audio; browser fallback varies |
| `gu` | Gujarati | ગુજરાતી | LTR | Full Gemini Live audio; browser fallback varies |
| `kn` | Kannada | ಕನ್ನಡ | LTR | Full Gemini Live audio; browser fallback varies |
| `ml` | Malayalam | മലയാളം | LTR | Full Gemini Live audio; browser fallback varies |
| `or` | Odia | ଓଡ଼ିଆ | LTR | Full Gemini Live audio; limited browser fallback voices |
| `pa` | Punjabi | ਪੰਜਾਬੀ | LTR | Full Gemini Live audio; browser fallback varies |
| `ta` | Tamil | தமிழ் | LTR | Full Gemini Live audio; browser fallback varies |
| `te` | Telugu | తెలుగు | LTR | Full Gemini Live audio; browser fallback varies |
| `as` | Assamese | অসমীয়া | LTR | Full Gemini Live audio; limited browser fallback voices |

### Conversational Voice Agent (Repository `main`)
- **Primary Mode (`gemini_live`):** Streams 16 kHz mono PCM microphone audio over an authenticated backend WebSocket bridge (`/api/voice/live`) to Google's `gemini-3.1-flash-live-preview` model (`BidiGenerateContent`) and plays 24 kHz PCM audio responses with live input/output transcripts.
- **Full Controls:** Start/End conversation, Mute/Unmute microphone, instant **Interrupt** (cancels audio playback and suppresses queued turn frames), Pause/Resume, Replay Last Response, Language Selector, Report Context grounding, and automatic reconnection.
- **Modular Fallback (`fallback_pipeline`):** Seamlessly degrades to browser `SpeechRecognition` → `POST /api/chat/message` → `window.speechSynthesis`, with an accessible text turn input when browser speech recognition is unavailable.

### Document & Progress Intelligence
- Handles Indian numeric formatting (e.g., `1,50,000`) and threshold ranges (`< 200`, `> 40`).
- Flags low-confidence OCR rows (`needs_review` / `low_confidence`) rather than guessing values.
- Multi-report comparison matches tests by canonical name **only** when units are compatible, separating incompatible units cleanly.
- Exported PDFs use ReportLab (`Helvetica` falls back to Latin-1 replacement characters for non-Latin scripts, while the web UI renders all 13 native scripts via Noto Sans webfonts).

</details>

---

## Screenshots and Visuals

| View | Preview / Status |
| :--- | :--- |
| **Brand Mark** | <img src="frontend/public/favicon.svg" alt="MediLens AI+ Brand Icon" width="48" height="48" /> (`frontend/public/favicon.svg`) |
| **Landing & Multilingual Onboarding** | *Placeholder — add captured screenshot from `https://arya-hazel-tau.vercel.app/`* |
| **Report Detail & Explain Anything** | *Placeholder — add captured screenshot of extracted measurements & explanation* |
| **Conversational Voice Agent** | *Placeholder — add captured screenshot from local `http://localhost:5173/assistant?mode=voice` (or post-deployment)* |
| **Health Progress Comparison** | *Placeholder — add captured screenshot of multi-report trend charts* |

<details>
<summary><strong>How to Add Genuine Product Screenshots</strong></summary>

1. Capture real screenshots of the running UI (using synthetic demo reports only—never real patient data) and store lightweight PNG/WebP images under `docs/assets/` (e.g. `docs/assets/report-detail.png`, `docs/assets/voice-agent.png`).
2. Replace the placeholder cells in the table above with relative Markdown image links such as `![Report Detail](docs/assets/report-detail.png)`.

</details>

---

## Tech Stack

| Category | Technologies Verified in Repository |
| :--- | :--- |
| **Frontend** | React 18 (`18.3`), TypeScript (`5.7`), Vite (`6.0`), Tailwind CSS (`3.4`), Framer Motion (`11.15`), Recharts (`2.15`), React Router (`6.28`), Lucide React |
| **Backend** | Python `3.12`, FastAPI (`0.115.6`), Uvicorn + `websockets` (`17.4`), SQLAlchemy (`2.0.36`), Pydantic v2 (`2.10.4`), `pydantic-settings`, `httpx` (`0.28.1`), ReportLab (`4.2.5`) |
| **AI & OCR** | Google Gemini REST (`gemini-3.5-flash-lite`), Google Gemini Live WebSocket (`gemini-3.1-flash-live-preview`), PyMuPDF (`1.25.1`), RapidOCR ONNX Runtime (`1.4.3`), Pillow (`11.0`), MedlinePlus/NIH metadata retriever |
| **Database & Storage** | PostgreSQL (`psycopg` `3.2.3`) in production via Supabase (`001_initial_schema.sql` with RLS) + private `medical-reports` storage bucket; SQLite (`medilens_local.db`) + local disk storage for offline dev/testing |
| **Authentication & Security** | Supabase Auth (`@supabase/supabase-js` + JWKS/`PyJWT` verification) in production; local JWT (`HS256` + `passlib`/`bcrypt`) fallback for local testing; per-user sliding-window rate limiting |
| **Testing & Tooling** | Pytest (`8.3.4`), `pytest-asyncio`, Vitest (`2.1.8`), React Testing Library, `jsdom` |
| **Deployment Blueprint** | Vercel (`frontend/vercel.json`) for SPA frontend; Render (`render.yaml` + `backend/Dockerfile`) for FastAPI backend; Supabase Free Tier for Postgres, Auth, and Storage |

---

## System Architecture

### End-to-End Platform Architecture

```mermaid
flowchart LR
    U["User Browser (React 18 + Vite)"] -->|HTTPS REST + Bearer JWT| API["FastAPI Backend (Uvicorn)"]
    U <-->|Supabase Auth JS| SBA["Supabase Auth"]

    subgraph Backend["FastAPI Core & Services"]
        API --> AUTH["JWT / Ownership Guard"]
        AUTH --> OCR["Document Processor (PyMuPDF + RapidOCR)"]
        AUTH --> EXP["Medical Extractor & Knowledge Base"]
        AUTH --> AI["AI Engine (httpx + x-goog-api-key)"]
        AUTH --> PDF["PDF Exporter (ReportLab)"]
    end

    AI -->|v1beta generateContent| GEM["Google Gemini REST (gemini-3.5-flash-lite)"]
    API <-->|SQLAlchemy + RLS| PG["PostgreSQL (Supabase / Local SQLite)"]
    API <-->|Private Bucket / Local Dir| ST["Private Report Storage"]
```

### Conversational Voice Agent Architecture (Repository `main`)

```mermaid
sequenceDiagram
    autonumber
    participant Browser as Browser Mic + WebAudio UI
    participant API as FastAPI (/api/voice)
    participant DB as Postgres / SQLite
    participant Live as Gemini Live (BidiGenerateContent)

    Browser->>API: POST /api/voice/sessions (Bearer JWT, report_id, language)
    API->>DB: Verify user + report ownership
    API-->>Browser: Short-lived opaque session_token (mode: gemini_live)

    Browser->>API: WSS /api/voice/live?session_token=...
    API->>Live: WSS BidiGenerateContent (x-goog-api-key header + report-grounded systemInstruction)
    Live-->>API: setupComplete
    API-->>Browser: ready (mode: gemini_live)

    loop Bidirectional Conversation
        Browser->>API: 16 kHz mono PCM audio_chunk
        API->>Live: realtimeInput.audio
        Live-->>API: 24 kHz PCM audio + input/output transcriptions
        API-->>Browser: Stream audio_chunk + live transcripts
    end

    Note over Browser,API: User clicks Interrupt -> local WebAudio stops + WS interrupt suppresses queued turn audio
    Live-->>API: turnComplete
    API->>DB: Persist text transcript only (no audio bytes stored)
    API-->>Browser: turn_complete (conversation_id, sources, emergency flag)
```

*If Gemini Live is unavailable or disconnects, `useVoiceAgent` automatically transitions to `fallback_pipeline`: Browser `SpeechRecognition` → `POST /api/chat/message` (`gemini-3.5-flash-lite`) → Browser `speechSynthesis`.*

---

## Project Structure

```text
HealGen/
├── backend/
│   ├── app/
│   │   ├── api/routes/          # auth, profile, reports, trends, chat, voice, health endpoints
│   │   ├── core/                # config (Pydantic settings), security, rate limiting
│   │   ├── db/                  # SQLAlchemy base, models, Supabase/local storage backends
│   │   ├── schemas/             # Request/response Pydantic models (incl. trends, voice)
│   │   └── services/            # ai_engine, voice_service, chat_service, health_history_service, document_processor, medical_extractor, knowledge_base, comparison_service, trend_service, pdf_export
│   ├── tests/                   # Pytest suite (auth, security isolation, scanned/clinical OCR, trends, companion, voice)
│   ├── Dockerfile
│   └── requirements.txt
├── frontend/
│   ├── public/favicon.svg       # MediLens AI+ SVG mark
│   ├── src/
│   │   ├── components/          # ui/Primitives, EvidenceCard, layout/AppShell, illustrations, voice/VoiceAgentPanel
│   │   ├── context/             # AuthContext & LanguageContext (13 languages + RTL)
│   │   ├── hooks/               # useVoiceAgent lifecycle, reconnect & interrupt hook
│   │   ├── i18n/                # 13 locale dictionaries + completeness tests (i18n.test, MultilingualUi.test)
│   │   ├── pages/               # Landing, Auth, Onboarding, Dashboard, Upload, Reports, ReportDetail, Assistant, Progress, Profile
│   │   ├── services/            # apiClient (REST + WS URL helpers) & supabaseClient
│   │   └── utils/               # voiceAudio (16 kHz mic PCM capture, 24 kHz player, STT/TTS)
│   ├── package.json
│   └── vite.config.ts
├── supabase/migrations/         # 001_initial_schema.sql (tables, RLS policies, private storage)
├── docs/                        # API, architecture, deployment, testing & audit docs
├── .env.example                 # Safe environment variable template
├── render.yaml                  # Render backend service blueprint
└── README.md
```

---

## Getting Started

### Prerequisites
- **Node.js** 20+ and `npm`
- **Python** 3.12+
- A Google Gemini API key (`GEMINI_API_KEY`)
- *(Optional for local dev; required for production)* A Supabase project (PostgreSQL URI, URL, publishable & secret keys)

### 1. Environment Configuration
Copy [`.env.example`](.env.example) to `backend/.env` (and optionally `frontend/.env.local` for direct frontend-to-backend WebSocket testing). **Never commit `.env` files or expose keys.**

<details>
<summary><strong>Environment Variable Reference (from <code>.env.example</code>)</strong></summary>

| Variable | Scope | Description |
| :--- | :--- | :--- |
| `APP_ENV`, `CORS_ORIGINS`, `FRONTEND_URL` | Backend | Environment mode (`development`/`production`) and CORS allowlist |
| `AUTH_PROVIDER` | Backend | `local` for self-contained SQLite/JWT dev, `supabase` for production |
| `DATABASE_URL` | Backend | SQLite (`sqlite:///./medilens_local.db`) or Supabase PostgreSQL URI |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` | Backend | Supabase project URL and API keys (legacy `ANON`/`SERVICE_ROLE`/`JWT_SECRET` supported) |
| `SUPABASE_STORAGE_BUCKET` | Backend | Private storage bucket name (`medical-reports`) |
| `LLM_PROVIDER` | Backend | `gemini` (default) or `openai_compatible` |
| `GEMINI_API_KEY` | Backend | Backend-only Google Gemini API key (passed via `x-goog-api-key` header) |
| `GEMINI_MODEL` | Backend | REST model ID (`gemini-3.5-flash-lite`) |
| `GEMINI_LIVE_MODEL` | Backend | Live WebSocket model ID (`gemini-3.1-flash-live-preview`) |
| `GEMINI_LIVE_VOICE` | Backend | Prebuilt Gemini Live voice (default `Aoede`) |
| `VITE_API_BASE_URL` | Frontend | Backend origin (e.g. `http://127.0.0.1:8000` for direct local REST + WS) |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | Frontend | Public Supabase client config (optional in local auth mode) |

</details>

### 2. Supabase Database & Storage Setup (Production / Postgres Mode)
Run [`supabase/migrations/001_initial_schema.sql`](supabase/migrations/001_initial_schema.sql) inside your Supabase SQL Editor to create all 7 tables (`profiles`, `language_preferences`, `reports`, `extracted_measurements`, `report_explanations`, `conversations`, `messages`), enable Row Level Security (RLS), and create the private `medical-reports` Storage bucket.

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
Open `http://localhost:5173`. For direct local WebSocket testing against the Voice Agent, set `VITE_API_BASE_URL=http://127.0.0.1:8000` in `frontend/.env.local`.

### 5. Running Automated Tests
```bash
# Backend tests (from backend/)
.\.venv\Scripts\python.exe -m pytest -v

# Frontend type-check, production build & Vitest (from frontend/)
npm run lint
npm run build
npm test
```

---

## API Documentation

- **Local Swagger UI:** Start the backend and open `http://127.0.0.1:8000/docs`
- **Deployed Backend Swagger UI:** [https://medilens-ai-backend-sgpo.onrender.com/docs](https://medilens-ai-backend-sgpo.onrender.com/docs)
- **Full Endpoint Reference:** [`docs/API.md`](docs/API.md)

<details>
<summary><strong>Core Endpoints Summary</strong></summary>

- **Health:** `GET /api/health`
- **Auth:** `POST /api/auth/register`, `/login`, `/refresh`, `/logout`, `/forgot-password`, `/reset-password`
- **Profile & Language:** `GET /api/profile/me`, `PATCH /api/profile/me`, `PATCH /api/profile/language`, `DELETE /api/profile/me`
- **Reports:** `GET /api/reports`, `POST /api/reports/upload`, `GET /api/reports/{id}`, `GET /api/reports/{id}/file`, `POST /api/reports/{id}/explain`, `POST /api/reports/{id}/explain-term`, `GET /api/reports/{id}/export-pdf`, `POST /api/reports/compare`, `DELETE /api/reports/{id}`
- **Health Trend Intelligence (Repository `main`):** `GET /api/trends/timeline`, `GET /api/trends/biomarkers`, `GET /api/trends/biomarkers/{canonical_name}`, `POST /api/trends/compare`, `POST /api/trends/explain`
- **Chat:** `GET /api/chat/conversations`, `GET /api/chat/conversations/{id}`, `POST /api/chat/message`, `DELETE /api/chat/conversations/{id}`
- **Voice Agent (Repository `main`):** `GET /api/voice/capabilities`, `POST /api/voice/sessions`, `WebSocket /api/voice/live`

</details>

---

## Security and Medical Safety

- **Zero Client-Side AI Secrets:** `GEMINI_API_KEY`, `SUPABASE_SECRET_KEY`, and `DATABASE_URL` stay exclusively on the FastAPI backend. Upstream Gemini REST and Live WebSocket calls authenticate via the `x-goog-api-key` HTTP header rather than URL query strings.
- **Ephemeral Voice Session Auth:** Browser WebSockets authenticate using short-lived, single-use opaque session tokens (`POST /api/voice/sessions`) rather than exposing user JWTs in WebSocket URLs.
- **Strict Ownership & RLS Isolation:** Every report, measurement, explanation, conversation, and voice session enforces `user_id` ownership checks (returning `404` for unauthorized IDs) alongside Supabase Row Level Security and private storage access.
- **Transient Audio Privacy:** Microphone PCM audio is streamed in memory only and is **never persisted** to disk, Supabase Storage, or PostgreSQL. Only finalized text transcripts are stored in user conversations.
- **Medical Safety Guardrails:**
  - Prompts prohibit diagnosing conditions, prescribing medicines, or inventing missing lab values/units.
  - Explanations reference only the uploaded report's own printed reference ranges and explicitly surface low-confidence OCR/uncertainty warnings.
  - Emergency symptom detection (`chest pain`, `difficulty breathing`, `fainting`, `heavy bleeding`, `stroke`, `seizure`, plus Indic equivalents) triggers immediate urgent care guidance (`112` / `108` in India).
  - Always consult a qualified physician for clinical interpretation and medical decisions.

---

## Roadmap

### Completed & Deployed
- [x] Supabase Auth, PostgreSQL schema with RLS, and private report storage
- [x] PDF & image upload validation, memory-bounded PyMuPDF + RapidOCR extraction, universal clinical section parsing, and Indian numeric/range parsing
- [x] Context-aware AI explanations, Explain Anything modal, and MedlinePlus/NIH source grounding
- [x] Multilingual Health Companion with longitudinal evidence cards and emergency symptom detection
- [x] Health Trend Intelligence (chronological report timeline, interactive Biomarker Trend Explorer with explicit unit conversion rules, two-report comparison, and verified-only AI trend explanations)
- [x] ReportLab PDF summary export and full 13-language UI/AI localization with native scripts and Urdu RTL layout
- [x] Redesigned MediLens AI+ frontend design system (`Primitives`, `AppShell`, mobile drawer, accessible dark teal / warm ivory healthcare palette)
- [x] Gemini model integration (`gemini-3.5-flash-lite` + `gemini-3.1-flash-live-preview` Voice Agent WS + `SpeechRecognition`/`speechSynthesis` fallback)

### Planned Future Improvements
- [ ] Live browser microphone/speaker end-to-end validation across mobile Safari, Chrome, and Firefox
- [ ] Full Indic script font embedding in ReportLab PDF exports (replacing Helvetica Latin-1 fallback)
- [ ] Shared Redis/database-backed session store for multi-worker horizontal scaling of WebSocket voice sessions

---

## Contributing and License

### Contributing
1. Fork the repository (`https://github.com/SymbioteX01/medilens-ai-plus`) and create a feature branch from `main`.
2. Keep changes scoped, preserve medical safety guardrails and user data isolation, and never commit `.env` files or API keys.
3. Run the full verification suite before opening a pull request:
   - Backend: `.\.venv\Scripts\python.exe -m pytest -v`
   - Frontend: `npm run lint && npm run build && npm test`
4. Open a pull request describing your changes and test coverage.

### License
No dedicated open-source `LICENSE` file is currently present in this repository (`frontend/package.json` is marked `"private": true`). Unless a license file is added by the repository maintainer, all rights remain reserved.

---

<div align="center">

**MediLens AI+** — *Understand your medical report, not just its words.*

[Live Demo](https://arya-hazel-tau.vercel.app/) · [GitHub Repository](https://github.com/SymbioteX01/medilens-ai-plus) · [Backend API Docs](https://medilens-ai-backend-sgpo.onrender.com/docs)

Maintained by **[SymbioteX01](https://github.com/SymbioteX01)** · Built for **Techfest 2026–27 SparkX National AI Challenge (HealGen Track)**

</div>
