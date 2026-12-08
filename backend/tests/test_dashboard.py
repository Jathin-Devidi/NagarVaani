import sys
from pathlib import Path
from fastapi.testclient import TestClient
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import db
import main


@pytest.fixture(autouse=True)
def isolated_db(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "test_dash.db")
    db.init_db()
    db.wipe()
    yield


def test_kpis_zero_denominator_returns_none():
    client = TestClient(main.app)
    res = client.get("/dashboard/kpis?view=community")
    assert res.status_code == 200
    data = res.json()
    assert data["total_reports"] == 0
    assert data["verified_resolution_rate"] is None
    assert data["reopen_rate"] is None
    assert data["median_days_to_fix"] is None


def test_community_privacy_and_authority_access():
    client = TestClient(main.app)
    db.create_case({
        "original_text": "Private phone 9876543210 at house 12",
        "language": "te",
        "issue_type": "drain_overflow",
        "location_text": "Exact House 12",
        "severity": "urgent",
        "ward_name": "KPHB Colony",
        "lat": 17.4948123,
        "lng": 78.3996456,
        "complaint_sent": True,
    })

    # Community cannot access attention queue or CSV export
    assert client.get("/dashboard/attention?view=community").status_code == 403
    assert client.get("/dashboard/export.csv?view=community").status_code == 403

    # Authority can access attention queue and CSV export
    att = client.get("/dashboard/attention?view=authority")
    assert att.status_code == 200
    assert len(att.json()["items"]) == 1

    csv_resp = client.get("/dashboard/export.csv?view=authority")
    assert csv_resp.status_code == 200
    assert "text/csv" in csv_resp.headers["content-type"]

    # Public map rounds coordinates to 3 decimals and strips location_text
    pub_clusters = client.get("/map/clusters?precision=public").json()
    assert pub_clusters[0]["lat"] == 17.495
    assert pub_clusters[0]["lng"] == 78.4
    assert pub_clusters[0]["location_text"] is None

    # Small-cell suppression (<3) in community breakdowns
    bd = client.get("/dashboard/breakdowns?view=community").json()
    assert bd["issue_types"][0]["count"] == "<3"


def test_seeded_scenario_sla_escalation_and_reopen():
    client = TestClient(main.app)
    client.post("/dev/seed")

    kpis_before = client.get("/dashboard/kpis?view=authority").json()
    assert kpis_before["total_reports"] >= 8
    assert kpis_before["verified_cases"] >= 1
    assert kpis_before["reopened_cases"] >= 1

    # Fast-forward +2 days -> breaches and escalations rise
    ff = client.post("/dev/fast-forward", json={"days": 2}).json()
    assert len(ff["actions"]) >= 1

    sla = client.get("/dashboard/sla").json()
    assert sla["escalation_funnel"]["escalated_l1"] >= 1
    assert sla["resolution_truth"]["resident_rejected_reopened"] >= 1
