"""Tests for formal bilingual email composition (Phase 2)."""
from __future__ import annotations

import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from agents.complaint import compose_lifecycle_email, draft_complaint


def test_composition_includes_all_required_sections_and_redacts_pii():
    case = {
        "id": "C-TEST01",
        "issue_type": "drain_overflow",
        "location_text": "Madhapur Pillar 12, call 9876543210",
        "ward_name": "Madhapur",
        "circle": "Serilingampally",
        "zone": "Serilingampally",
        "lat": 17.4486,
        "lng": 78.3908,
        "duration_days": 4,
        "water_in_homes": True,
        "vulnerable": True,
        "emergency": True,
        "severity": "urgent",
        "affected_count": 3,
        "language": "te",
        "original_text": "Call 9876543210, sewage water in homes",
        "reporter_name": "Ravi",
        "reporter_phone": "9876543210",
    }
    draft = draft_complaint(case, "NV-ABC123", consent_contact=False)
    assert draft["subject"].startswith("URGENT: [NagarVaani Ref NV-ABC123]")
    body = draft["body"]
    assert "https://maps.google.com/?q=17.4486,78.3908" in body
    assert "Duration=4 day(s)" in body
    assert "Water in homes=Yes" in body
    assert "9876543210" not in body
    assert "[REDACTED_PHONE]" in body
    assert "Sent via NagarVaani on behalf of a resident." in body
    assert draft["resident_copy"]

    # Consent on -> contact details included
    draft_consented = draft_complaint(case, "NV-ABC123", consent_contact=True)
    assert "Ravi" in draft_consented["body"]
    assert "9876543210" in draft_consented["body"]


def test_lifecycle_email_templates():
    case = {
        "id": "C-ESC01",
        "reference": "NV-111AAA",
        "issue_type": "road_damage",
        "location_text": "Kukatpally Y Junction",
        "created_at": "2026-12-01T10:00:00+00:00",
        "data": {"affected_count": 5, "location_text": "Kukatpally Y Junction"},
    }
    esc = compose_lifecycle_email(
        "escalation_to_next_level",
        case,
        extra={"target": "Zonal Commissioner", "days": 3, "prior_refs": ["NV-111AAA"]},
    )
    assert "NV-111AAA" in esc["subject"]
    assert "NV-111AAA" in esc["body"]
    assert "2026-12-01" in esc["body"]

    ver = compose_lifecycle_email("verification_result", case, extra={"note": "Pothole still open"})
    assert "NOT fixed" in ver["body"]
    assert "Pothole still open" in ver["body"]
