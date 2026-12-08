import json
import sys
from pathlib import Path
from fastapi.testclient import TestClient
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import db
import main
from geo import boundaries, risk_layers, weather, geocode
from agents.triage import apply_context_boost, run_triage
from agents.safety import run_safety
from agents.cluster import assign
from dispatch.base import Dispatcher, DispatchResult
from dispatch.email_dispatcher import EmailDispatcher
from dispatch.handoff_dispatcher import HandoffDispatcher
from dispatch.ghmc_igs_stub import GHMCIGSStubDispatcher
from dispatch import registry

FIXTURES = Path(__file__).resolve().parent / "fixtures"


@pytest.fixture(autouse=True)
def isolated_env(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "test_geo.db")
    db.init_db()
    db.wipe()
    weather.clear_cache()
    geocode.clear_cache()
    boundaries.reload_boundaries(FIXTURES / "wards.geojson")
    risk_layers.reload_risk_layers(FIXTURES / "flood_points.geojson")
    yield


def test_boundaries_inside_outside_and_missing(tmp_path):
    res_in = boundaries.lookup(17.4948, 78.3996)
    assert res_in.authority_id == "ghmc"
    assert res_in.ward_id == "114"
    assert res_in.ward_name == "KPHB Colony"
    assert res_in.confidence == "exact"

    res_out = boundaries.lookup(18.0000, 79.0000)
    assert res_out.authority_id == "unknown"
    assert res_out.confidence == "none"

    boundaries.reload_boundaries(tmp_path / "nonexistent.geojson")
    res_missing = boundaries.lookup(17.4948, 78.3996)
    assert res_missing.authority_id == "unknown"
    assert res_missing.confidence == "none"


def test_risk_layers_inside_and_outside_radius():
    near = risk_layers.nearest_flood_point(17.4949, 78.3996, radius_m=300)
    assert near is not None
    assert near["distance_m"] < 300
    assert "KPHB" in near["name"]

    far = risk_layers.nearest_flood_point(17.6000, 78.5000, radius_m=300)
    assert far is None


def test_weather_mock_failure_and_cache(monkeypatch):
    calls = {"n": 0}

    def fake_fetch(url, timeout_s):
        calls["n"] += 1
        return {"hourly": {"precipitation": [0.0] * 24 + [2.0] * 24}}

    monkeypatch.setattr(weather, "_fetch_json", fake_fetch)
    w1 = weather.get_rainfall(17.4948, 78.3996)
    assert w1 is not None
    assert w1["rain_last_24h_mm"] == 0.0
    assert w1["rain_next_24h_mm"] == 48.0
    assert calls["n"] == 1

    # Cache hit avoids second HTTP call
    w2 = weather.get_rainfall(17.4949, 78.3995)
    assert w2 == w1
    assert calls["n"] == 1

    # Failure returns None cleanly
    weather.clear_cache()
    monkeypatch.setattr(weather, "_fetch_json", lambda u, t: (_ for _ in ()).throw(RuntimeError("timeout")))
    assert weather.get_rainfall(17.4948, 78.3996) is None


def test_triage_boost_rules_caps_and_safety():
    ctx = {
        "flood_point": {"name": "Culvert", "distance_m": 40, "source": "Fixture"},
        "weather": {"rain_next_24h_mm": 45.0, "rain_last_24h_mm": 35.0, "source": "Open-Meteo", "fetched_at": "2026-12-08T00:00:00Z"},
    }
    sev, reasons = apply_context_boost("low", "water_logging", ctx)
    # +2 max from context: low -> high
    assert sev == "high"
    assert len(reasons) == 2

    # Cap at urgent
    sev_u, _ = apply_context_boost("high", "drain_overflow", ctx)
    assert sev_u == "urgent"

    # Safety 112 unchanged
    safe = run_safety({"language": "en", "issue_type": "water_logging", "water_in_homes": True, "emergency": True, "text": "live wire"})
    assert safe["emergency_action"]["href"] == "tel:112"


def test_dispatch_adapters_and_resilience(monkeypatch):
    monkeypatch.setenv("EMAIL_MODE", "dry_run")
    res_dry = EmailDispatcher().send({"jurisdiction_contact": {}}, {"subject": "S", "body": "B"})
    assert res_dry.ok is True and res_dry.dry_run is True

    monkeypatch.setenv("EMAIL_MODE", "smtp")
    monkeypatch.delenv("DEPT_EMAIL_OVERRIDE", raising=False)
    res_no_email = EmailDispatcher().send({"jurisdiction_contact": {}}, {"subject": "S", "body": "B"})
    assert res_no_email.ok is False

    handoff = HandoffDispatcher().send(
        {"lat": 17.4948, "lng": 78.3996, "issue_type": "water_logging", "location_text": "KPHB", "jurisdiction_contact": {"phone": "040-2111-1111"}},
        {"reference": "NV-1", "body": "Complaint", "resident_copy": "Copy"},
    )
    assert handoff.ok is True
    assert "maps?q=17.4948,78.3996" in handoff.package["maps_url"]
    assert handoff.package["tel_href"] == "tel:040-2111-1111"

    monkeypatch.delenv("IGS_API_URL", raising=False)
    monkeypatch.delenv("IGS_API_KEY", raising=False)
    assert GHMCIGSStubDispatcher().available() is False

    # Failing dispatcher never blocks others
    class Boom(Dispatcher):
        name = "boom"
        def available(self): return True
        def send(self, case, complaint): raise RuntimeError("boom")

    monkeypatch.setitem(registry._ADAPTERS, "boom", Boom())
    monkeypatch.setenv("EMAIL_MODE", "dry_run")
    out = registry.dispatch_all({"lat": 17.4, "lng": 78.4}, {"reference": "NV-2", "body": "B"}, channels=["boom", "handoff"])
    assert out[0].ok is False
    assert out[1].ok is True


def test_api_geo_resolve_status_and_cases(monkeypatch):
    monkeypatch.setattr(weather, "_fetch_json", lambda u, t: {"hourly": {"precipitation": [0.0] * 24 + [35.0] * 24}})
    monkeypatch.setattr(geocode, "_fetch_json", lambda u, ua, t: {"display_name": "KPHB, Hyderabad", "address": {"road": "KPHB Road", "city": "Hyderabad"}})

    client = TestClient(main.app)

    st = client.get("/geo/status")
    assert st.status_code == 200
    assert st.json()["boundaries"]["loaded"] is True

    rs = client.post("/geo/resolve", json={"lat": 17.4948, "lng": 78.3996, "issue_type": "water_logging"})
    assert rs.status_code == 200
    body = rs.json()
    assert body["boundary"]["ward_name"] == "KPHB Colony"
    assert body["context"]["flood_point"] is not None
    assert body["context"]["weather"]["rain_next_24h_mm"] == 840.0

    # POST /cases with lat/lng enriches & logs location_resolved
    c1 = client.post("/cases", json={
        "original_text": "Water logging at KPHB",
        "language": "en",
        "issue_type": "water_logging",
        "location_text": "KPHB",
        "severity": "low",
        "reference": "NV-GEO-1",
        "complaint_sent": True,
        "lat": 17.4948,
        "lng": 78.3996,
    })
    assert c1.status_code == 200
    detail = client.get(f"/cases/{c1.json()['id']}").json()
    assert detail["data"]["ward_name"] == "KPHB Colony"
    assert any(e["kind"] == "location_resolved" for e in detail["events"])

    # POST /cases without lat/lng works as before
    c2 = client.post("/cases", json={
        "original_text": "Garbage at road",
        "language": "en",
        "issue_type": "garbage",
        "location_text": "Main road",
        "severity": "medium",
        "reference": "NV-GEO-2",
        "complaint_sent": True,
    })
    assert c2.status_code == 200
