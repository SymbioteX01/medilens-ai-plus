import fitz

from tests.conftest import make_synthetic_report_pdf


def _register_and_login(client, email: str, full_name: str = "Demo User") -> str:
    reg = client.post(
        "/api/auth/register",
        json={
            "full_name": full_name,
            "email": email,
            "password": "StrongPassword!123",
            "preferred_language": "en",
        },
    )
    assert reg.status_code == 200, reg.text
    return reg.json()["access_token"]


def test_evidence_routes_require_authentication(test_env):
    client = test_env["client"]
    assert client.get("/api/evidence/rules").status_code == 401
    assert client.get("/api/evidence/sources").status_code == 401
    assert client.get("/api/evidence/search?q=hemoglobin").status_code == 401
    assert client.get("/api/evidence/saved").status_code == 401
    assert client.get("/api/evidence/reports/11111111-1111-1111-1111-111111111111").status_code == 401


def test_evidence_explorer_browse_search_source_detail_and_rules(test_env):
    client = test_env["client"]
    token = _register_and_login(client, "ev.explorer@example.com")
    headers = {"Authorization": f"Bearer {token}"}

    rules = client.get("/api/evidence/rules", headers=headers)
    assert rules.status_code == 200
    assert len(rules.json()["rules"]) == 6

    browse = client.get("/api/evidence/sources?q=hemoglobin", headers=headers)
    assert browse.status_code == 200
    data = browse.json()
    assert data["total_sources"] >= 1
    assert data["sources"][0]["source_id"] == "medlineplus-hb"

    # Search offline / registry mode cleanly
    search = client.get(
        "/api/evidence/search?q=gastritis&include_external=false", headers=headers
    )
    assert search.status_code == 200
    assert any(s["source_id"] == "niddk-gastritis" for s in search.json()["sources"])

    detail = client.get("/api/evidence/sources/medlineplus-hb", headers=headers)
    assert detail.status_code == 200
    assert detail.json()["quality_label"] == "strong_supporting_evidence"

    missing = client.get("/api/evidence/sources/nonexistent-id", headers=headers)
    assert missing.status_code == 404


def test_report_evidence_mapping_refresh_claim_detail_and_ownership_isolation(test_env):
    client = test_env["client"]
    token_a = _register_and_login(client, "owner.a@example.com", "Asha Rao")
    token_b = _register_and_login(client, "other.b@example.com", "Vikram Sen")
    headers_a = {"Authorization": f"Bearer {token_a}"}
    headers_b = {"Authorization": f"Bearer {token_b}"}

    pdf_bytes = make_synthetic_report_pdf()
    up = client.post(
        "/api/reports/upload",
        headers=headers_a,
        files={"file": ("cbc_demo.pdf", pdf_bytes, "application/pdf")},
        data={"title": "CBC Synthetic Panel"},
    )
    assert up.status_code == 200, up.text
    report_id = up.json()["id"]

    # Generate cached AI explanation first
    exp = client.post(
        f"/api/reports/{report_id}/explain",
        headers=headers_a,
        json={"language": "en"},
    )
    assert exp.status_code == 200, exp.text

    ev = client.get(f"/api/evidence/reports/{report_id}?language=en", headers=headers_a)
    assert ev.status_code == 200, ev.text
    body = ev.json()
    assert body["report_id"] == report_id
    assert len(body["claims"]) >= 2
    assert any("medlineplus-hb" in c["supporting_source_ids"] for c in body["claims"])

    first_claim_id = body["claims"][0]["claim_id"]
    claim_res = client.get(
        f"/api/evidence/claims/{first_claim_id}?report_id={report_id}&language=en",
        headers=headers_a,
    )
    assert claim_res.status_code == 200
    assert claim_res.json()["claim_id"] == first_claim_id

    # User B must not access User A's report evidence or claims
    assert client.get(f"/api/evidence/reports/{report_id}", headers=headers_b).status_code == 404
    assert (
        client.get(
            f"/api/evidence/claims/{first_claim_id}?report_id={report_id}",
            headers=headers_b,
        ).status_code
        == 404
    )
    assert (
        client.post(f"/api/evidence/reports/{report_id}/refresh", headers=headers_b).status_code
        == 404
    )


def test_saved_evidence_crud_and_cross_user_isolation(test_env):
    client = test_env["client"]
    token_a = _register_and_login(client, "save.a@example.com")
    token_b = _register_and_login(client, "save.b@example.com")
    headers_a = {"Authorization": f"Bearer {token_a}"}
    headers_b = {"Authorization": f"Bearer {token_b}"}

    pdf_bytes = make_synthetic_report_pdf()
    up = client.post(
        "/api/reports/upload",
        headers=headers_a,
        files={"file": ("cbc_save.pdf", pdf_bytes, "application/pdf")},
    )
    report_id = up.json()["id"]

    # User B cannot bind saved evidence to User A's report_id
    cross_save = client.post(
        "/api/evidence/saved",
        headers=headers_b,
        json={
            "source_id": "medlineplus-hb",
            "concept": "hemoglobin",
            "report_id": report_id,
            "evidence_quality": "strong_supporting_evidence",
        },
    )
    assert cross_save.status_code == 404

    # Cannot save fabricated/unverified source_id
    bad_save = client.post(
        "/api/evidence/saved",
        headers=headers_a,
        json={
            "source_id": "fake-blog-source",
            "concept": "hemoglobin",
        },
    )
    assert bad_save.status_code == 404

    saved = client.post(
        "/api/evidence/saved",
        headers=headers_a,
        json={
            "source_id": "medlineplus-hb",
            "concept": "hemoglobin",
            "report_id": report_id,
            "claim_text": "Hemoglobin carries oxygen inside red blood cells.",
            "evidence_quality": "strong_supporting_evidence",
            "notes": "Ask doctor during follow-up.",
        },
    )
    assert saved.status_code == 201, saved.text
    saved_id = saved.json()["id"]
    assert saved.json()["source"]["url"] == "https://medlineplus.gov/lab-tests/hemoglobin-test/"

    listed = client.get("/api/evidence/saved", headers=headers_a)
    assert listed.status_code == 200
    assert len(listed.json()) == 1

    # User B cannot see or delete User A's saved reference
    assert client.get("/api/evidence/saved", headers=headers_b).json() == []
    assert client.delete(f"/api/evidence/saved/{saved_id}", headers=headers_b).status_code == 404

    deleted = client.delete(f"/api/evidence/saved/{saved_id}", headers=headers_a)
    assert deleted.status_code == 200
    assert client.get("/api/evidence/saved", headers=headers_a).json() == []


def test_pdf_export_includes_evidence_sources_classifications_and_disclaimer(test_env):
    client = test_env["client"]
    token = _register_and_login(client, "pdf.evidence@example.com")
    headers = {"Authorization": f"Bearer {token}"}

    pdf_bytes = make_synthetic_report_pdf()
    up = client.post(
        "/api/reports/upload",
        headers=headers,
        files={"file": ("cbc_export.pdf", pdf_bytes, "application/pdf")},
        data={"title": "CBC Evidence Export"},
    )
    report_id = up.json()["id"]
    client.post(f"/api/reports/{report_id}/explain", headers=headers, json={"language": "en"})

    pdf_resp = client.get(f"/api/reports/{report_id}/export-pdf?language=en", headers=headers)
    assert pdf_resp.status_code == 200
    assert pdf_resp.content.startswith(b"%PDF")

    doc = fitz.open(stream=pdf_resp.content, filetype="pdf")
    full_text = "\n".join(page.get_text("text") for page in doc)
    assert "Medical Evidence" in full_text
    assert "Hemoglobin Test" in full_text
    assert "https://medlineplus.gov/lab-tests/hemoglobin-test/" in full_text
    assert "Strong Supporting Evidence" in full_text
    assert "does not diagnose" in full_text.lower()

