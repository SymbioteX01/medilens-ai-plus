import io
from PIL import Image

from tests.conftest import make_synthetic_report_pdf, make_synthetic_report_png
from tests.test_auth import register_and_get_headers


def test_valid_pdf_extraction_and_reference_ranges(test_env):
    client = test_env["client"]
    headers, _ = register_and_get_headers(client, email="pdf@example.com")

    pdf_bytes = make_synthetic_report_pdf()
    resp = client.post(
        "/api/reports/upload",
        headers=headers,
        files={"file": ("cbc_demo.pdf", pdf_bytes, "application/pdf")},
        data={"title": "CBC Demo Report"},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["report_date"] == "2026-10-15"
    assert data["extraction_confidence"] >= 0.85
    assert data["extraction_status"] == "verified"

    hb = next(m for m in data["measurements"] if m["canonical_name"] == "hemoglobin")
    assert hb["measured_value_raw"] == "10"
    assert hb["unit"] == "g/dL"
    assert hb["reference_range_raw"] == "12.0 - 15.5"
    assert hb["abnormality_flag"] == "outside_range"

    wbc = next(m for m in data["measurements"] if m["canonical_name"] == "wbc_count")
    assert wbc["abnormality_flag"] == "normal"


def test_valid_png_ocr_extraction(test_env):
    client = test_env["client"]
    headers, _ = register_and_get_headers(client, email="png@example.com")

    png_bytes = make_synthetic_report_png()
    resp = client.post(
        "/api/reports/upload",
        headers=headers,
        files={"file": ("scan_demo.png", png_bytes, "image/png")},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert "Hemoglobin" in data["raw_extracted_text"] or len(data["measurements"]) >= 1


def test_invalid_files_and_unreadable_blank_image(test_env):
    client = test_env["client"]
    headers, _ = register_and_get_headers(client, email="invalid@example.com")

    # Wrong extension rejected
    r1 = client.post(
        "/api/reports/upload",
        headers=headers,
        files={"file": ("notes.txt", b"Hemoglobin 10 g/dL", "text/plain")},
    )
    assert r1.status_code == 400

    # Spoofed magic bytes rejected
    r2 = client.post(
        "/api/reports/upload",
        headers=headers,
        files={"file": ("fake.pdf", b"NOT A REAL PDF", "application/pdf")},
    )
    assert r2.status_code == 400

    # Blank unreadable PNG marked low_confidence rather than crashing or inventing data
    blank_img = Image.new("RGB", (300, 120), color="white")
    buf = io.BytesIO()
    blank_img.save(buf, format="PNG")
    r3 = client.post(
        "/api/reports/upload",
        headers=headers,
        files={"file": ("blank.png", buf.getvalue(), "image/png")},
    )
    assert r3.status_code == 200
    assert r3.json()["extraction_status"] == "low_confidence"
    assert r3.json()["measurements"] == []


def test_missing_reference_range_marks_uncertain(test_env):
    client = test_env["client"]
    headers, _ = register_and_get_headers(client, email="uncertain@example.com")

    pdf_bytes = make_synthetic_report_pdf(
        [
            "DEMO DATA REPORT",
            "Hemoglobin    10.5    g/dL",
        ]
    )
    resp = client.post(
        "/api/reports/upload",
        headers=headers,
        files={"file": ("missing_range.pdf", pdf_bytes, "application/pdf")},
    )
    assert resp.status_code == 200
    m = resp.json()["measurements"][0]
    assert m["abnormality_flag"] == "uncertain"
    assert m["is_uncertain"] is True


def test_indian_lakh_numbers_one_sided_ranges_and_duplicate_upload(test_env):
    client = test_env["client"]
    headers, _ = register_and_get_headers(client, email="indianlab@example.com")

    pdf_bytes = make_synthetic_report_pdf(
        [
            "DEMO DATA LIPID & CBC",
            "Report Date: 2026-11-20",
            "Platelet Count       1,50,000   /cumm   1,50,000 - 4,50,000",
            "Total Cholesterol    215        mg/dL   < 200",
            "HDL Cholesterol      48         mg/dL   > 40",
        ]
    )
    first = client.post(
        "/api/reports/upload",
        headers=headers,
        files={"file": ("indian_lipid.pdf", pdf_bytes, "application/pdf")},
    )
    assert first.status_code == 200, first.text
    measurements = {m["canonical_name"]: m for m in first.json()["measurements"]}

    assert measurements["platelet_count"]["measured_value_num"] == 150000.0
    assert measurements["platelet_count"]["abnormality_flag"] == "normal"

    assert measurements["total_cholesterol"]["measured_value_num"] == 215.0
    assert measurements["total_cholesterol"]["reference_range_raw"] == "< 200"
    assert measurements["total_cholesterol"]["abnormality_flag"] == "outside_range"

    assert measurements["hdl_cholesterol"]["measured_value_num"] == 48.0
    assert measurements["hdl_cholesterol"]["reference_range_raw"] == "> 40"
    assert measurements["hdl_cholesterol"]["abnormality_flag"] == "normal"

    # Duplicate upload returns 409 Conflict instead of creating duplicate history
    dup = client.post(
        "/api/reports/upload",
        headers=headers,
        files={"file": ("indian_lipid.pdf", pdf_bytes, "application/pdf")},
    )
    assert dup.status_code == 409

    # Oversized (> 10 MB) upload rejected with 413
    oversized = b"%PDF-1.4\n" + (b"0" * (11 * 1024 * 1024))
    too_big = client.post(
        "/api/reports/upload",
        headers=headers,
        files={"file": ("huge.pdf", oversized, "application/pdf")},
    )
    assert too_big.status_code == 413
