import io
import json
import os
import tempfile
from pathlib import Path
from typing import Generator

import fitz
import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

from app.api.deps import get_llm_client, get_storage
from app.core.config import Settings, get_settings
from app.db.base import Base, create_db_engine, get_db
from app.db.storage import LocalStorageBackend
from app.main import create_app
from sqlalchemy.orm import sessionmaker


class FakeGroundedLLM:
    """Deterministic test double used only inside pytest to test AI orchestration without external API calls."""

    def __init__(self) -> None:
        self.calls = []

    def generate_text(self, system_prompt: str, user_prompt: str, json_mode: bool = False) -> str:
        self.calls.append({"system": system_prompt, "user": user_prompt, "json_mode": json_mode})

        if "Explain Anything" in system_prompt:
            return json.dumps(
                {
                    "what_it_means": "Hemoglobin is a protein in red blood cells.",
                    "body_role": "It carries oxygen from lungs to the rest of the body.",
                    "why_measured": "Doctors measure it to check oxygen-carrying capacity.",
                    "what_report_says": "Your report lists Hemoglobin as 10 g/dL.",
                    "range_relationship": "10 g/dL is below this report's printed reference range (12.0 - 15.5).",
                    "doctor_clarifications": [
                        "Ask your doctor what could explain a value below this lab's range."
                    ],
                    "uncertainty_note": "One lab test alone does not diagnose a condition.",
                }
            )

        if "Personal Health Companion" in system_prompt:
            return json.dumps(
                {
                    "reply": "Across your verified medical reports, Hemoglobin changed numerically from 10.0 g/dL to 11.5 g/dL. Unverified or incompatible records were excluded from confident conclusions. Please discuss these trends with your doctor.",
                    "referenced_tests": ["Hemoglobin"],
                }
            )

        if "Multilingual Health Assistant" in system_prompt:
            return json.dumps(
                {
                    "reply": "Based on your uploaded report, Hemoglobin is 10 g/dL (below 12.0 - 15.5). Educational info only; consult a doctor.",
                    "referenced_tests": ["Hemoglobin"],
                }
            )

        if "Health Progress Assistant" in system_prompt:
            return "Hemoglobin changed from 10 g/dL to 11.5 g/dL across the selected dates. Please review this trend with your doctor."

        if "Health Trend Intelligence Assistant" in system_prompt:
            return json.dumps(
                {
                    "summary": "This educational summary highlights verified changes across your available lab records without diagnosing.",
                    "what_changed": [
                        "Hemoglobin changed numerically from 10 g/dL to 11.5 g/dL across the recorded dates; a numerical shift alone requires clinician context to interpret."
                    ],
                    "stable_values": [
                        "Platelet values remained relatively steady across the verified records."
                    ],
                    "discuss_with_doctor": [
                        "Ask your doctor how these numerical changes relate to your symptoms and lab reference ranges."
                    ],
                    "data_limitations": [
                        "Only verified observations were evaluated; clinical history is not included."
                    ],
                }
            )

        # Report explanation JSON
        has_sections = "No narrative or anatomical clinical sections" not in user_prompt
        return json.dumps(
            {
                "summary": "This educational summary explains your uploaded report findings in simple terms. A qualified clinician must interpret these findings alongside your symptoms.",
                "key_takeaways": [
                    "Findings from the report are preserved alongside plain-language definitions."
                ],
                "measurement_notes": [
                    {
                        "test_name": "Hemoglobin",
                        "plain_explanation": "Hemoglobin carries oxygen inside red blood cells.",
                        "range_context": "Your value 10 g/dL is below this report's range (12.0 - 15.5).",
                        "uncertainty_note": None,
                    }
                ]
                if not has_sections
                else [],
                "section_notes": [
                    {
                        "section_label": "Stomach Findings",
                        "documented_finding": "Antral erythema noted on mucosa.",
                        "plain_explanation": "Redness was observed in the lower part of the stomach lining; your doctor determines its clinical significance.",
                        "terminology_explained": "Erythema means redness of the lining; antrum is the lower portion of the stomach.",
                        "uncertainty_note": "Verify any low-confidence OCR lines against the original document." if "UNCERTAIN OCR" in user_prompt else None,
                    }
                ]
                if has_sections
                else [],
                "terminology_glossary": [
                    {
                        "term": "Antral erythema",
                        "simple_meaning": "Redness in the lower stomach lining (antrum).",
                        "context_in_report": "Documented under Stomach Findings.",
                    }
                ]
                if has_sections
                else [],
                "questions_for_doctor": [
                    "Should these findings be reviewed alongside biopsy results or symptoms?"
                ],
                "limitations_and_uncertainty": "Educational awareness only; a qualified clinician must interpret the findings.",
            }
        )


def make_synthetic_report_pdf(
    lines: list[str] | None = None,
) -> bytes:
    if lines is None:
        lines = [
            "DEMO DATA - SYNTHETIC LAB REPORT",
            "Patient Name: Demo Patient",
            "Report Date: 2026-10-15",
            "Test Name          Result    Unit       Reference Range",
            "Hemoglobin         10        g/dL       12.0 - 15.5",
            "WBC Count          7200      /cumm      4000 - 11000",
            "Platelet Count     240000    /cumm      150000 - 450000",
        ]
    doc = fitz.open()
    page = doc.new_page()
    y = 60
    for line in lines:
        page.insert_text((50, y), line, fontsize=11, fontname="cour")
        y += 22
    return doc.tobytes()


def make_synthetic_report_png(lines: list[str] | None = None) -> bytes:
    if lines is None:
        lines = [
            "DEMO DATA LAB REPORT",
            "Report Date: 2026-11-01",
            "Hemoglobin   11.5   g/dL   12.0 - 15.5",
            "Fasting Blood Sugar   96   mg/dL   70 - 100",
        ]
    img = Image.new("RGB", (900, 360), color="white")
    draw = ImageDraw.Draw(img)
    y = 30
    for line in lines:
        draw.text((40, y), line, fill="black")
        y += 42
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


@pytest.fixture()
def test_env() -> Generator[dict, None, None]:
    with tempfile.TemporaryDirectory() as tmpdir:
        db_path = Path(tmpdir) / "test.db"
        storage_dir = Path(tmpdir) / "storage"
        db_url = f"sqlite:///{db_path.as_posix()}"

        test_settings = Settings(
            app_env="test",
            auth_provider="local",
            database_url=db_url,
            storage_backend="local",
            local_storage_dir=str(storage_dir),
            local_jwt_secret="pytest-secret-key-at-least-32-bytes-long",
            gemini_api_key="",
            openai_api_key="",
            rate_limit_uploads_per_hour=100,
            rate_limit_ai_per_hour=200,
        )

        engine = create_db_engine(db_url)
        TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
        Base.metadata.create_all(bind=engine)

        app = create_app()
        fake_llm = FakeGroundedLLM()
        storage = LocalStorageBackend(str(storage_dir))

        def override_get_db():
            db = TestingSessionLocal()
            try:
                yield db
            finally:
                db.close()

        app.dependency_overrides[get_db] = override_get_db
        app.dependency_overrides[get_settings] = lambda: test_settings
        app.dependency_overrides[get_storage] = lambda: storage
        app.dependency_overrides[get_llm_client] = lambda: fake_llm

        with TestClient(app) as client:
            yield {
                "client": client,
                "app": app,
                "settings": test_settings,
                "fake_llm": fake_llm,
                "storage": storage,
            }

        engine.dispose()
