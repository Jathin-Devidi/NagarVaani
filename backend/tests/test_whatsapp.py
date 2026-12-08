"""Tests for the NagarVaani WhatsApp Agent and lifecycle reminders."""
from __future__ import annotations

import sys
from pathlib import Path

from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import db  # noqa: E402
import main  # noqa: E402
from agents import whatsapp  # noqa: E402


def test_whatsapp_lifecycle_and_webhook_verify():
    db.wipe()
    client = TestClient(main.app)

    # 1. Create a case -> triggers 'issue_taken' WhatsApp log
    res = client.post(
        "/cases",
        json={
            "original_text": "Drain overflow near Madhapur metro for 3 days",
            "language": "en",
            "issue_type": "drain_overflow",
            "location_text": "Madhapur metro",
            "severity": "high",
            "department_en": "GHMC",
        },
    )
    assert res.status_code == 200
    case_id = res.json()["id"]

    msgs = client.get(f"/whatsapp/messages?case_id={case_id}").json()
    assert len(msgs) >= 1
    assert msgs[0]["kind"] == "issue_taken"
    assert msgs[0]["dry_run"] is True
    assert "****" in msgs[0]["to_phone_masked"]

    # 2. Send a process reminder manually
    proc = client.post(
        "/whatsapp/send",
        json={"case_id": case_id, "kind": "in_progress", "note": "Inspection crew assigned."},
    )
    assert proc.status_code == 200
    assert proc.json()["kind"] == "in_progress"

    # 3. Mark fixed -> triggers 'resolution_check'
    mf = client.post(f"/cases/{case_id}/mark-fixed")
    assert mf.status_code == 200

    msgs_after = client.get(f"/whatsapp/messages?case_id={case_id}").json()
    kinds = [m["kind"] for m in msgs_after]
    assert "resolution_check" in kinds

    # 4. Inbound WhatsApp YES verifies and closes the case
    wh = client.post("/whatsapp/webhook", json={"from_phone": "+919876543210", "text": f"YES {case_id}"})
    assert wh.status_code == 200
    assert wh.json()["action"] == "verified"

    case_obj = client.get(f"/cases/{case_id}").json()
    assert case_obj["status"] == "verified"


def test_whatsapp_reminders_deduplicate_within_24h():
    db.wipe()
    client = TestClient(main.app)
    res = client.post(
        "/cases",
        json={
            "original_text": "Streetlight out near Jubilee Hills",
            "language": "te",
            "issue_type": "streetlight",
            "location_text": "Jubilee Hills",
            "severity": "medium",
            "department_en": "GHMC",
        },
    )
    assert res.status_code == 200

    first = client.post("/whatsapp/reminders/run").json()
    assert first["sent_count"] >= 1

    second = client.post("/whatsapp/reminders/run").json()
    assert second["sent_count"] == 0
