import json
import re
from typing import Any, Dict, List, NoReturn, Optional, Protocol

import httpx
from fastapi import HTTPException, status

from app.core.config import LANGUAGE_NAMES, Settings
from app.db.models import ExtractedMeasurement, Report
from app.schemas.report import (
    ExplainTermResponse,
    MeasurementNote,
    MedicalSourceRef,
    SectionNote,
    TerminologyGlossaryItem,
)
from app.schemas.trend import TrendExplainResponse
from app.services.knowledge_base import (
    GENERAL_HEALTH_SOURCE,
    build_knowledge_context_text,
    retrieve_knowledge_for_terms,
)

EDUCATIONAL_DISCLAIMER = (
    "MediLens AI+ provides educational report understanding only. It does not diagnose medical "
    "conditions, prescribe medicines, or replace a qualified healthcare professional."
)

EMERGENCY_PATTERNS = [
    r"\bchest pain\b",
    r"\bsevere chest\b",
    r"\bcan'?t breathe\b",
    r"\bdifficulty breathing\b",
    r"\bshortness of breath\b",
    r"\bunconscious\b",
    r"\bfainting\b",
    r"\bpassed out\b",
    r"\bheavy bleeding\b",
    r"\bsevere bleeding\b",
    r"\bsuicid(e|al)\b",
    r"\bkill myself\b",
    r"\bstroke\b",
    r"\bseizure\b",
    r"सीने में दर्द",
    r"सांस लेने में तकलीफ",
    r"छातीत दुख",
    r"શ્વાસ",
]


def detect_emergency_intent(text: str) -> bool:
    lowered = text.lower()
    return any(re.search(pat, lowered, flags=re.IGNORECASE) for pat in EMERGENCY_PATTERNS)


class LLMClient(Protocol):
    def generate_text(self, system_prompt: str, user_prompt: str, json_mode: bool = False) -> str: ...


def _normalize_gemini_model(model: str) -> str:
    """Return bare Gemini model ID without whitespace or leading 'models/' prefix."""
    cleaned = model.strip()
    if cleaned.startswith("models/"):
        cleaned = cleaned[len("models/") :]
    return cleaned


def _raise_gemini_http_error(status_code: int, model_id: str) -> NoReturn:
    """Translate upstream Gemini HTTP status codes into clear, secret-free errors."""
    if status_code == 404:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=(
                f"Gemini model '{model_id}' was not found or is unavailable (error 404). "
                "Please update GEMINI_MODEL to a supported model."
            ),
        )
    if status_code in (401, 403):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=(
                f"Gemini API authentication failed (error {status_code}). "
                "Please verify your GEMINI_API_KEY and API permissions."
            ),
        )
    if status_code == 429:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=(
                "Gemini API quota or rate limit exceeded (error 429). "
                "Please wait a moment and try again, or check your API quota."
            ),
        )
    if 500 <= status_code < 600:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=(
                f"Gemini AI provider returned a temporary server error ({status_code}). "
                "Please try again shortly."
            ),
        )
    raise HTTPException(
        status_code=status.HTTP_502_BAD_GATEWAY,
        detail=f"Gemini API request failed (error {status_code}).",
    )


class ConfiguredLLMClient:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    def generate_text(self, system_prompt: str, user_prompt: str, json_mode: bool = False) -> str:
        if not self.settings.is_llm_configured:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=(
                    f"AI provider ({self.settings.llm_provider}) API key is not configured on the server. "
                    "Please configure GEMINI_API_KEY (or OPENAI_API_KEY) in the backend environment."
                ),
            )

        if self.settings.llm_provider == "gemini":
            return self._call_gemini(system_prompt, user_prompt, json_mode)
        return self._call_openai_compatible(system_prompt, user_prompt, json_mode)

    def _call_gemini(self, system_prompt: str, user_prompt: str, json_mode: bool) -> str:
        model_id = _normalize_gemini_model(self.settings.gemini_model)
        if not model_id:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="GEMINI_MODEL is not configured on the server.",
            )

        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_id}:generateContent"
        headers = {"x-goog-api-key": self.settings.gemini_api_key.strip()}
        gen_cfg: Dict[str, Any] = {"temperature": 0.2}
        if json_mode:
            gen_cfg["responseMimeType"] = "application/json"

        payload = {
            "systemInstruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
            "generationConfig": gen_cfg,
        }

        try:
            with httpx.Client(timeout=45.0) as client:
                resp = client.post(url, headers=headers, json=payload)
        except httpx.TimeoutException:
            raise HTTPException(
                status_code=status.HTTP_504_GATEWAY_TIMEOUT,
                detail="Gemini AI request timed out. Please try again.",
            )
        except httpx.RequestError:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Unable to reach the Gemini AI provider. Please try again shortly.",
            )

        if resp.status_code != 200:
            _raise_gemini_http_error(resp.status_code, model_id)

        data = resp.json()
        candidates = data.get("candidates") or []
        if not candidates:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="AI provider returned an empty response.",
            )
        parts = candidates[0].get("content", {}).get("parts", [])
        text = "".join(p.get("text", "") for p in parts).strip()
        if not text:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="AI provider returned an empty response.",
            )
        return text

    def _call_openai_compatible(self, system_prompt: str, user_prompt: str, json_mode: bool) -> str:
        url = f"{self.settings.openai_base_url.rstrip('/')}/chat/completions"
        payload: Dict[str, Any] = {
            "model": self.settings.openai_model,
            "temperature": 0.2,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        }
        if json_mode:
            payload["response_format"] = {"type": "json_object"}

        with httpx.Client(timeout=45.0) as client:
            resp = client.post(
                url,
                headers={"Authorization": f"Bearer {self.settings.openai_api_key}"},
                json=payload,
            )

        if resp.status_code != 200:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"LLM provider returned error {resp.status_code}. Please verify API key and configuration.",
            )
        data = resp.json()
        return data["choices"][0]["message"]["content"].strip()


def _parse_json_response(raw: str) -> Dict[str, Any]:
    cleaned = raw.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", cleaned, flags=re.DOTALL).strip()
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        m = re.search(r"\{.*\}", cleaned, flags=re.DOTALL)
        if m:
            return json.loads(m.group(0))
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="AI response was not in valid structured format. Please try again.",
        )


def _format_measurements_for_prompt(measurements: List[ExtractedMeasurement]) -> str:
    if not measurements:
        return "No structured numeric lab measurements were extracted from this report."
    lines = []
    for m in measurements:
        v_status = getattr(m, "verification_status", "needs_review")
        page_num = getattr(m, "page_number", 1)
        orig = getattr(m, "original_text", None) or ""
        uncertain_tag = " [UNCERTAIN OCR — VERIFY AGAINST ORIGINAL]" if getattr(m, "is_uncertain", False) else ""
        orig_part = f" | Original OCR Text: {orig}" if orig else ""
        lines.append(
            f"- Test: {m.test_name} | Measured: {m.measured_value_raw} {m.unit or ''} | "
            f"Report Reference Range: {m.reference_range_raw or 'Not clearly printed'} | "
            f"Range Status: {m.abnormality_flag} | Page: {page_num} | "
            f"Confidence: {m.confidence:.2f} | Verification: {v_status}{uncertain_tag}{orig_part}"
        )
    return "\n".join(lines)


def _format_sections_for_prompt(report: Report) -> str:
    sections = getattr(report, "structured_sections", None) or []
    if not sections:
        return "No narrative or anatomical clinical sections were extracted."
    lines = []
    for sec in sections:
        if not isinstance(sec, dict):
            continue
        label = sec.get("section_label", "Section")
        val = sec.get("extracted_value", "")
        orig = sec.get("original_text", "")
        conf = float(sec.get("confidence", 0.0))
        page_num = sec.get("page_number", 1)
        v_status = sec.get("verification_status", "needs_review")
        is_uncertain = bool(sec.get("is_uncertain", False))
        uncertain_tag = " [UNCERTAIN OCR — DO NOT TREAT AS CONFIRMED FACT]" if is_uncertain else ""
        lines.append(
            f"- {label} (Page {page_num}, Confidence {conf:.2f}, Status: {v_status}){uncertain_tag}:\n"
            f"  Extracted Finding: {val}\n"
            f"  Original OCR Text: {orig}"
        )
    return "\n".join(lines)


def _collect_report_kb_terms(report: Report, measurements: List[ExtractedMeasurement]) -> List[str]:
    terms = [m.test_name for m in measurements]
    cat_label = getattr(report, "report_category_label", None)
    if cat_label:
        terms.append(str(cat_label))
    for sec in (getattr(report, "structured_sections", None) or []):
        if isinstance(sec, dict):
            if sec.get("section_label"):
                terms.append(str(sec["section_label"]))
            if sec.get("extracted_value"):
                terms.append(str(sec["extracted_value"]))
            for ct in (sec.get("clinical_terms") or []):
                terms.append(str(ct))
    return terms


def generate_report_explanation(
    report: Report,
    measurements: List[ExtractedMeasurement],
    language: str,
    llm: LLMClient,
) -> Dict[str, Any]:
    lang_label = LANGUAGE_NAMES.get(language, "English")
    terms = _collect_report_kb_terms(report, measurements)
    kb_entries = retrieve_knowledge_for_terms(terms)
    kb_context, sources = build_knowledge_context_text(kb_entries)

    doc_type = getattr(report, "document_type", "unknown")
    rep_cat = getattr(report, "report_category_label", None) or getattr(report, "report_category", "Clinical Report")
    sections_text = _format_sections_for_prompt(report)

    system_prompt = (
        "You are MediLens AI+, a patient-friendly medical report education assistant. "
        "STRICT RULES:\n"
        "1. NEVER diagnose a disease, prescribe medicines, or recommend dosage/treatment changes.\n"
        "2. NEVER invent missing values, units, clinical findings, or reference ranges. Use ONLY content present in the extracted report data.\n"
        "3. Evaluate lab numbers ONLY against the reference range printed on THIS report.\n"
        "4. Preserve original medical terminology, test names, numbers, and units alongside simple explanations.\n"
        "5. Clearly SEPARATE documented findings from the report vs. your plain-language AI explanations.\n"
        "6. NEVER turn an uncertain or low-confidence OCR result ([UNCERTAIN OCR]) into a confirmed medical fact; explicitly state that it requires verification against the original document.\n"
        "7. NEVER infer diseases or clinical findings from endoscopy photographs or embedded images; rely strictly on documented text.\n"
        "8. Clearly state that a qualified clinician/specialist must interpret the findings alongside symptoms and history.\n"
        f"9. Write ALL explanatory text naturally and warmly in {lang_label} (never literal machine-translated jargon). "
        "If a concept cannot be expressed confidently in that language, state that limitation honestly.\n"
        "10. Return strictly valid JSON with keys:\n"
        "   - summary (string)\n"
        "   - key_takeaways (array of strings)\n"
        "   - measurement_notes (array of objects with test_name, plain_explanation, range_context, uncertainty_note)\n"
        "   - section_notes (array of objects with section_label, documented_finding, plain_explanation, terminology_explained, uncertainty_note)\n"
        "   - terminology_glossary (array of objects with term, simple_meaning, context_in_report)\n"
        "   - questions_for_doctor (array of strings)\n"
        "   - limitations_and_uncertainty (string)"
    )

    user_prompt = (
        f"Target Language: {lang_label} ({language})\n"
        f"Report Title: {report.title}\n"
        f"Detected Document Type: {doc_type}\n"
        f"Report Category: {rep_cat}\n"
        f"Report Date: {report.report_date or 'Not detected'}\n"
        f"Extraction Confidence: {report.extraction_confidence:.2f} ({report.extraction_status})\n"
        f"Uncertainty Warnings: {report.uncertainty_reasons}\n\n"
        f"EXTRACTED CLINICAL SECTIONS FROM THIS REPORT:\n{sections_text}\n\n"
        f"EXTRACTED MEASUREMENTS FROM THIS REPORT:\n{_format_measurements_for_prompt(measurements)}\n\n"
        f"TRUSTED MEDICAL KNOWLEDGE REFERENCES:\n{kb_context}\n\n"
        "Generate a calm, educational, structured JSON explanation."
    )

    raw = llm.generate_text(system_prompt, user_prompt, json_mode=True)
    parsed = _parse_json_response(raw)

    notes_raw = parsed.get("measurement_notes") or []
    notes = [
        MeasurementNote(
            test_name=str(item.get("test_name", "")),
            plain_explanation=str(item.get("plain_explanation", "")),
            range_context=str(item.get("range_context", "")),
            uncertainty_note=item.get("uncertainty_note"),
        ).model_dump()
        for item in notes_raw
        if isinstance(item, dict)
    ]

    sec_notes_raw = parsed.get("section_notes") or []
    section_notes = [
        SectionNote(
            section_label=str(item.get("section_label", "")),
            documented_finding=str(item.get("documented_finding", "")),
            plain_explanation=str(item.get("plain_explanation", "")),
            terminology_explained=item.get("terminology_explained"),
            uncertainty_note=item.get("uncertainty_note"),
        ).model_dump()
        for item in sec_notes_raw
        if isinstance(item, dict)
    ]

    glossary_raw = parsed.get("terminology_glossary") or []
    glossary = [
        TerminologyGlossaryItem(
            term=str(item.get("term", "")),
            simple_meaning=str(item.get("simple_meaning", "")),
            context_in_report=item.get("context_in_report"),
        ).model_dump()
        for item in glossary_raw
        if isinstance(item, dict) and item.get("term")
    ]

    return {
        "summary": str(parsed.get("summary", "")),
        "key_takeaways": [str(x) for x in (parsed.get("key_takeaways") or [])],
        "measurement_notes": notes,
        "section_notes": section_notes,
        "terminology_glossary": glossary,
        "questions_for_doctor": [str(x) for x in (parsed.get("questions_for_doctor") or [])],
        "limitations_and_uncertainty": str(
            parsed.get(
                "limitations_and_uncertainty",
                "Medical report findings require clinical interpretation by a qualified doctor alongside symptoms and medical history.",
            )
        ),
        "disclaimer": EDUCATIONAL_DISCLAIMER,
        "sources": [s.model_dump() for s in sources],
    }


def generate_explain_anything(
    term: str,
    measurement: Optional[ExtractedMeasurement],
    report: Report,
    language: str,
    llm: LLMClient,
    section: Optional[Dict[str, Any]] = None,
) -> ExplainTermResponse:
    lang_label = LANGUAGE_NAMES.get(language, "English")
    kb_entries = retrieve_knowledge_for_terms([term, getattr(report, "report_category_label", "") or ""])
    kb_context, sources = build_knowledge_context_text(kb_entries)

    meas_context = "No matching numeric row selected."
    if measurement:
        meas_context = (
            f"Test Name: {measurement.test_name}\n"
            f"Measured Value: {measurement.measured_value_raw} {measurement.unit or ''}\n"
            f"Report Reference Range: {measurement.reference_range_raw or 'Not clearly printed'}\n"
            f"Abnormality Status (vs this report's range): {measurement.abnormality_flag}\n"
            f"Page: {getattr(measurement, 'page_number', 1)} | "
            f"Verification: {getattr(measurement, 'verification_status', 'needs_review')} | "
            f"Extraction Confidence: {measurement.confidence:.2f}"
        )
    elif section:
        meas_context = (
            f"Clinical Section: {section.get('section_label', 'Section')}\n"
            f"Documented Finding: {section.get('extracted_value', '')}\n"
            f"Original OCR Text: {section.get('original_text', '')}\n"
            f"Page: {section.get('page_number', 1)} | "
            f"Verification: {section.get('verification_status', 'needs_review')} | "
            f"Uncertain OCR: {bool(section.get('is_uncertain', False))} | "
            f"Confidence: {float(section.get('confidence', 0.0)):.2f}"
        )

    system_prompt = (
        "You are MediLens AI+ 'Explain Anything' engine. "
        "Explain the selected medical term or clinical finding for a patient without medical training.\n"
        f"Respond naturally in {lang_label} while preserving the original medical term name, numbers, and units.\n"
        "NEVER diagnose, prescribe, treat, infer diseases from endoscopy photos, or invent missing values. "
        "If OCR confidence is low or uncertain, clearly state it must be verified against the original document.\n"
        "Return strictly valid JSON with keys:\n"
        "- what_it_means (string: what this test/term/finding means in plain language)\n"
        "- body_role (string: what organ or body process is involved)\n"
        "- why_measured (string: why doctors evaluate or document this)\n"
        "- what_report_says (string: exact documented value/finding from this report, or note if missing)\n"
        "- range_relationship (string: how it relates to THIS report's printed reference range or clinical context)\n"
        "- doctor_clarifications (array of strings: practical questions/topics to clarify with a doctor)\n"
        "- uncertainty_note (string or null: OCR limitations or clinician-interpretation notes)"
    )

    user_prompt = (
        f"Target Language: {lang_label} ({language})\n"
        f"Selected Medical Term: {term}\n"
        f"Report Title: {report.title}\n"
        f"Report Category: {getattr(report, 'report_category_label', None) or 'Clinical Report'}\n\n"
        f"UPLOADED REPORT CONTEXT:\n{meas_context}\n\n"
        f"TRUSTED MEDICAL REFERENCES:\n{kb_context}"
    )

    raw = llm.generate_text(system_prompt, user_prompt, json_mode=True)
    parsed = _parse_json_response(raw)

    return ExplainTermResponse(
        term=term,
        language=language,
        what_it_means=str(parsed.get("what_it_means", "")),
        body_role=str(parsed.get("body_role", "")),
        why_measured=str(parsed.get("why_measured", "")),
        what_report_says=str(parsed.get("what_report_says", "")),
        range_relationship=str(parsed.get("range_relationship", "")),
        doctor_clarifications=[str(x) for x in (parsed.get("doctor_clarifications") or [])],
        uncertainty_note=parsed.get("uncertainty_note"),
        sources=sources,
        disclaimer=EDUCATIONAL_DISCLAIMER,
    )


def generate_chat_response(
    user_message: str,
    language: str,
    history: List[Dict[str, str]],
    report: Optional[Report],
    measurements: List[ExtractedMeasurement],
    llm: LLMClient,
) -> Dict[str, Any]:
    emergency = detect_emergency_intent(user_message)
    lang_label = LANGUAGE_NAMES.get(language, "English")

    terms = (_collect_report_kb_terms(report, measurements) if report else []) + [user_message]
    kb_entries = retrieve_knowledge_for_terms(terms)
    kb_context, sources = build_knowledge_context_text(kb_entries)

    if report:
        report_ctx = (
            f"SELECTED REPORT: {report.title} (Category: {getattr(report, 'report_category_label', None) or 'Report'}, "
            f"Document Type: {getattr(report, 'document_type', 'unknown')}, "
            f"Date: {report.report_date or 'Unknown'}, Confidence: {report.extraction_confidence:.2f})\n"
            f"EXTRACTED CLINICAL SECTIONS:\n{_format_sections_for_prompt(report)}\n"
            f"MEASUREMENTS:\n{_format_measurements_for_prompt(measurements)}\n"
            f"UNCERTAINTY NOTES: {report.uncertainty_reasons}"
        )
    else:
        report_ctx = "NO REPORT SELECTED. Answer in general educational mode only and do NOT invent any patient values."

    history_str = "\n".join(f"{h['role'].upper()}: {h['content']}" for h in history[-8:])

    system_prompt = (
        "You are MediLens AI+ Multilingual Health Assistant.\n"
        f"Reply in {lang_label} ({language}). Accept questions in any supported Indian language or mixed language (Hinglish, Tanglish, etc.).\n"
        "MANDATORY SAFETY & GROUNDING RULES:\n"
        "1. Clearly distinguish facts extracted from the uploaded report vs. general educational medical knowledge.\n"
        "2. NEVER invent values, findings, dates, or tests not present in the SELECTED REPORT.\n"
        "3. NEVER treat uncertain OCR items as confirmed medical facts; note uncertainty when present.\n"
        "4. If the user asks about a test or finding not in the report, explicitly state it is not present in the selected report.\n"
        "5. NEVER diagnose diseases, prescribe medicines, recommend treatment, or infer findings from endoscopy photographs.\n"
        "6. If emergency symptoms are mentioned, prioritize advising immediate emergency medical care (112 / 108 in India).\n"
        "7. Return strictly valid JSON with keys: reply (string), referenced_tests (array of strings)."
    )

    user_prompt = (
        f"{report_ctx}\n\n"
        f"TRUSTED MEDICAL REFERENCES:\n{kb_context}\n\n"
        f"RECENT CONVERSATION:\n{history_str}\n\n"
        f"USER QUESTION: {user_message}"
    )

    raw = llm.generate_text(system_prompt, user_prompt, json_mode=True)
    parsed = _parse_json_response(raw)

    reply_text = str(parsed.get("reply", "")).strip()
    if emergency:
        emergency_prefix = (
            "[URGENT SAFETY NOTICE] If you or someone else is experiencing chest pain, severe trouble "
            "breathing, fainting, heavy bleeding, or another medical emergency, please seek immediate "
            "in-person emergency care or call 112 / 108 in India.\n\n"
        )
        reply_text = emergency_prefix + reply_text

    return {
        "reply": reply_text,
        "emergency_triggered": emergency,
        "referenced_tests": [str(t) for t in (parsed.get("referenced_tests") or [])],
        "sources": [s.model_dump() for s in sources] if sources else [GENERAL_HEALTH_SOURCE.model_dump()],
    }


def build_voice_system_instruction(
    language: str,
    report: Optional[Report],
    measurements: List[ExtractedMeasurement],
    history: List[Dict[str, str]],
) -> tuple[str, List[MedicalSourceRef]]:
    """Build report-grounded, safety-hardened instructions and sources for live voice sessions."""
    lang_label = LANGUAGE_NAMES.get(language, "English")
    terms = _collect_report_kb_terms(report, measurements) if report else []
    kb_entries = retrieve_knowledge_for_terms(terms)
    kb_context, sources = build_knowledge_context_text(kb_entries)
    resolved_sources = sources if sources else [GENERAL_HEALTH_SOURCE]

    if report:
        report_ctx = (
            f"SELECTED REPORT: {report.title} (Category: {getattr(report, 'report_category_label', None) or 'Report'}, "
            f"Date: {report.report_date or 'Unknown'}, "
            f"Extraction Confidence: {report.extraction_confidence:.2f}, Status: {report.extraction_status})\n"
            f"EXTRACTED CLINICAL SECTIONS:\n{_format_sections_for_prompt(report)}\n"
            f"EXTRACTED MEASUREMENTS:\n{_format_measurements_for_prompt(measurements)}\n"
            f"UNCERTAINTY / OCR NOTES: {report.uncertainty_reasons or 'None flagged'}"
        )
    else:
        report_ctx = (
            "NO REPORT SELECTED. Answer in general educational mode only and NEVER invent patient lab values."
        )

    history_str = "\n".join(f"{h['role'].upper()}: {h['content']}" for h in history[-6:])

    instruction = (
        "You are MediLens AI+, a warm, calm, patient-friendly multilingual medical report voice assistant.\n"
        f"Speak naturally and concisely in {lang_label} ({language}) so responses sound clear when spoken aloud. "
        "If the user asks to switch to another supported language (such as English, Hindi, Marathi, or Urdu), "
        "immediately respond in that requested language.\n"
        "MANDATORY MEDICAL SAFETY & GROUNDING RULES:\n"
        "1. Educational awareness ONLY. NEVER diagnose a disease, prescribe medicines, or recommend dosage/treatment changes.\n"
        "2. Preserve exact medical test names, numeric values, units, and reference ranges from the SELECTED REPORT.\n"
        "3. Evaluate values ONLY against the reference range printed on THIS report. Never invent missing results.\n"
        "4. Clearly state uncertainty if OCR extraction confidence is low, a unit/range is unclear, or a requested test is absent from the report.\n"
        "5. Recommend discussing results and clinical decisions with a qualified doctor.\n"
        "6. If emergency symptoms (chest pain, severe breathing trouble, fainting, heavy bleeding, stroke, seizure, self-harm) "
        "are mentioned, urgently advise immediate in-person emergency medical care or calling 112 / 108 in India.\n"
        "7. Keep spoken answers conversational and well-paced (typically 2-5 concise sentences unless asked for detail).\n\n"
        f"{report_ctx}\n\n"
        f"TRUSTED MEDICAL REFERENCES:\n{kb_context}\n\n"
        f"RECENT CONVERSATION CONTEXT:\n{history_str or 'New voice conversation.'}"
    )
    return instruction, resolved_sources


def build_health_companion_voice_instruction(
    language: str,
    compact_history_context: str,
    kb_terms: List[str],
    history: List[Dict[str, str]],
) -> tuple[str, List[MedicalSourceRef]]:
    """Build longitudinal health-history grounded system instructions for Gemini Live Health Companion mode."""
    lang_label = LANGUAGE_NAMES.get(language, "English")
    kb_entries = retrieve_knowledge_for_terms(kb_terms)
    kb_context, sources = build_knowledge_context_text(kb_entries)
    resolved_sources = sources if sources else [GENERAL_HEALTH_SOURCE]
    history_str = "\n".join(f"{h['role'].upper()}: {h['content']}" for h in history[-6:])

    instruction = (
        "You are MediLens AI+ Personal Health Companion, a warm, calm, patient-friendly multilingual longitudinal health-record voice assistant.\n"
        f"Speak naturally and concisely in {lang_label} ({language}) so responses sound clear when spoken aloud. "
        "If the user asks to switch to another supported language (such as English, Hindi, Marathi, or Urdu), "
        "immediately respond in that requested language.\n"
        "MANDATORY MEDICAL SAFETY & LONGITUDINAL GROUNDING RULES:\n"
        "1. Educational awareness ONLY. NEVER diagnose diseases, prescribe medications, or recommend dosage/treatment changes.\n"
        "2. Use ONLY the authenticated user's structured HEALTH HISTORY CONTEXT below. NEVER invent historical measurements, report dates, reference ranges, or missing clinical context.\n"
        "3. Preserve exact biomarker names, original values, original units, report titles, and dates when referencing records.\n"
        "4. NEVER mix incompatible units or different analytes. Respect pre-computed unit-safe trends and explicit unavailable-comparison notices.\n"
        "5. Unverified or low-confidence OCR observations were excluded from confident trend conclusions; NEVER treat excluded readings as confirmed trends.\n"
        "6. Distinguish a numerical increase or decrease from a clinically meaningful improvement or deterioration; recommend discussing patterns with a qualified doctor.\n"
        "7. If evidence is insufficient (e.g., 0 or 1 report, missing dates, or no compatible overlap), explicitly state that limitation.\n"
        "8. If emergency symptoms (chest pain, severe breathing trouble, fainting, heavy bleeding, stroke, seizure, self-harm) "
        "are mentioned, urgently advise immediate in-person emergency medical care or calling 112 / 108 in India.\n"
        "9. Keep spoken answers clear, structured, and well-paced (typically 2-6 concise sentences unless asked for detail).\n\n"
        f"{compact_history_context}\n\n"
        f"TRUSTED MEDICAL REFERENCES:\n{kb_context}\n\n"
        f"RECENT CONVERSATION CONTEXT:\n{history_str or 'New Health Companion voice session.'}"
    )
    return instruction, resolved_sources


def generate_health_companion_chat_response(
    user_message: str,
    language: str,
    history: List[Dict[str, str]],
    compact_history_context: str,
    kb_terms: List[str],
    llm: LLMClient,
) -> Dict[str, Any]:
    """Generate grounded longitudinal Health Companion response for text/voice-fallback chat."""
    emergency = detect_emergency_intent(user_message)
    lang_label = LANGUAGE_NAMES.get(language, "English")

    kb_entries = retrieve_knowledge_for_terms(kb_terms + [user_message])
    kb_context, sources = build_knowledge_context_text(kb_entries)
    history_str = "\n".join(f"{h['role'].upper()}: {h['content']}" for h in history[-8:])

    system_prompt = (
        "You are MediLens AI+ Personal Health Companion (Longitudinal Health History Assistant).\n"
        f"Reply in {lang_label} ({language}). Accept questions in any supported Indian language or mixed everyday language.\n"
        "MANDATORY SAFETY & LONGITUDINAL GROUNDING RULES:\n"
        "1. Use ONLY the verified observations, trends, and report dates in the HEALTH HISTORY CONTEXT below. NEVER invent measurements, dates, units, or reference ranges.\n"
        "2. Preserve original biomarker names, values, units, report titles, and dates when citing records.\n"
        "3. NEVER mix incompatible units or different analytes; respect excluded/unverified notices and explicitly state when evidence is insufficient.\n"
        "4. Distinguish numerical changes from clinical improvement or deterioration; never assume different lab reference ranges are identical.\n"
        "5. NEVER diagnose diseases, prescribe medicines, or recommend dosage changes.\n"
        "6. If emergency symptoms are mentioned, prioritize advising immediate emergency medical care (112 / 108 in India).\n"
        "7. Return strictly valid JSON with keys: reply (string), referenced_tests (array of strings)."
    )

    user_prompt = (
        f"{compact_history_context}\n\n"
        f"TRUSTED MEDICAL REFERENCES:\n{kb_context}\n\n"
        f"RECENT CONVERSATION:\n{history_str}\n\n"
        f"USER QUESTION: {user_message}"
    )

    raw = llm.generate_text(system_prompt, user_prompt, json_mode=True)
    parsed = _parse_json_response(raw)

    reply_text = str(parsed.get("reply", "")).strip()
    if emergency:
        emergency_prefix = (
            "[URGENT SAFETY NOTICE] If you or someone else is experiencing chest pain, severe trouble "
            "breathing, fainting, heavy bleeding, or another medical emergency, please seek immediate "
            "in-person emergency care or call 112 / 108 in India.\n\n"
        )
        reply_text = emergency_prefix + reply_text

    return {
        "reply": reply_text,
        "emergency_triggered": emergency,
        "referenced_tests": [str(t) for t in (parsed.get("referenced_tests") or [])],
        "sources": [s.model_dump() for s in sources] if sources else [GENERAL_HEALTH_SOURCE.model_dump()],
    }


def generate_comparison_summary(
    comparable_text: str,
    non_comparable_notes: List[str],
    language: str,
    llm: LLMClient,
) -> str:
    lang_label = LANGUAGE_NAMES.get(language, "English")
    system_prompt = (
        "You are MediLens AI+ Health Progress Assistant.\n"
        f"Explain observed changes across historical reports in simple {lang_label} ({language}).\n"
        "STRICT RULES:\n"
        "1. Preserve exact numeric values, dates, and units.\n"
        "2. NEVER compare unrelated tests or different units.\n"
        "3. NEVER claim that a change proves a disease or recovery.\n"
        "4. Recommend discussing trends with a qualified clinician."
    )
    user_prompt = (
        f"COMPARABLE TEST SERIES:\n{comparable_text}\n\n"
        f"SEPARATED / NON-COMPARABLE NOTES:\n{non_comparable_notes}"
    )
    return llm.generate_text(system_prompt, user_prompt, json_mode=False)


def generate_trend_explanation(
    scope: str,
    canonical_name: Optional[str],
    verified_series: List[Dict[str, Any]],
    excluded_unverified_notes: List[str],
    incompatible_notes: List[str],
    missing_dates_count: int,
    language: str,
    llm: LLMClient,
) -> TrendExplainResponse:
    """
    Generate an educational longitudinal explanation strictly grounded in VERIFIED
    and unit-compatible observations. Never sends unverified observation values
    for confident interpretation and never calls the LLM when evidence is insufficient.
    """
    lang_label = LANGUAGE_NAMES.get(language, "English")

    factual_limitations: List[str] = []
    if excluded_unverified_notes:
        factual_limitations.append(
            f"{len(excluded_unverified_notes)} unverified or low-confidence observation(s) were excluded from confident trend analysis."
        )
    if incompatible_notes:
        factual_limitations.extend(incompatible_notes)
    if missing_dates_count > 0:
        factual_limitations.append(
            f"{missing_dates_count} observation(s) lacked a printed report date and used upload date as fallback."
        )
    if any(s.get("reference_ranges_differ") for s in verified_series):
        factual_limitations.append(
            "Different reports printed different laboratory reference ranges; lab ranges should not be assumed identical across facilities."
        )

    terms = [s.get("display_name", "") for s in verified_series if s.get("display_name")]
    if canonical_name:
        terms.append(canonical_name)
    kb_entries = retrieve_knowledge_for_terms(terms)
    kb_context, sources = build_knowledge_context_text(kb_entries)
    resolved_sources = sources if sources else [GENERAL_HEALTH_SOURCE]

    included_count = sum(len(s.get("points", [])) for s in verified_series)

    if not verified_series:
        reason = (
            "There are fewer than 2 verified, unit-compatible observations available for this trend. "
            "Unverified or incompatible readings are excluded from confident AI explanations."
        )
        if not factual_limitations:
            factual_limitations.append(reason)
        return TrendExplainResponse(
            scope=scope,
            canonical_name=canonical_name,
            language=language,
            evidence_sufficient=False,
            insufficient_evidence_reason=reason,
            summary=(
                "Not enough verified longitudinal records are available yet to explain a reliable trend. "
                "Upload additional clearly readable reports with dates, units, and printed reference ranges."
            ),
            what_changed=[],
            stable_values=[],
            discuss_with_doctor=[
                "Share your original lab printouts with your healthcare professional for accurate comparison."
            ],
            data_limitations=factual_limitations,
            included_observations_count=0,
            excluded_unverified_count=len(excluded_unverified_notes),
            excluded_unverified_notes=excluded_unverified_notes,
            sources=resolved_sources,
            disclaimer=EDUCATIONAL_DISCLAIMER,
        )

    series_blocks: List[str] = []
    for s in verified_series:
        pts_lines = []
        for p in s["points"]:
            date_note = p["report_date"] if p["has_report_date"] else f"{p['report_date']} (upload date fallback)"
            conv_part = ""
            if p.get("conversion_applied"):
                conv_part = f" [converted to {p['normalized_value_num']} {p['normalized_unit']} via {p['conversion_note']}]"
            ref_part = p.get("reference_range_raw") or "Not printed"
            pts_lines.append(
                f"  * Date: {date_note} | Report: {p['report_title']} (ID: {p['report_id']}) | "
                f"Original Value: {p['original_value_raw']} {p['original_unit']}{conv_part} | "
                f"Printed Ref Range: {ref_part} | Range Status: {p['abnormality_flag']}"
            )
        diff_str = f"Absolute change: {s['abs_diff']} {s['unit']}"
        if s.get("pct_diff") is not None:
            diff_str += f" ({s['pct_diff']}%)"
        elif s.get("pct_note"):
            diff_str += f" ({s['pct_note']})"
        series_blocks.append(
            f"- Biomarker: {s['display_name']} ({s['canonical_name']}) | Unit: {s['unit']} | "
            f"Direction: {s['direction']} | {diff_str} | "
            f"Lab Reference Ranges Differ: {s['reference_ranges_differ']}\n" + "\n".join(pts_lines)
        )

    system_prompt = (
        "You are MediLens AI+ Health Trend Intelligence Assistant.\n"
        f"Provide a calm, patient-friendly educational longitudinal explanation in {lang_label} ({language}).\n"
        "MANDATORY MEDICAL DATA INTEGRITY & SAFETY RULES:\n"
        "1. Use ONLY the VERIFIED LONGITUDINAL OBSERVATIONS provided below. NEVER invent measurements, dates, units, reference ranges, or clinical history.\n"
        "2. Preserve exact numbers, units, and dates alongside simple explanations.\n"
        "3. Explicitly distinguish a numerical increase or decrease from a clinically meaningful improvement or deterioration.\n"
        "4. NEVER assume different laboratory reference ranges are identical; mention when printed lab ranges differ.\n"
        "5. NEVER diagnose diseases, prescribe medications, or recommend dosage/treatment changes.\n"
        "6. Unverified or incompatible observations were ALREADY excluded by the system; do NOT speculate about them.\n"
        "7. Clearly state that trends are educational and do not replace professional medical interpretation.\n"
        "8. Return strictly valid JSON with keys:\n"
        "   - summary (string)\n"
        "   - what_changed (array of strings)\n"
        "   - stable_values (array of strings)\n"
        "   - discuss_with_doctor (array of strings)\n"
        "   - data_limitations (array of strings)"
    )

    user_prompt = (
        f"Target Language: {lang_label} ({language})\n"
        f"Analysis Scope: {scope}\n\n"
        f"VERIFIED LONGITUDINAL OBSERVATIONS:\n{chr(10).join(series_blocks)}\n\n"
        f"SYSTEM LIMITATION NOTES (factual):\n{chr(10).join('- ' + x for x in factual_limitations) or 'None'}\n\n"
        f"TRUSTED MEDICAL KNOWLEDGE REFERENCES:\n{kb_context}\n\n"
        "Generate a structured JSON educational trend explanation."
    )

    raw = llm.generate_text(system_prompt, user_prompt, json_mode=True)
    parsed = _parse_json_response(raw)

    ai_limitations = [str(x) for x in (parsed.get("data_limitations") or []) if str(x).strip()]
    merged_limitations = list(dict.fromkeys(ai_limitations + factual_limitations))
    if not merged_limitations:
        merged_limitations = [
            "Lab trends must be interpreted by a qualified clinician alongside symptoms, medications, and laboratory methods."
        ]

    return TrendExplainResponse(
        scope=scope,
        canonical_name=canonical_name,
        language=language,
        evidence_sufficient=True,
        insufficient_evidence_reason=None,
        summary=str(parsed.get("summary", "")).strip()
        or "Educational summary of your verified longitudinal lab observations.",
        what_changed=[str(x) for x in (parsed.get("what_changed") or []) if str(x).strip()],
        stable_values=[str(x) for x in (parsed.get("stable_values") or []) if str(x).strip()],
        discuss_with_doctor=[
            str(x) for x in (parsed.get("discuss_with_doctor") or []) if str(x).strip()
        ],
        data_limitations=merged_limitations,
        included_observations_count=included_count,
        excluded_unverified_count=len(excluded_unverified_notes),
        excluded_unverified_notes=excluded_unverified_notes,
        sources=resolved_sources,
        disclaimer=EDUCATIONAL_DISCLAIMER,
    )
