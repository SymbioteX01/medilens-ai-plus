# MediLens AI+ — Medical Evidence Explorer Design & Integration Plan

## 1. Architecture Review & Existing Integration Points

The Medical Evidence Explorer extends existing MediLens AI+ modules without duplicating core engines:

| Existing Module | Current Responsibility | Evidence Explorer Integration Boundary |
| :--- | :--- | :--- |
| `backend/app/services/knowledge_base.py` | Stores curated NIH/MedlinePlus/NIDDK monographs (`MEDICAL_KNOWLEDGE_STORE`), clinical keyword mapping (`CLINICAL_KEYWORD_TO_KB`), `GENERAL_HEALTH_SOURCE`, `retrieve_knowledge_for_terms`, and `build_knowledge_context_text`. | Reused as the authoritative local/fallback corpus. `evidence_registry.py` wraps existing entries into enriched `EvidenceSourceMetadata` records without duplicating monograph copy or official URLs. |
| `backend/app/services/ai_engine.py` | Generates structured report explanations, Explain Anything breakdowns, chat replies, Health Companion voice instructions, and trend notes grounded in `knowledge_base.py`. | Existing prompts and `MedicalSourceRef` payloads remain intact; claim extraction and claim-to-source mapping run orthogonally over structured explanation outputs (`summary`, `key_takeaways`, `measurement_notes`, `section_notes`). |
| `backend/app/services/health_history_service.py` & `frontend/src/components/medical/EvidenceCard.tsx` | Links longitudinal Health Companion answers to patient report observations (`HealthHistoryEvidenceRef`). | Preserved for patient-record evidence cards (`biomarker`, `report_id`). Medical Evidence Explorer complements this by linking AI educational explanations to clinical reference sources (`EvidenceSourceMetadata`, `EvidenceClaim`). |
| `backend/app/services/pdf_export.py` | Exports ReportLab PDF summaries preserving original values, disclaimers, and explanation notes. | Will be extended in Phase 4 to render evidence quality labels, cited source titles, URLs, and verified publication/review dates (when available) alongside existing report disclaimers. |
| `backend/app/db/models.py` & `supabase/migrations/` | SQLAlchemy ORM (`Uuid(as_uuid=True)`) and Supabase RLS migrations (`001_initial_schema.sql`, `002_scanned_medical_reports.sql`). | Extended via additive `SavedEvidenceReference` model and `003_medical_evidence_explorer.sql` with strict `auth.uid() = user_id` RLS. Zero breaking changes to existing tables. |
| `frontend/src/i18n/` | Strict 13-language dictionary parity (`i18n.test.ts`) + Urdu `dir="rtl"` (`MultilingualUi.test.tsx`). | New UI strings will be localized across all 13 locales; original medical values, units, and source citations remain preserved cleanly under RTL. |

---

## 2. Service Boundaries (Phase 1 -> Phase 4)

- **Phase 1 — Foundation (`schemas/evidence.py`, `evidence_errors.py`, `evidence_registry.py`, `evidence_quality.py`, `SavedEvidenceReference`)**:
  - Canonical Pydantic v2 domain models and matching TypeScript interfaces (`frontend/src/types/evidence.ts`).
  - Domain exceptions and HTTP error mapping (`evidence_errors.py`).
  - Authoritative source registry wrapping `knowledge_base.py` with official domain allowlist validation and strict nullability for unavailable dates (`publication_date=None`, `last_reviewed_date=None` unless known).
  - Deterministic, transparent evidence-quality classification rules (`evidence_quality.py`).
- **Phase 2 — Backend Evidence Intelligence**:
  - Bounded external NIH / MedlinePlus Connect / NCBI E-utilities retrieval adapter with TTL caching, rate limits, and automatic fallback to `evidence_registry.py`.
  - Source deduplication, normalization, factual claim extraction from report explanations, claim-to-source mapping, and `/api/evidence/*` REST routes.
- **Phase 3 — Frontend Explorer Workspace**:
  - Dedicated Evidence Explorer route, claim-to-source mapping viewer, expandable source metadata cards, quality badge legend, search/filters, and accessible loading/empty/error states matching the `#0B625B` / `#F8F7F2` design system.
- **Phase 4 — Cross-Feature Integration**:
  - Entry points from `ReportDetailPage.tsx` explanations, Health Companion evidence drawer, user-saved reference bookmarks (`SavedEvidenceReference`), 13-language translations + Urdu RTL verification, and evidence-backed PDF export.

---

## 3. Planned REST API Interfaces

| Method & Path | Auth | Purpose |
| :--- | :---: | :--- |
| `GET /api/evidence/sources` | Bearer | Search and filter normalized clinical reference sources and availability metadata. |
| `GET /api/evidence/rules` | Bearer | Return the transparent definitions for all 5 evidence quality indicators. |
| `GET /api/evidence/concepts/{concept}` | Bearer | Inspect detailed source metadata, publication/review dates (if verified), and limitations for a biomarker or clinical term. |
| `GET /api/evidence/reports/{report_id}?language=en` | Bearer | Map claims in an owned report's explanation to supporting sources, direct vs. general context, uncertainty flags, and quality indicators. |
| `GET /api/evidence/saved` | Bearer | List references bookmarked by the authenticated user (`user_id == current_user.id`). |
| `POST /api/evidence/saved` | Bearer | Bookmark a verified evidence reference or claim-source pair (optionally tied to an owned `report_id`). |
| `DELETE /api/evidence/saved/{saved_id}` | Bearer | Delete a bookmarked reference owned by the authenticated user. |

---

## 4. Evidence Quality Classification Model

MediLens AI+ **never** invents an arbitrary numerical clinical confidence percentage. Instead, each mapped claim and report summary receives one of five deterministic, inspectable quality labels:

1. **`source_unavailable`**: No local monograph or reachable external institution source could be retrieved due to network/provider failure or unindexed term; user sees transparent fallback notice.
2. **`conflicting_information`**: Retrieved sources or source summaries contain material clinical disagreement or differing reference thresholds requiring physician clarification.
3. **`insufficient_evidence`**: Underlying report finding is flagged uncertain (`is_uncertain=True` or `verification_status="needs_review"`), lacks numerical/unit grounding, or no direct source addresses the specific claim.
4. **`limited_supporting_evidence`**: Supported only by general educational reference material (e.g., `medlineplus-lab-general`) or indirect anatomical context rather than a specific analyte/condition monograph.
5. **`strong_supporting_evidence`**: Directly backed by at least one verified authoritative institutional source (`medlineplus.gov`, `niddk.nih.gov`, `nih.gov`, `ncbi.nlm.nih.gov`, `cdc.gov`, `who.int`) matching the claim's medical concept, with verified underlying report values (or verified clinical section) and no detected source conflicts.

---

## 5. Medical Safety & Non-Fabrication Invariants

- Clearly separate: (1) original report findings, (2) AI-generated plain-language explanations, (3) supporting scientific/government references, and (4) unverified/uncertain OCR data.
- Never fabricate citations, URLs, publication dates, or review dates (`None` when unverified).
- Never diagnose diseases, prescribe medications, recommend dosage changes, or treat an abnormal lab flag as proof of illness.
