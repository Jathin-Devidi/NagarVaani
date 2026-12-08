"""Tests for municipal recipient resolution (Phase 1)."""
from __future__ import annotations

import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from dispatch.recipients import RecipientEntry, resolve_recipients


def _sample_entries() -> list[RecipientEntry]:
    return [
        RecipientEntry(authority_id="ghmc", office_name="Circle 20 DC", role="circle", zone="Serilingampally", circle="Serilingampally", email="dc20@example.gov.in", verified=True, verified_by="test"),
        RecipientEntry(authority_id="ghmc", office_name="ZC Serilingampally", role="zone", zone="Serilingampally", email="zc.west.ghmc@gmail.com", verified=True, verified_by="test"),
        RecipientEntry(authority_id="ghmc", office_name="Commissioner", role="commissioner", email="commissioner-ghmc@gov.in", verified=True, verified_by="test"),
        RecipientEntry(authority_id="ghmc", office_name="Mayor", role="mayor", email="mayor.ghmc@gov.in", verified=False),
        RecipientEntry(authority_id="hmwssb", office_name="HMWSSB Support", role="hmwssb", email="customer-support@hyderabadwater.gov.in", verified=True, verified_by="test"),
    ]


def test_road_damage_routes_to_circle_and_cc_zone():
    plan = resolve_recipients(
        {"authority_id": "ghmc", "zone": "Serilingampally", "circle": "Serilingampally", "issue_type": "road_damage"},
        mode="live",
        recipients_list=_sample_entries(),
    )
    assert [r.email for r in plan.primary] == ["dc20@example.gov.in"]
    assert [r.email for r in plan.cc] == ["zc.west.ghmc@gmail.com"]
    assert plan.needs_verified_recipient is False


def test_sewage_adds_hmwssb_and_emergency_adds_zone_primary():
    plan = resolve_recipients(
        {
            "authority_id": "ghmc",
            "zone": "Serilingampally",
            "circle": "Serilingampally",
            "issue_type": "drain_overflow",
            "sewage_suspected": True,
            "emergency": True,
        },
        mode="live",
        recipients_list=_sample_entries(),
    )
    primary_emails = [r.email for r in plan.primary]
    assert "dc20@example.gov.in" in primary_emails
    assert "zc.west.ghmc@gmail.com" in primary_emails
    assert "customer-support@hyderabadwater.gov.in" in primary_emails
    assert plan.urgent is True


def test_unverified_blocked_in_live_mode_and_unknown_authority():
    # Default recipients.json has all verified=false -> live mode returns needs_verified_recipient=True
    plan_live = resolve_recipients(
        {"authority_id": "ghmc", "zone": "Kukatpally", "issue_type": "garbage"},
        mode="live",
    )
    assert plan_live.needs_verified_recipient is True
    assert plan_live.primary == []

    # Unknown authority never guesses
    plan_unk = resolve_recipients(
        {"authority_id": "unknown", "zone": "Kukatpally", "issue_type": "garbage"},
        mode="dry_run",
        recipients_list=_sample_entries(),
    )
    assert plan_unk.needs_verified_recipient is True
    assert plan_unk.primary == []


def test_escalation_chain_excludes_unverified_in_live_mode():
    plan = resolve_recipients(
        {"authority_id": "ghmc", "zone": "Serilingampally", "circle": "Serilingampally", "issue_type": "garbage"},
        mode="live",
        recipients_list=_sample_entries(),
    )
    esc_roles = [r.role for r in plan.escalation_chain]
    assert esc_roles == ["circle", "zone", "commissioner"]
    assert "mayor" not in esc_roles
