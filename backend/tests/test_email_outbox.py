"""Tests for email_outbox, mode guards, retries, bounce fallback, and replies (Phase 3)."""
from __future__ import annotations

import sys
from pathlib import Path
from unittest.mock import patch

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import db
from dispatch import outbox


def test_mode_guards_and_idempotency(monkeypatch):
    db.wipe()
    outbox.reset_invalid_recipients()

    # Live without LIVE_SEND_CONFIRM refuses
    monkeypatch.setenv("EMAIL_MODE", "live")
    monkeypatch.delenv("LIVE_SEND_CONFIRM", raising=False)
    res_blocked = outbox.queue_email(
        "C-M1", "initial", [{"email": "dc@gov.in", "verified": True}], [], "Subj", "Body"
    )
    assert res_blocked["status"] == "blocked"
    assert "LIVE_SEND_CONFIRM" in res_blocked["last_error"]

    # Sandbox sends only to DEPT_EMAIL_OVERRIDE and prepends intended recipients
    monkeypatch.setenv("EMAIL_MODE", "sandbox")
    monkeypatch.setenv("DEPT_EMAIL_OVERRIDE", "sandbox@test.local")
    res1 = outbox.queue_email(
        "C-S1", "initial", [{"email": "dc@gov.in", "verified": False}], [], "Subj", "Body"
    )
    res2 = outbox.queue_email(
        "C-S1", "initial", [{"email": "dc@gov.in", "verified": False}], [], "Subj", "Body"
    )
    assert res1["status"] == "queued"
    assert res2["deduped"] is True

    with patch("dispatch.outbox._send_via_smtp", return_value="<msg-1@nagarvaani.local>"):
        flushed = outbox.flush_outbox("C-S1")
    assert len(flushed) == 1
    assert flushed[0]["status"] == "sent"


def test_bounce_webhook_and_inbound_reply(monkeypatch):
    db.wipe()
    outbox.reset_invalid_recipients()
    monkeypatch.setenv("EMAIL_MODE", "dry_run")

    cid = db.create_case({
        "original_text": "Road broken in Serilingampally",
        "language": "en",
        "issue_type": "road_damage",
        "location_text": "Serilingampally",
        "severity": "high",
        "authority_id": "ghmc",
        "zone": "Serilingampally",
    })
    q = outbox.queue_email(cid, "initial", [{"email": "zce.ghmc@gmail.com", "verified": False}], [], "Subj", "Body")
    outbox.flush_outbox(cid)

    b_res = outbox.handle_email_webhook({"event": "bounced", "outbox_id": q["id"], "recipient": "zce.ghmc@gmail.com"})
    assert b_res["ok"] is True
    assert b_res["status"] == "bounced"
    emails = outbox.list_case_emails(cid)
    assert any(e["status"] == "bounced" for e in emails)

    # Inbound reply claiming fixed -> moves case to fixed_claimed
    r_res = outbox.handle_email_webhook({"event": "reply", "case_id": cid, "from": "officer@ghmc.gov.in", "text": "Pothole has been fixed today."})
    assert r_res["ok"] is True
    assert db.get_case(cid)["status"] == "fixed_claimed"
