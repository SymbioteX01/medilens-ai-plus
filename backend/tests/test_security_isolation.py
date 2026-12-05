from tests.conftest import make_synthetic_report_pdf
from tests.test_auth import register_and_get_headers


def test_user_data_isolation_across_reports_files_and_chats(test_env):
    client = test_env["client"]
    headers_a, _ = register_and_get_headers(client, email="usera@example.com")
    headers_b, _ = register_and_get_headers(client, email="userb@example.com")

    # User A uploads report and starts chat
    pdf_bytes = make_synthetic_report_pdf()
    rep_a = client.post(
        "/api/reports/upload",
        headers=headers_a,
        files={"file": ("private_a.pdf", pdf_bytes, "application/pdf")},
    ).json()
    report_id_a = rep_a["id"]

    chat_a = client.post(
        "/api/chat/message",
        headers=headers_a,
        json={"report_id": report_id_a, "language": "en", "message": "What is my hemoglobin?"},
    ).json()
    conv_id_a = chat_a["conversation_id"]

    # User B cannot see, download, explain, chat on, or delete User A's report or conversation
    assert client.get("/api/reports", headers=headers_b).json() == []
    assert client.get(f"/api/reports/{report_id_a}", headers=headers_b).status_code == 404
    assert client.get(f"/api/reports/{report_id_a}/file", headers=headers_b).status_code == 404
    assert (
        client.post(
            f"/api/reports/{report_id_a}/explain",
            headers=headers_b,
            json={"language": "en"},
        ).status_code
        == 404
    )
    assert (
        client.get(f"/api/reports/{report_id_a}/export-pdf", headers=headers_b).status_code == 404
    )
    assert client.delete(f"/api/reports/{report_id_a}", headers=headers_b).status_code == 404
    assert client.get(f"/api/chat/conversations/{conv_id_a}", headers=headers_b).status_code == 404
    assert (
        client.post(
            "/api/chat/message",
            headers=headers_b,
            json={"report_id": report_id_a, "language": "en", "message": "Read A's report"},
        ).status_code
        == 404
    )
