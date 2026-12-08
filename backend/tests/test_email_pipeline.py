"""End-to-end tests for Email Preview, Consent Send, Attachments, Escalation, and KPIs (Phase 5)."""
from __future__ import annotations

import sys
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import db
import main
from dispatch import attachments, outbox


def test_end_to_end_telugu_photo_sandbox_bounce_escalate_reopen(tmp_path, monkeypatch):
    db.wipe()
    db.reset_offset()
    outbox.reset_invalid_recipients()
    monkeypatch.setattr(attachments, "UPLOAD_ROOT", tmp_path)
    monkeypatch.setenv("EMAIL_MODE", "sandbox")
    monkeypatch.setenv("DEPT_EMAIL_OVERRIDE", "sandbox-inbox@example.com")

    client = TestClient(main.app)

    # 1. Create Telugu case
    c_res = client.post(
        "/cases",
        json={
            "original_text": "మా వీధిలో డ్రైనేజీ పొంగుతోంది 3 రోజులుగా",
            "language": "te",
            "issue_type": "drain_overflow",
            "location_text": "Kukatpally Metro",
            "severity": "high",
            "authority_id": "ghmc",
            "zone": "Kukatpally",
        },
    )
    assert c_res.status_code == 200
    case_id = c_res.json()["id"]

    # 2. Upload valid JPEG photo
    jpg_bytes = b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00\xff\xda\x00\x04\x00\x00\xff\xd9"
    u_res = client.post(
        f"/cases/{case_id}/attachments",
        files=[("files", ("drain.jpg", jpg_bytes, "image/jpeg"))],
    )
    assert u_res.status_code == 200
    assert len(u_res.json()["attachments"]) == 1

    # 3. Preview email
    prev = client.post(f"/cases/{case_id}/email/preview", json={"consent_contact": False})
    assert prev.status_code == 200
    pdata = prev.json()
    assert pdata["mode"] == "sandbox"
    assert "[NagarVaani Ref" in pdata["draft"]["subject"]
    assert "sanitized image(s) attached" in pdata["draft"]["body"]

    # 4. Send requires consent=true
    no_consent = client.post(f"/cases/{case_id}/email/send", json={"consent": False})
    assert no_consent.status_code == 400

    with patch("dispatch.outbox._send_via_smtp", return_value="<sbx-1@nagarvaani.local>"):
        sent = client.post(f"/cases/{case_id}/email/send", json={"consent": True, "consent_contact": False})
        assert sent.status_code == 200
        assert sent.json()["ok"] is True
        # Flush synchronously for test assertion
        client.post("/dev/email/flush")

    # 5. Bounce webhook triggers fallback to next recipient
    emails = client.get(f"/cases/{case_id}/email").json()["outbox"]
    assert len(emails) >= 1
    first_id = emails[0]["id"]
    first_rec = emails[0]["recipients"][0] if emails[0]["recipients"] else "zckz.ghmc@gmail.com"
    b = client.post("/webhooks/email", json={"event": "bounced", "outbox_id": first_id, "recipient": first_rec})
    assert b.status_code == 200
    assert b.json()["status"] == "bounced"

    # 6. Fast-forward +2 days -> escalation email queued
    ff = client.post("/dev/fast-forward", json={"days": 2})
    assert ff.status_code == 200
    emails_after_ff = client.get(f"/cases/{case_id}/email").json()["outbox"]
    assert any(e["kind"] == "escalation" for e in emails_after_ff)

    # 7. Mark fixed -> resident verifies "still broken" -> verification email queued
    client.post(f"/cases/{case_id}/mark-fixed")
    ver = client.post(f"/cases/{case_id}/verify", json={"fixed": False, "note": "Still overflowing"})
    assert ver.status_code == 200
    assert ver.json()["status"] == "reopened"

    emails_final = client.get(f"/cases/{case_id}/email").json()["outbox"]
    assert any(e["kind"] == "verification" for e in emails_final)

    # 8. /email/status KPIs reflect sent & bounced counts
    st = client.get("/email/status").json()
    assert st["mode"] == "sandbox"
    assert st["kpis"]["total_emails"] >= 3
    assert st["kpis"]["bounced_count"] >= 1
