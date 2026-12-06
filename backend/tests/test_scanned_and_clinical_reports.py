import io
import cv2
import fitz
import numpy as np
from PIL import Image, ImageDraw, ImageFont

from app.services.medical_extractor import classify_medical_report, extract_structured_medical_data
from tests.conftest import make_synthetic_report_pdf
from tests.test_auth import register_and_get_headers


def _load_font(size: int = 24):
    for name in ("arial.ttf", "DejaVuSans.ttf", "cour.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default()


def _make_gastroscopy_report_image(
    lines: list[str] | None = None,
    rotate_deg: int = 0,
    skew_deg: float = 0.0,
    photographed_style: bool = False,
    low_quality: bool = False,
    exif_orientation: int | None = None,
    fmt: str = "JPEG",
) -> bytes:
    if lines is None:
        lines = [
            "SYNTHETIC CITY GASTRO CENTRE",
            "UPPER GI ENDOSCOPY / GASTROSCOPY REPORT",
            "Patient Name: Demo Subject   Age: 34Y",
            "Report Date: 2026-11-18",
            "Procedure Name: Upper GI Endoscopy (Gastroscopy)",
            "Indication: Epigastric discomfort and acid reflux",
            "Oesophagus: Normal mucosa, Z-line at 38 cm, no erosions.",
            "Stomach: Mild antral erythema and mucosal edema noted.",
            "Duodenum: D1 and D2 normal mucosa, no ulcer.",
            "Impression: Mild antral gastritis; normal oesophagus and duodenum.",
            "Recommendations: Clinical correlation with gastroenterologist; H. pylori RUT pending.",
        ]

    font = _load_font(22)
    img = Image.new("RGB", (1100, 720), color=(248, 248, 244))
    draw = ImageDraw.Draw(img)
    y = 40
    for ln in lines:
        draw.text((45, y), ln, fill=(20, 20, 20), font=font)
        y += 52

    arr = np.array(img)
    if photographed_style:
        # Simulate uneven camera lighting gradient + subtle dark table border + sensor noise
        h, w = arr.shape[:2]
        grad = np.linspace(0.72, 1.0, w, dtype=np.float32)[None, :]
        arr = np.clip(arr.astype(np.float32) * grad[:, :, None], 0, 255).astype(np.uint8)
        # Add dark border margin around the paper sheet
        bordered = np.full((h + 140, w + 140, 3), 42, dtype=np.uint8)
        bordered[70 : 70 + h, 70 : 70 + w] = arr
        arr = bordered

    if skew_deg != 0.0:
        h, w = arr.shape[:2]
        M = cv2.getRotationMatrix2D((w / 2.0, h / 2.0), skew_deg, 1.0)
        arr = cv2.warpAffine(arr, M, (w, h), borderValue=(245, 245, 240))

    if low_quality:
        arr = cv2.GaussianBlur(arr, (5, 5), 1.4)
        rng = np.random.default_rng(42)
        noise = rng.integers(-18, 19, size=arr.shape, dtype=np.int16)
        arr = np.clip(arr.astype(np.int16) + noise, 0, 255).astype(np.uint8)

    out_img = Image.fromarray(arr)
    if rotate_deg:
        out_img = out_img.rotate(rotate_deg, expand=True)

    buf = io.BytesIO()
    save_kwargs = {}
    if fmt.upper() == "JPEG":
        save_kwargs["quality"] = 55 if low_quality else 92
        if exif_orientation is not None:
            exif = out_img.getexif()
            exif[274] = exif_orientation
            save_kwargs["exif"] = exif.tobytes()
    out_img.save(buf, format=fmt, **save_kwargs)
    return buf.getvalue()


def _image_bytes_to_pdf(img_bytes: bytes) -> bytes:
    doc = fitz.open()
    with Image.open(io.BytesIO(img_bytes)) as im:
        w, h = im.size
    page = doc.new_page(width=max(595, w * 0.6), height=max(420, h * 0.6))
    page.insert_image(page.rect, stream=img_bytes)
    return doc.tobytes()


def test_digital_pdf_detection_and_metadata(test_env):
    client = test_env["client"]
    headers, _ = register_and_get_headers(client, email="digpdf@example.com")

    pdf_bytes = make_synthetic_report_pdf()
    resp = client.post(
        "/api/reports/upload",
        headers=headers,
        files={"file": ("cbc_digital.pdf", pdf_bytes, "application/pdf")},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["document_type"] == "digital_pdf"
    assert data["report_category"] == "blood_investigation"
    assert data["page_count"] == 1
    assert data["measurements"][0]["page_number"] == 1
    assert data["measurements"][0]["original_text"]


def test_scanned_pdf_ocr_and_photographed_pdf_detection(test_env):
    client = test_env["client"]
    headers, _ = register_and_get_headers(client, email="scanpdf@example.com")

    # 1. Scanned PDF (clean rendered page image embedded in PDF, zero digital text layer)
    clean_img = _make_gastroscopy_report_image(
        lines=[
            "DEMO SCAN LAB REPORT",
            "Report Date: 2026-10-20",
            "Hemoglobin    11.2    g/dL    12.0 - 15.5",
            "WBC Count     6800    /cumm   4000 - 11000",
        ],
        fmt="PNG",
    )
    scanned_pdf = _image_bytes_to_pdf(clean_img)
    r_scan = client.post(
        "/api/reports/upload",
        headers=headers,
        files={"file": ("scanned_cbc.pdf", scanned_pdf, "application/pdf")},
    )
    assert r_scan.status_code == 200, r_scan.text
    scan_data = r_scan.json()
    assert scan_data["document_type"] in ("scanned_pdf", "photographed_pdf")
    assert scan_data["report_category"] == "blood_investigation"
    assert any(m["canonical_name"] == "hemoglobin" for m in scan_data["measurements"])

    # 2. Photographed gastroscopy document embedded inside PDF
    photo_img = _make_gastroscopy_report_image(photographed_style=True, fmt="JPEG")
    photo_pdf = _image_bytes_to_pdf(photo_img)
    r_photo_pdf = client.post(
        "/api/reports/upload",
        headers=headers,
        files={"file": ("photo_gastro_in_pdf.pdf", photo_pdf, "application/pdf")},
    )
    assert r_photo_pdf.status_code == 200, r_photo_pdf.text
    p_data = r_photo_pdf.json()
    assert p_data["document_type"] == "photographed_pdf"
    assert p_data["report_category"] == "upper_gi_endoscopy"
    sec_keys = {s["section_key"] for s in p_data["structured_sections"]}
    assert {"oesophagus_findings", "stomach_findings", "duodenum_findings", "impression"} <= sec_keys


    # 3. Mobile-downloaded scanned PDF with spaces/parentheses in filename and zero selectable text
    mobile_scan_img = _make_gastroscopy_report_image(
        lines=[
            "DIAGNOSTIC LABORATORY",
            "Report Date: 2026-12-01",
            "Hemoglobin    10.8    g/dL    12.0 - 15.5",
            "Fasting Blood Sugar    98    mg/dL    70 - 100",
        ],
        fmt="JPEG",
    )
    mobile_scan_pdf = _image_bytes_to_pdf(mobile_scan_img)
    r_mobile_pdf = client.post(
        "/api/reports/upload",
        headers=headers,
        files={"file": ("53908 (2).pdf", mobile_scan_pdf, "application/pdf")},
    )
    assert r_mobile_pdf.status_code == 200, r_mobile_pdf.text
    m_data = r_mobile_pdf.json()
    assert m_data["file_name"] == "53908 (2).pdf"
    assert m_data["file_type"] == "pdf"
    assert m_data["document_type"] in ("scanned_pdf", "photographed_pdf")
    assert any(m["canonical_name"] == "hemoglobin" for m in m_data["measurements"])
    assert m_data["extraction_confidence"] > 0.5

    # 4. Multi-page scanned-only PDF (zero selectable text across all pages)
    multi_scan = fitz.open()
    for pg_idx, pg_lines in enumerate(
        [
            ["UPPER GI ENDOSCOPY REPORT", "Oesophagus: Normal mucosa."],
            ["Stomach: Mild antral erythema noted.", "Duodenum: D1 normal."],
            ["Impression: Mild antral gastritis."],
        ],
        start=1,
    ):
        pg_img = _make_gastroscopy_report_image(lines=pg_lines, fmt="PNG")
        pg = multi_scan.new_page(width=700, height=450)
        pg.insert_image(pg.rect, stream=pg_img)
    r_multi_scan = client.post(
        "/api/reports/upload",
        headers=headers,
        files={"file": ("scanned_3page.pdf", multi_scan.tobytes(), "application/pdf")},
    )
    assert r_multi_scan.status_code == 200, r_multi_scan.text
    ms_data = r_multi_scan.json()
    assert ms_data["document_type"] == "scanned_pdf"
    assert ms_data["page_count"] == 3
    assert ms_data["report_category"] == "upper_gi_endoscopy"
    ms_keys = {s["section_key"]: s for s in ms_data["structured_sections"]}
    assert ms_keys["oesophagus_findings"]["page_number"] == 1
    assert ms_keys["stomach_findings"]["page_number"] == 2
    assert ms_keys["impression"]["page_number"] == 3


def test_photographed_gastroscopy_image_acceptance_and_ai_explanation(test_env):
    """
    Acceptance criterion: one-page photographed gastroscopy report processed through
    existing upload workflow, classified as endoscopy, structured sections extracted,
    and AI explanation separates documented findings from plain-language explanation.
    """
    client = test_env["client"]
    fake_llm = test_env["fake_llm"]
    headers, _ = register_and_get_headers(client, email="gastro@example.com")

    gastro_jpg = _make_gastroscopy_report_image(photographed_style=True, skew_deg=2.5, fmt="JPEG")
    up = client.post(
        "/api/reports/upload",
        headers=headers,
        files={"file": ("gastroscopy_photo.jpg", gastro_jpg, "image/jpeg")},
    )
    assert up.status_code == 200, up.text
    rep = up.json()

    assert rep["document_type"] == "image_photo"
    assert rep["report_category"] == "upper_gi_endoscopy"
    assert rep["report_category_label"] == "Upper GI Endoscopy / Gastroscopy"
    assert rep["report_date"] == "2026-11-18"

    by_key = {s["section_key"]: s for s in rep["structured_sections"]}
    assert "procedure_name" in by_key
    assert "oesophagus_findings" in by_key
    assert "stomach_findings" in by_key
    assert "duodenum_findings" in by_key
    assert "impression" in by_key
    assert "recommendations" in by_key
    assert "clinical_terminology" in by_key
    assert "antral" in by_key["stomach_findings"]["extracted_value"].lower()
    assert by_key["stomach_findings"]["original_text"]
    assert by_key["stomach_findings"]["page_number"] == 1

    # Generate AI explanation
    exp_resp = client.post(
        f"/api/reports/{rep['id']}/explain",
        headers=headers,
        json={"language": "en"},
    )
    assert exp_resp.status_code == 200, exp_resp.text
    exp = exp_resp.json()
    assert len(exp["section_notes"]) >= 1
    assert exp["section_notes"][0]["documented_finding"]
    assert exp["section_notes"][0]["plain_explanation"]
    assert len(exp["terminology_glossary"]) >= 1
    # Verify prompt enforces non-diagnostic, photo-non-inference, and uncertainty preservation rules
    sys_prompt = fake_llm.calls[-1]["system"]
    assert "NEVER infer diseases" in sys_prompt
    assert "endoscopy photographs" in sys_prompt

    # Explain Anything works on endoscopy clinical terms/sections too
    term_resp = client.post(
        f"/api/reports/{rep['id']}/explain-term",
        headers=headers,
        json={"term": "Antral erythema", "section_id": by_key["stomach_findings"]["id"], "language": "en"},
    )
    assert term_resp.status_code == 200, term_resp.text
    assert term_resp.json()["what_it_means"]

    # PDF export works cleanly for endoscopy report
    pdf_resp = client.get(f"/api/reports/{rep['id']}/export-pdf", headers=headers)
    assert pdf_resp.status_code == 200
    assert pdf_resp.content.startswith(b"%PDF")


def test_multipage_hybrid_pdf_preserves_all_pages_and_page_references(test_env):
    client = test_env["client"]
    headers, _ = register_and_get_headers(client, email="multipage@example.com")

    doc = fitz.open()
    # Page 1: digital text
    p1 = doc.new_page()
    p1.insert_text((50, 60), "UPPER GI ENDOSCOPY REPORT", fontsize=12)
    p1.insert_text((50, 85), "Report Date: 2026-10-05", fontsize=11)
    p1.insert_text((50, 110), "Oesophagus: Normal esophageal mucosa.", fontsize=11)
    # Page 2: scanned/image page (no digital text layer)
    p2_img = _make_gastroscopy_report_image(
        lines=[
            "Stomach: Mild erythema in gastric antrum.",
            "Duodenum: Normal D1 and D2.",
        ],
        fmt="PNG",
    )
    p2 = doc.new_page(width=700, height=450)
    p2.insert_image(p2.rect, stream=p2_img)
    # Page 3: digital text
    p3 = doc.new_page()
    p3.insert_text((50, 60), "Impression: Mild antral gastritis.", fontsize=11)
    p3.insert_text((50, 85), "Recommendations: Follow up with gastroenterologist.", fontsize=11)

    resp = client.post(
        "/api/reports/upload",
        headers=headers,
        files={"file": ("multi_gastro.pdf", doc.tobytes(), "application/pdf")},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["document_type"] == "mixed_pdf"
    assert data["page_count"] == 3
    by_key = {s["section_key"]: s for s in data["structured_sections"]}
    assert by_key["oesophagus_findings"]["page_number"] == 1
    assert by_key["stomach_findings"]["page_number"] == 2
    assert by_key["impression"]["page_number"] == 3


def test_rotated_skewed_and_android_compatible_uploads(test_env):
    client = test_env["client"]
    headers, _ = register_and_get_headers(client, email="android@example.com")

    # 1. Rotated 90 degrees + Android uppercase .JPG extension
    rot90_jpg = _make_gastroscopy_report_image(
        lines=[
            "GASTROSCOPY REPORT",
            "Oesophagus: Normal.",
            "Stomach: Mild gastritis.",
            "Impression: Mild gastritis.",
        ],
        rotate_deg=90,
        fmt="JPEG",
    )
    r1 = client.post(
        "/api/reports/upload",
        headers=headers,
        files={"file": ("IMG_20261206_145500.JPG", rot90_jpg, "image/jpeg")},
    )
    assert r1.status_code == 200, r1.text
    d1 = r1.json()
    assert d1["report_category"] == "upper_gi_endoscopy"
    assert "stomach" in d1["raw_extracted_text"].lower()

    # 2. Android content:// picker file with NO extension in filename + EXIF orientation=6 + skewed
    exif_rot_jpg = _make_gastroscopy_report_image(
        lines=[
            "ULTRASOUND ABDOMEN REPORT",
            "Study: Ultrasound Whole Abdomen",
            "Findings: Liver normal in size and echotexture.",
            "Impression: Normal abdominal ultrasound study.",
        ],
        rotate_deg=90,
        exif_orientation=6,
        fmt="JPEG",
    )
    r2 = client.post(
        "/api/reports/upload",
        headers=headers,
        files={"file": ("document", exif_rot_jpg, "image/jpeg")},
    )
    assert r2.status_code == 200, r2.text
    d2 = r2.json()
    assert d2["file_type"] == "jpg"
    assert d2["report_category"] == "ultrasound"

    # 3. Low quality blurry/noisy scan handled gracefully without crashing or inventing data
    low_q = _make_gastroscopy_report_image(
        lines=[
            "ENDOSCOPY REPORT",
            "Stomach: Mild erythema",
        ],
        low_quality=True,
        fmt="JPEG",
    )
    r3 = client.post(
        "/api/reports/upload",
        headers=headers,
        files={"file": ("low_quality_scan.jpeg", low_q, "image/jpeg")},
    )
    assert r3.status_code == 200, r3.text
    assert r3.json()["file_type"] == "jpeg"


def test_ocr_uncertainty_marking_and_user_correction_workflow(test_env):
    client = test_env["client"]
    headers_owner, _ = register_and_get_headers(client, email="verify_owner@example.com")
    headers_other, _ = register_and_get_headers(client, email="verify_other@example.com")

    # Unit-test low-confidence OCR extraction marks fields uncertain and retains original text
    low_conf_res = extract_structured_medical_data(
        raw_text="Oesophagus: Normal mucosa\nStomach: M1ld antr@l ~~~ er??thema\nImpression: Antral gastritis",
        ocr_confidence=0.54,
    )
    assert low_conf_res.report_category == "upper_gi_endoscopy"
    stomach_sec = next(s for s in low_conf_res.structured_sections if s.section_key == "stomach_findings")
    assert stomach_sec.is_uncertain is True
    assert stomach_sec.verification_status == "uncertain"
    assert "M1ld antr@l" in stomach_sec.original_text

    # Upload an image/PDF report and correct its section via PATCH /fields
    gastro_png = _make_gastroscopy_report_image(fmt="PNG")
    up = client.post(
        "/api/reports/upload",
        headers=headers_owner,
        files={"file": ("gastro_verify.png", gastro_png, "image/png")},
    )
    assert up.status_code == 200
    rep = up.json()
    rep_id = rep["id"]
    target_sec = next(s for s in rep["structured_sections"] if s["section_key"] == "stomach_findings")

    # Other user cannot modify owner's report
    forbidden = client.patch(
        f"/api/reports/{rep_id}/fields",
        headers=headers_other,
        json={"sections": [{"id": target_sec["id"], "extracted_value": "Tampered", "confirm_verified": True}]},
    )
    assert forbidden.status_code == 404

    # Owner corrects and verifies section
    patched = client.patch(
        f"/api/reports/{rep_id}/fields",
        headers=headers_owner,
        json={
            "report_date": "2026-11-19",
            "sections": [
                {
                    "id": target_sec["id"],
                    "extracted_value": "Mild antral erythema confirmed from printout.",
                    "confirm_verified": True,
                }
            ],
        },
    )
    assert patched.status_code == 200, patched.text
    updated = patched.json()
    assert updated["report_date"] == "2026-11-19"
    updated_sec = next(s for s in updated["structured_sections"] if s["id"] == target_sec["id"])
    assert updated_sec["extracted_value"] == "Mild antral erythema confirmed from printout."
    assert updated_sec["verification_status"] == "user_corrected"
    assert updated_sec["is_uncertain"] is False
    # Original OCR text is preserved intact
    assert updated_sec["original_text"] == target_sec["original_text"]


def test_unsupported_corrupted_and_encrypted_files_return_actionable_errors(test_env):
    client = test_env["client"]
    headers, _ = register_and_get_headers(client, email="corrupt@example.com")

    # HEIC rejected with actionable guidance
    heic_bytes = b"\x00\x00\x00\x18ftypheic\x00\x00\x00\x00"
    r_heic = client.post(
        "/api/reports/upload",
        headers=headers,
        files={"file": ("photo.heic", heic_bytes, "image/heic")},
    )
    assert r_heic.status_code == 400
    assert "jpg" in r_heic.json()["detail"].lower()

    # Corrupted JPEG (valid magic bytes, broken body)
    r_bad_jpg = client.post(
        "/api/reports/upload",
        headers=headers,
        files={"file": ("broken.jpg", b"\xff\xd8\xff\xe0CORRUPT_BODY", "image/jpeg")},
    )
    assert r_bad_jpg.status_code == 400
    assert "corrupted" in r_bad_jpg.json()["detail"].lower()

    # Corrupted PDF (valid %PDF header, broken structure)
    r_bad_pdf = client.post(
        "/api/reports/upload",
        headers=headers,
        files={"file": ("broken.pdf", b"%PDF-1.4\nBROKEN_OBJECT_STREAM", "application/pdf")},
    )
    assert r_bad_pdf.status_code == 400
    assert "corrupted" in r_bad_pdf.json()["detail"].lower()

    # Empty file
    r_empty = client.post(
        "/api/reports/upload",
        headers=headers,
        files={"file": ("empty.png", b"", "image/png")},
    )
    assert r_empty.status_code == 400
    assert "empty" in r_empty.json()["detail"].lower()

    # Encrypted / password-protected PDF
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((50, 50), "Confidential Report")
    enc_pdf = doc.tobytes(encryption=fitz.PDF_ENCRYPT_AES_256, owner_pw="owner123", user_pw="user123")
    r_enc = client.post(
        "/api/reports/upload",
        headers=headers,
        files={"file": ("locked.pdf", enc_pdf, "application/pdf")},
    )
    assert r_enc.status_code == 400
    assert "password" in r_enc.json()["detail"].lower()


def test_classification_covers_all_clinical_categories():
    samples = [
        ("Upper GI Endoscopy: Oesophagus normal, Stomach antral erythema, Duodenum D1 normal", "upper_gi_endoscopy"),
        ("Colonoscopy Report: Rectum normal, Descending colon and caecum visualized, terminal ileum normal", "colonoscopy"),
        ("Histopathology Biopsy Report: Specimen gastric antral mucosa. Gross description & Microscopic examination.", "histopathology_biopsy"),
        ("Ultrasound Abdomen: USG shows normal liver echotexture and gall bladder", "ultrasound"),
        ("X-Ray Chest PA view: Lung fields clear, costophrenic angles sharp, cardiothoracic ratio normal", "xray"),
        ("MRI Brain with T1 weighted, T2 weighted and FLAIR axial sequences", "ct_mri"),
        ("12-lead ECG: Normal sinus rhythm, heart rate 74 bpm, PR interval 160 ms, no ST-T changes", "ecg"),
        ("Complete Blood Count: Hemoglobin 13.5 g/dL, WBC Count 6200 /cumm, Serum reference range", "blood_investigation"),
        ("Outpatient Discharge Summary: Patient advised rest and follow up next week.", "other_clinical"),
    ]
    for text, expected_cat in samples:
        cat, _ = classify_medical_report(text)
        assert cat == expected_cat
