"""Tests for Voice Dictation + Auto-Report modules and routes."""
from __future__ import annotations

import json
import sys
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from dictation.guard import (
    check_rate_limit,
    check_segment_safety,
    redact_pii,
    reset_rate_limits,
)
from dictation.parser import normalize_text_numbers, parse_model_segments
from dictation.schemas import TranscriptSegment
import main


def test_redact_pii_masks_phone_aadhaar_email():
    sample = "Call 9876543210 or +91 9123456789, Aadhaar 1234 5678 9012, mail test.user@example.com"
    redacted = redact_pii(sample)
    assert "9876543210" not in redacted
    assert "9123456789" not in redacted
    assert "1234 5678 9012" not in redacted
    assert "test.user@example.com" not in redacted
    assert "[REDACTED_PHONE]" in redacted
    assert "[REDACTED_ID]" in redacted
    assert "[REDACTED_EMAIL]" in redacted


def test_check_segment_safety_multilingual():
    assert check_segment_safety("There is a live electric wire fallen on the road", "en") is not None
    assert check_segment_safety("ఇంటి లోపల మురుగు నీరు వచ్చింది", "te") is not None
    assert check_segment_safety("घर में पानी घुस गया और बिजली का तार टूटा है", "hi") is not None
    assert check_segment_safety("Streetlight not working near Jubilee Hills", "en") is None


def test_rate_limit_enforces_cap():
    reset_rate_limits()
    ip = "198.51.100.42"
    with patch("dictation.guard.RATE_LIMIT_PER_IP_PER_DAY", 3):
        assert check_rate_limit(ip) is True
        assert check_rate_limit(ip) is True
        assert check_rate_limit(ip) is True
        assert check_rate_limit(ip) is False
    reset_rate_limits()


def test_normalize_text_numbers_digits_and_duration():
    # Telugu digits + English duration
    nf_te = normalize_text_numbers("మా వీధిలో ౩ రోజులుగా నీరు నిలిచింది")
    assert "3" in nf_te.ascii_text
    assert nf_te.duration_days == 3

    # Devanagari digits + Hindi duration
    nf_hi = normalize_text_numbers("पिछले ५ दिनों से कचरा नहीं उठा")
    assert "5" in nf_hi.ascii_text
    assert nf_hi.duration_days == 5


def test_parse_model_segments_handles_noise_and_low_conf():
    empty_segs = parse_model_segments({"segments": [{"text": "[silence]", "lang": "en"}]})
    assert empty_segs == []

    segs = parse_model_segments({
        "segments": [
            {
                "segment_id": "seg-1",
                "text": "Kukatpallyలో drainage overflow అవుతోంది",
                "lang": "te",
                "confidence": 0.85,
                "low_conf_spans": [
                    {
                        "word": "Kukatpallyలో",
                        "start": 0,
                        "end": 12,
                        "alternatives": ["Kukatpally లో", "KPHB లో"],
                    }
                ],
            }
        ]
    })
    assert len(segs) == 1
    assert segs[0].lang == "te"
    assert len(segs[0].low_conf_spans) == 1
    assert segs[0].low_conf_spans[0].alternatives == ["Kukatpally లో", "KPHB లో"]


def test_dictation_status_endpoint():
    client = TestClient(main.app)
    res = client.get("/dictation/status")
    assert res.status_code == 200
    data = res.json()
    assert "engines" in data
    assert "limits" in data
    assert data["limits"]["max_seconds"] >= 60


def test_post_dictation_transcribe_mocked():
    reset_rate_limits()
    client = TestClient(main.app)
    fake_seg = TranscriptSegment(
        segment_id="seg-1",
        text="Madhapur road has a big pothole since 4 days",
        lang="en",
        confidence=0.92,
    )
    with patch("dictation_routes.parser.transcribe_audio_bytes", return_value=[fake_seg]):
        res = client.post(
            "/dictation/transcribe",
            files={"file": ("clip.webm", b"RIFF0000WEBMDATA", "audio/webm")},
            data={"lang_hint": "auto"},
        )
    assert res.status_code == 200
    body = res.json()
    assert body["engine_used"] == "engine_c"
    assert len(body["segments"]) == 1
    assert body["segments"][0]["text"] == fake_seg.text
    assert "safety" not in body


def test_ws_dictation_roundtrip_and_safety():
    reset_rate_limits()
    client = TestClient(main.app)
    fake_seg = TranscriptSegment(
        segment_id="seg-ws-1",
        text="Live wire fallen near Banjara Hills",
        lang="en",
        confidence=0.9,
    )
    with patch("dictation_routes.parser.transcribe_audio_bytes", return_value=[fake_seg]):
        with client.websocket_connect("/dictation/ws") as ws:
            ready = ws.receive_json()
            assert ready["phase"] == "ready"
            ws.send_text(json.dumps({"type": "start", "lang_hint": "en"}))
            listening = ws.receive_json()
            assert listening["phase"] == "listening"
            # Send >=32000 bytes PCM so the buffer flushes immediately
            ws.send_bytes(b"\x01\x02" * 16500)
            interim = ws.receive_json()
            final = ws.receive_json()
            safety = ws.receive_json()
            assert interim["type"] == "interim"
            assert final["type"] == "final"
            assert safety["type"] == "safety"
            assert safety["emergency"] is True
            ws.send_text(json.dumps({"type": "stop"}))


def test_from_dictation_needs_clarification_when_location_missing():
    client = TestClient(main.app)
    res = client.post(
        "/reports/from-dictation",
        json={
            "transcript": "There is garbage overflowing for 3 days",
            "lang": "en",
            "lang_mix": ["en"],
            "engine_used": "engine_a",
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["needs_clarification"] is True
    assert data["clarification_question"]


def test_from_dictation_and_confirm_creates_case():
    client = TestClient(main.app)
    # Deterministic fallback works even without live Gemini API key
    res = client.post(
        "/reports/from-dictation",
        json={
            "transcript": "Drainage overflow near Jubilee Hills checkpost for 4 days, water entering homes",
            "lang": "en",
            "lang_mix": ["en"],
            "engine_used": "engine_a",
            "edited_after_dictation": True,
        },
    )
    assert res.status_code == 200
    draft = res.json()
    assert draft["needs_clarification"] is False
    assert draft["draft_id"]
    assert draft["safety"]["emergency"] is True

    confirm = client.post(
        f"/reports/{draft['draft_id']}/confirm",
        json={
            "issue_type": draft["intake"]["issue_type"],
            "location_text": draft["intake"]["location_text"],
            "duration_days": draft["intake"]["duration_days"],
        },
    )
    assert confirm.status_code == 200
    created = confirm.json()
    assert created["case_id"]
    assert created["source"] == "voice_dictation"
