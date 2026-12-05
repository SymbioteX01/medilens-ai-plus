from tests.conftest import make_synthetic_report_pdf
from tests.test_auth import register_and_get_headers


def test_report_comparison_separates_incompatible_units_and_exports_pdf(test_env):
    client = test_env["client"]
    headers, _ = register_and_get_headers(client, email="compare@example.com")

    pdf1 = make_synthetic_report_pdf(
        [
            "DEMO DATA REPORT 1",
            "Report Date: 2026-08-01",
            "Hemoglobin   10.0   g/dL   12.0 - 15.5",
            "WBC Count    7000   /cumm  4000 - 11000",
        ]
    )
    pdf2 = make_synthetic_report_pdf(
        [
            "DEMO DATA REPORT 2",
            "Report Date: 2026-10-01",
            "Hemoglobin   11.5   g/dL   12.0 - 15.5",
            "WBC Count    7.5    10^3/µL   4.0 - 11.0",
        ]
    )

    r1 = client.post(
        "/api/reports/upload",
        headers=headers,
        files={"file": ("aug.pdf", pdf1, "application/pdf")},
    ).json()
    r2 = client.post(
        "/api/reports/upload",
        headers=headers,
        files={"file": ("oct.pdf", pdf2, "application/pdf")},
    ).json()

    comp = client.post(
        "/api/reports/compare",
        headers=headers,
        json={"report_ids": [r1["id"], r2["id"]], "language": "en", "include_ai_summary": True},
    )
    assert comp.status_code == 200, comp.text
    body = comp.json()

    # Hemoglobin matched (both g/dL), while WBC with incompatible units (/cumm vs 10^3/µL) separated
    assert len(body["comparable_series"]) == 1
    assert body["comparable_series"][0]["canonical_name"] == "hemoglobin"
    assert body["comparable_series"][0]["trend_direction"] == "increasing"
    assert any("wbc_count" in note for note in body["non_comparable_notes"])
    assert body["ai_summary"]

    # Explain + PDF export
    client.post(f"/api/reports/{r1['id']}/explain", headers=headers, json={"language": "en"})
    pdf_resp = client.get(f"/api/reports/{r1['id']}/export-pdf?language=en", headers=headers)
    assert pdf_resp.status_code == 200
    assert pdf_resp.headers["content-type"] == "application/pdf"
    assert pdf_resp.content.startswith(b"%PDF")
