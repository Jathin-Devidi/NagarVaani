import sys
from pathlib import Path
from datetime import datetime, timezone

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import db
from agents.safety import run_safety
from agents.triage import run_triage
from agents.cluster import assign
from agents.followup import check_all


@pytest.fixture(autouse=True)
def isolated_db(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "test.db")
    db.init_db()
    db.wipe()
    yield


def test_sim_now_offset():
    t0 = db.sim_now()
    db.add_offset_days(3)
    t1 = db.sim_now()
    diff_days = (t1 - t0).total_seconds() / 86400
    assert 2.99 <= diff_days <= 3.01


def test_safety_emergency_always_yields_tel_112():
    for lang in ("en", "te", "hi"):
        res = run_safety({
            "language": lang,
            "issue_type": "drain_overflow",
            "water_in_homes": True,
            "emergency": False,
            "text": "live wire near water",
        })
        assert res["emergency"] is True
        assert res["emergency_action"] is not None
        assert res["emergency_action"]["href"] == "tel:112"
        assert len(res["messages"]) >= 2


def test_cluster_assignment_and_severity_boost():
    ids = []
    for i in range(3):
        cid = db.create_case({
            "original_text": f"Garbage pile {i}",
            "language": "en",
            "issue_type": "garbage",
            "location_text": "KPHB Road 1",
            "duration_days": 1,
            "water_in_homes": False,
            "vulnerable": False,
            "severity": "medium",
            "department_en": "GHMC (Sanitation & Solid Waste)",
            "reference": f"NV-TEST-{i}",
            "complaint_sent": True,
            "lat": 17.4985,
            "lng": 78.4040 + i * 0.0001,  # within 150m
        })
        res = assign(cid)
        ids.append((cid, res))

    assert ids[2][1]["affected_count"] == 3
    assert ids[2][1]["priority_raised"] is True
    assert ids[2][1]["severity"] == "high"
    c0 = db.get_case(ids[0][0])
    assert c0["severity"] == "high"
    assert c0["data"]["affected_count"] == 3


def test_sla_escalation_and_exhaustion():
    cid = db.create_case({
        "original_text": "Drain overflowing",
        "language": "en",
        "issue_type": "drain_overflow",
        "location_text": "Ward 12",
        "severity": "urgent",
        "department_en": "HMWSSB",
        "escalation_path": ["Ward Officer", "Zonal Commissioner"],
        "reference": "NV-ESC-1",
        "complaint_sent": True,
    })
    # Urgent SLA is 1 day
    db.add_offset_days(1.5)
    actions1 = check_all()
    assert len(actions1) == 1
    assert actions1[0]["escalated_to"] == "Ward Officer"

    db.add_offset_days(1.5)
    actions2 = check_all()
    assert len(actions2) == 1
    assert actions2[0]["escalated_to"] == "Zonal Commissioner"

    # Exhausted on next check
    db.add_offset_days(1.5)
    actions3 = check_all()
    assert len(actions3) == 1
    assert actions3[0]["note"] == "All levels exhausted"

    # Stops cleanly (no repeats)
    db.add_offset_days(2)
    actions4 = check_all()
    assert actions4 == []


def test_verify_and_reopen_flow():
    cid = db.create_case({
        "original_text": "Streetlight broken",
        "language": "te",
        "issue_type": "streetlight",
        "location_text": "Allwyn Colony",
        "severity": "medium",
        "department_en": "GHMC",
        "reference": "NV-VER-1",
        "complaint_sent": True,
    })
    db.set_cluster_status(cid, "fixed_claimed", "Marked fixed")
    assert db.get_case(cid)["status"] == "fixed_claimed"

    # Resident says still broken -> reopened
    db.set_cluster_status(cid, "reopened", "Still broken", reopen=True)
    reopened = db.get_case(cid)
    assert reopened["status"] == "reopened"
    assert reopened["data"]["reopen_count"] == 1

    # Later marked fixed and confirmed -> verified
    db.set_cluster_status(cid, "fixed_claimed", "Fixed again")
    db.set_cluster_status(cid, "verified", "Confirmed fixed", resolved=True)
    verified = db.get_case(cid)
    assert verified["status"] == "verified"
    assert verified["data"].get("resolved_at") is not None
