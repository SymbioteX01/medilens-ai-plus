from app.api.deps import get_llm_client
from app.services.ai_engine import ConfiguredLLMClient
from tests.conftest import make_synthetic_report_pdf
from tests.test_auth import register_and_get_headers


def test_timeline_and_insufficient_data_states(test_env):
    client = test_env["client"]
    headers, _ = register_and_get_headers(client, email="timeline@example.com")

    # 0 reports -> no_reports state
    t0 = client.get("/api/trends/timeline", headers=headers)
    assert t0.status_code == 200
    b0 = t0.json()
    assert b0["total_reports"] == 0
    assert b0["insufficient_data_state"] == "no_reports"

    # 1 report -> single_report state
    pdf_cbc = make_synthetic_report_pdf(
        [
            "COMPLETE BLOOD COUNT",
            "Report Date: 2026-08-15",
            "Hemoglobin   10.0   g/dL   12.0 - 15.5",
            "Platelet Count   220000   /cumm   150000 - 450000",
        ]
    )
    r1 = client.post(
        "/api/reports/upload",
        headers=headers,
        files={"file": ("cbc_aug.pdf", pdf_cbc, "application/pdf")},
        data={"title": "August CBC"},
    )
    assert r1.status_code == 200
    t1 = client.get("/api/trends/timeline", headers=headers)
    assert t1.status_code == 200
    b1 = t1.json()
    assert b1["total_reports"] == 1
    assert b1["insufficient_data_state"] == "single_report"
    assert b1["timeline"][0]["report_type"] == "Complete Blood Count (CBC)"
    assert b1["timeline"][0]["biomarkers_count"] == 2
    assert b1["timeline"][0]["trend_comparisons_available"] == 0

    # 2nd report with no overlapping biomarkers -> no_common_biomarkers
    pdf_lipid = make_synthetic_report_pdf(
        [
            "LIPID PROFILE",
            "Report Date: 2026-09-10",
            "Total Cholesterol   190   mg/dL   < 200",
        ]
    )
    r2 = client.post(
        "/api/reports/upload",
        headers=headers,
        files={"file": ("lipid_sep.pdf", pdf_lipid, "application/pdf")},
        data={"title": "September Lipid"},
    )
    assert r2.status_code == 200
    t2 = client.get("/api/trends/timeline", headers=headers)
    assert t2.status_code == 200
    b2 = t2.json()
    assert b2["total_reports"] == 2
    assert b2["insufficient_data_state"] == "no_common_biomarkers"

    # 3rd report overlapping CBC -> comparable trend unlocked & chronological order verified (even with DD/MM/YYYY format)
    pdf_cbc_2 = make_synthetic_report_pdf(
        [
            "COMPLETE BLOOD COUNT",
            "Report Date: 05/07/2026",
            "Hemoglobin   9.5   g/dL   12.0 - 15.5",
        ]
    )
    r3 = client.post(
        "/api/reports/upload",
        headers=headers,
        files={"file": ("cbc_jul.pdf", pdf_cbc_2, "application/pdf")},
        data={"title": "July CBC"},
    )
    assert r3.status_code == 200
    t3 = client.get("/api/trends/timeline", headers=headers)
    assert t3.status_code == 200
    b3 = t3.json()
    assert b3["total_reports"] == 3
    assert b3["comparable_biomarkers_count"] == 1
    assert b3["insufficient_data_state"] is None
    # Chronological ordering: July (05/07/2026) -> Aug (2026-08-15) -> Sep (2026-09-10)
    assert [item["title"] for item in b3["timeline"]] == [
        "July CBC",
        "August CBC",
        "September Lipid",
    ]
    assert b3["timeline"][0]["trend_comparisons_available"] == 1
    assert b3["timeline"][1]["trend_comparisons_available"] == 1
    assert b3["timeline"][2]["trend_comparisons_available"] == 0


def test_trend_ownership_and_authorization_isolation(test_env):
    client = test_env["client"]
    headers_a, _ = register_and_get_headers(client, email="owner_a@example.com")
    headers_b, _ = register_and_get_headers(client, email="owner_b@example.com")

    pdf1 = make_synthetic_report_pdf(
        ["Report Date: 2026-08-01", "Hemoglobin   10.5   g/dL   12.0 - 15.5"]
    )
    pdf2 = make_synthetic_report_pdf(
        ["Report Date: 2026-09-01", "Hemoglobin   11.2   g/dL   12.0 - 15.5"]
    )
    r_a1 = client.post("/api/reports/upload", headers=headers_a, files={"file": ("a1.pdf", pdf1, "application/pdf")}).json()
    r_a2 = client.post("/api/reports/upload", headers=headers_a, files={"file": ("a2.pdf", pdf2, "application/pdf")}).json()

    pdf_b = make_synthetic_report_pdf(
        ["Report Date: 2026-09-15", "Hemoglobin   13.0   g/dL   12.0 - 15.5"]
    )
    r_b = client.post("/api/reports/upload", headers=headers_b, files={"file": ("b1.pdf", pdf_b, "application/pdf")}).json()

    # User B cannot see User A's timeline or biomarkers
    assert client.get("/api/trends/timeline", headers=headers_b).json()["total_reports"] == 1
    assert len(client.get("/api/trends/biomarkers/hemoglobin", headers=headers_b).json()["observations"]) == 1

    # User B cannot compare User A's reports or mix User A's report with User B's
    resp1 = client.post(
        "/api/trends/compare",
        headers=headers_b,
        json={"report_id_a": r_a1["id"], "report_id_b": r_a2["id"]},
    )
    assert resp1.status_code == 404

    resp2 = client.post(
        "/api/trends/compare",
        headers=headers_b,
        json={"report_id_a": r_b["id"], "report_id_b": r_a1["id"]},
    )
    assert resp2.status_code == 404

    # User B cannot explain using User A's report IDs
    resp3 = client.post(
        "/api/trends/explain",
        headers=headers_b,
        json={"language": "en", "report_ids": [r_a1["id"], r_a2["id"]]},
    )
    assert resp3.status_code == 404

    # Unauthenticated requests rejected
    assert client.get("/api/trends/timeline").status_code == 401
    assert client.get("/api/trends/biomarkers").status_code == 401


def test_biomarker_observations_conversions_reference_ranges_and_missing_dates(test_env):
    client = test_env["client"]
    headers, _ = register_and_get_headers(client, email="explorer@example.com")

    # Upload Glucose in mmol/L (Report 1, earlier date) and mg/dL (Report 2, later date, different ref range)
    # Plus Report 3 without a printed report_date
    pdf1 = make_synthetic_report_pdf(
        [
            "Report Date: 2026-06-01",
            "Fasting Blood Sugar   5.0   mmol/L   3.9 - 5.5",
            "Hemoglobin   11.0   g/dL   12.0 - 15.5",
        ]
    )
    pdf2 = make_synthetic_report_pdf(
        [
            "Report Date: 2026-09-01",
            "Fasting Blood Sugar   108   mg/dL   70 - 100",
            "Hemoglobin   12.5   g/dL   13.0 - 17.0",
        ]
    )
    pdf3 = make_synthetic_report_pdf(
        [
            "LAB REPORT",
            "Hemoglobin   13.0   g/dL   13.0 - 17.0",
        ]
    )
    r1 = client.post("/api/reports/upload", headers=headers, files={"file": ("r1.pdf", pdf1, "application/pdf")}, data={"title": "June Lab"}).json()
    r2 = client.post("/api/reports/upload", headers=headers, files={"file": ("r2.pdf", pdf2, "application/pdf")}, data={"title": "Sep Lab"}).json()
    r3 = client.post("/api/reports/upload", headers=headers, files={"file": ("r3.pdf", pdf3, "application/pdf")}, data={"title": "Undated Lab"}).json()

    # Biomarker catalog lists glucose_fasting and hemoglobin
    catalog = client.get("/api/trends/biomarkers", headers=headers).json()
    canons = {b["canonical_name"] for b in catalog["biomarkers"]}
    assert "glucose_fasting" in canons
    assert "hemoglobin" in canons

    # Glucose trend: mmol/L converted explicitly to mg/dL (5.0 * 18.0182 = 90.091) while preserving original value & unit
    glu = client.get("/api/trends/biomarkers/glucose_fasting", headers=headers).json()
    assert glu["chart_unit"] == "mg/dL"
    assert len(glu["chartable_points"]) == 2
    assert glu["chartable_points"][0]["original_value_raw"] == "5.0"
    assert glu["chartable_points"][0]["original_unit"] == "mmol/L"
    assert glu["chartable_points"][0]["conversion_applied"] is True
    assert abs(glu["chartable_points"][0]["normalized_value_num"] - 90.091) < 0.01
    # Different lab reference ranges -> no combined reference_band plotted
    assert glu["reference_band"] is None
    assert "differ" in glu["reference_range_note"].lower()

    # Hemoglobin trend: missing date on r3 flagged cleanly and consistent ref_band omitted because r1 (12-15.5) != r2 (13-17)
    hb = client.get("/api/trends/biomarkers/hemoglobin", headers=headers).json()
    assert hb["missing_dates_count"] == 1
    assert hb["insufficient_data_reason"] == "missing_dates"
    assert hb["reference_band"] is None
    assert hb["observations"][0]["report_id"] == r1["id"]
    assert hb["observations"][1]["report_id"] == r2["id"]
    assert hb["observations"][2]["report_id"] == r3["id"]
    assert hb["observations"][2]["has_report_date"] is False


def test_two_report_comparison_math_zero_division_and_incompatible_units(test_env):
    client = test_env["client"]
    headers, _ = register_and_get_headers(client, email="comp2@example.com")

    pdf1 = make_synthetic_report_pdf(
        [
            "Report Date: 2026-05-01",
            "Hemoglobin   10.0   g/dL   12.0 - 15.5",
            "Total Bilirubin   0   mg/dL   0.1 - 1.2",
            "Vitamin D   25   ng/mL   30 - 100",
            "AST   40   U/L   10 - 40",
        ]
    )
    pdf2 = make_synthetic_report_pdf(
        [
            "Report Date: 2026-08-01",
            "Hemoglobin   12.0   g/dL   12.0 - 15.5",
            "Total Bilirubin   0.8   mg/dL   0.1 - 1.2",
            "Vitamin D   75   %   30 - 100",  # Incompatible unit (% vs ng/mL)
            "ALT   35   U/L   10 - 40",       # Different analyte from AST
        ]
    )
    r1 = client.post("/api/reports/upload", headers=headers, files={"file": ("m1.pdf", pdf1, "application/pdf")}).json()
    r2 = client.post("/api/reports/upload", headers=headers, files={"file": ("m2.pdf", pdf2, "application/pdf")}).json()

    resp = client.post(
        "/api/trends/compare",
        headers=headers,
        json={"report_id_a": r2["id"], "report_id_b": r1["id"]},  # reversed order should still sort chronologically!
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["earlier_report"]["id"] == r1["id"]
    assert body["later_report"]["id"] == r2["id"]
    assert body["compatible_count"] == 2
    assert body["incompatible_count"] == 1

    by_canon = {row["canonical_name"]: row for row in body["common_biomarkers"]}
    # Hemoglobin: 10 -> 12 (+2.0, +20.0%)
    hb = by_canon["hemoglobin"]
    assert hb["comparison_status"] == "comparable_exact"
    assert hb["absolute_difference"] == 2.0
    assert hb["percent_difference"] == 20.0
    assert hb["direction"] == "increased"

    # Bilirubin: 0 -> 0.8 (+0.8, percent_difference is None because earlier value is 0)
    bili = by_canon["total_bilirubin"]
    assert bili["absolute_difference"] == 0.8
    assert bili["percent_difference"] is None
    assert "0" in (bili["percent_difference_note"] or "")

    # Vitamin D: ng/mL vs % -> unavailable_incompatible_units
    vitd = by_canon["vitamin_d"]
    assert vitd["comparison_status"] == "unavailable_incompatible_units"
    assert vitd["absolute_difference"] is None
    assert vitd["percent_difference"] is None
    assert "incompatible" in (vitd["availability_reason"] or "").lower()

    # AST vs ALT are different analytes -> separated into earlier_only / later_only
    assert any("AST" in name for name in body["earlier_only_biomarkers"])
    assert any("ALT" in name for name in body["later_only_biomarkers"])

    # Same report ID rejected with 422
    same_resp = client.post(
        "/api/trends/compare",
        headers=headers,
        json={"report_id_a": r1["id"], "report_id_b": r1["id"]},
    )
    assert same_resp.status_code == 422


def test_ai_trend_explanation_grounding_and_unverified_exclusion(test_env):
    client = test_env["client"]
    fake_llm = test_env["fake_llm"]
    headers, _ = register_and_get_headers(client, email="aitrend@example.com")

    # Report 1: verified Hemoglobin
    pdf1 = make_synthetic_report_pdf(
        [
            "Report Date: 2026-07-01",
            "Hemoglobin   10.0   g/dL   12.0 - 15.5",
        ]
    )
    # Report 2: Hemoglobin WITHOUT reference range -> marked is_uncertain=True (unverified)
    pdf2_unverified = make_synthetic_report_pdf(
        [
            "Report Date: 2026-08-01",
            "Hemoglobin   14.2   g/dL",
        ]
    )
    client.post("/api/reports/upload", headers=headers, files={"file": ("v1.pdf", pdf1, "application/pdf")}, data={"title": "Verified July"})
    client.post("/api/reports/upload", headers=headers, files={"file": ("u2.pdf", pdf2_unverified, "application/pdf")}, data={"title": "Unverified Aug"})

    # With only 1 verified observation and 1 unverified observation, AI must NOT be called and evidence_sufficient=False
    calls_before = len(fake_llm.calls)
    exp_insufficient = client.post(
        "/api/trends/explain",
        headers=headers,
        json={"language": "en", "canonical_name": "hemoglobin"},
    )
    assert exp_insufficient.status_code == 200
    b_ins = exp_insufficient.json()
    assert b_ins["evidence_sufficient"] is False
    assert b_ins["included_observations_count"] == 1 or b_ins["included_observations_count"] == 0
    assert b_ins["excluded_unverified_count"] == 1
    assert len(fake_llm.calls) == calls_before

    # Now upload a 2nd verified Hemoglobin report
    pdf3_verified = make_synthetic_report_pdf(
        [
            "Report Date: 2026-09-01",
            "Hemoglobin   11.5   g/dL   12.0 - 15.5",
        ]
    )
    client.post("/api/reports/upload", headers=headers, files={"file": ("v3.pdf", pdf3_verified, "application/pdf")}, data={"title": "Verified Sep"})

    exp_ok = client.post(
        "/api/trends/explain",
        headers=headers,
        json={"language": "en", "canonical_name": "hemoglobin"},
    )
    assert exp_ok.status_code == 200
    b_ok = exp_ok.json()
    assert b_ok["evidence_sufficient"] is True
    assert b_ok["included_observations_count"] == 2
    assert b_ok["excluded_unverified_count"] == 1
    assert "does not diagnose" in b_ok["disclaimer"].lower()
    assert len(b_ok["sources"]) >= 1

    # Verify the unverified value (14.2) was NOT sent to the LLM prompt!
    last_prompt = fake_llm.calls[-1]["user"]
    assert "10.0" in last_prompt
    assert "11.5" in last_prompt
    assert "14.2" not in last_prompt


def test_trend_validation_and_missing_llm_key_handling(test_env):
    client = test_env["client"]
    app = test_env["app"]
    settings = test_env["settings"]
    headers, _ = register_and_get_headers(client, email="trendval@example.com")

    # Invalid UUID returns 404
    bad_cmp = client.post(
        "/api/trends/compare",
        headers=headers,
        json={"report_id_a": "not-a-uuid", "report_id_b": "also-not-uuid"},
    )
    assert bad_cmp.status_code == 404

    # Unsupported language returns 422
    bad_lang = client.post(
        "/api/trends/explain",
        headers=headers,
        json={"language": "zz"},
    )
    assert bad_lang.status_code == 422

    # With 2 verified reports and missing API key, ConfiguredLLMClient returns 503 cleanly
    pdf1 = make_synthetic_report_pdf(["Report Date: 2026-08-01", "Hemoglobin   10.0   g/dL   12.0 - 15.5"])
    pdf2 = make_synthetic_report_pdf(["Report Date: 2026-09-01", "Hemoglobin   11.0   g/dL   12.0 - 15.5"])
    client.post("/api/reports/upload", headers=headers, files={"file": ("k1.pdf", pdf1, "application/pdf")})
    client.post("/api/reports/upload", headers=headers, files={"file": ("k2.pdf", pdf2, "application/pdf")})

    prev_override = app.dependency_overrides[get_llm_client]
    app.dependency_overrides[get_llm_client] = lambda: ConfiguredLLMClient(settings)
    try:
        res = client.post("/api/trends/explain", headers=headers, json={"language": "hi"})
        assert res.status_code == 503
        assert "GEMINI_API_KEY" in res.json()["detail"]
    finally:
        app.dependency_overrides[get_llm_client] = prev_override
