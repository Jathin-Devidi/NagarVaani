import asyncio
import io
import json
import os
import struct
import uuid
import wave
from typing import Literal
from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, Field

import auth
import db
import llm
from agents.intake import run_intake
from agents.safety import run_safety
from agents.triage import run_triage, apply_context_boost, resolve_jurisdiction_routing
from agents.complaint import run_complaint
from agents.cluster import assign
from agents import whatsapp
from geo.context import build_context
from dictation import guard, parser
from dictation.schemas import ReportDraft, TranscribeResponse

router = APIRouter()

_DRAFTS: dict[str, dict] = {}


def _pcm_to_wav(pcm_bytes: bytes, sample_rate: int = 16000) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(pcm_bytes)
    return buf.getvalue()


@router.get("/dictation/status")
def dictation_status():
    has_gemini = llm.get_client() is not None
    allow_preview = (os.getenv("DICTATION_ALLOW_BROWSER_PREVIEW") or "false").lower() == "true"
    store_default = (os.getenv("DICTATION_STORE_TRANSCRIPT_DEFAULT") or "false").lower() == "true"
    return {
        "engines": {
            "engine_a_ws": has_gemini,
            "engine_b_browser_preview": allow_preview,
            "engine_c_upload": has_gemini,
        },
        "models": {
            "transcribe": os.getenv("GEMINI_TRANSCRIBE_MODEL") or llm.MODEL,
        },
        "limits": {
            "max_seconds": guard.MAX_RECORDING_SECONDS,
            "silence_stop_s": guard.SILENCE_STOP_SECONDS,
            "max_audio_bytes": guard.MAX_AUDIO_BYTES,
        },
        "privacy": {
            "store_transcript_default": store_default,
        },
    }


@router.post("/dictation/transcribe")
async def dictation_transcribe(
    request: Request,
    file: UploadFile = File(...),
    lang_hint: str = Form(default="auto"),
):
    ip = request.client.host if request.client else "unknown"
    if not guard.check_rate_limit(ip):
        raise HTTPException(status_code=429, detail="Daily dictation rate limit exceeded.")

    audio_bytes = await file.read()
    if len(audio_bytes) > guard.MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail="Audio file exceeds maximum allowed size.")

    mime = file.content_type or "audio/webm"
    segments = parser.transcribe_audio_bytes(audio_bytes, mime_type=mime, lang_hint=lang_hint)
    full_text = " ".join(s.text for s in segments).strip()
    safety_evt = guard.check_segment_safety(full_text, segments[0].lang if segments else "en")

    resp = TranscribeResponse(
        text=full_text,
        segments=segments,
        engine_used="engine_c",
    ).model_dump()
    if safety_evt:
        resp["safety"] = safety_evt
    return resp


@router.websocket("/dictation/ws")
async def dictation_ws(websocket: WebSocket):
    await websocket.accept()
    ip = websocket.client.host if websocket.client else "unknown"
    if not guard.check_rate_limit(ip):
        await websocket.send_json({
            "type": "error",
            "code": "rate_limit",
            "message": "Daily dictation limit reached.",
            "fallback": "typing",
        })
        await websocket.close()
        return

    lang_hint = "auto"
    paused = False
    pcm_buffer = bytearray()
    total_bytes = 0
    seg_counter = 0

    async def flush_chunk():
        nonlocal seg_counter
        if len(pcm_buffer) < 3200:  # < 100ms at 16kHz 16-bit
            pcm_buffer.clear()
            return
        wav_bytes = _pcm_to_wav(bytes(pcm_buffer))
        pcm_buffer.clear()
        seg_counter += 1
        seg_id = f"ws-{seg_counter}"

        await websocket.send_json({
            "type": "interim",
            "segment_id": seg_id,
            "text": "…",
            "lang": lang_hint if lang_hint != "auto" else "en",
        })

        segs = await asyncio.to_thread(parser.transcribe_audio_bytes, wav_bytes, "audio/wav", lang_hint)
        if not segs:
            return
        for idx, s in enumerate(segs):
            sid = seg_id if idx == 0 else f"{seg_id}-{idx}"
            await websocket.send_json({
                "type": "final",
                "segment_id": sid,
                "text": s.text,
                "lang": s.lang,
                "confidence": s.confidence,
                "low_conf_spans": [lc.model_dump() for lc in s.low_conf_spans],
                "normalized": s.normalized.model_dump(),
            })
            safety_evt = guard.check_segment_safety(s.text, s.lang)
            if safety_evt:
                await websocket.send_json(safety_evt)

    try:
        await websocket.send_json({"type": "state", "phase": "ready"})
        while True:
            msg = await websocket.receive()
            if msg.get("type") == "websocket.disconnect":
                break
            if msg.get("text") is not None:
                ctrl = json.loads(msg["text"])
                ctype = ctrl.get("type")
                if ctype == "start":
                    lang_hint = ctrl.get("lang_hint", "auto")
                    paused = False
                    await websocket.send_json({"type": "state", "phase": "listening"})
                elif ctype == "lang":
                    lang_hint = ctrl.get("value", "auto")
                elif ctype == "pause":
                    paused = True
                    await flush_chunk()
                    await websocket.send_json({"type": "state", "phase": "paused"})
                elif ctype == "resume":
                    paused = False
                    await websocket.send_json({"type": "state", "phase": "listening"})
                elif ctype == "stop":
                    await flush_chunk()
                    await websocket.send_json({"type": "state", "phase": "stopped"})
                    break
            elif msg.get("bytes") is not None and not paused:
                chunk = msg["bytes"]
                total_bytes += len(chunk)
                if total_bytes > guard.MAX_AUDIO_BYTES:
                    await websocket.send_json({
                        "type": "error",
                        "code": "max_bytes",
                        "message": "Maximum recording size reached.",
                        "fallback": "stop",
                    })
                    await flush_chunk()
                    break
                pcm_buffer.extend(chunk)
                # Flush ~1 second of 16kHz 16-bit mono PCM (32000 bytes) for low latency
                if len(pcm_buffer) >= 32000:
                    await flush_chunk()
    except WebSocketDisconnect:
        pass
    except Exception as exc:
        try:
            await websocket.send_json({
                "type": "error",
                "code": "stream_error",
                "message": str(exc),
                "fallback": "engine_c",
            })
        except Exception:
            pass


class FromDictationIn(BaseModel):
    transcript: str
    segment_langs: list[str] = Field(default_factory=list)
    lang_mix: list[str] = Field(default_factory=list)
    lat: float | None = None
    lng: float | None = None
    device_lang: str | None = None
    source: str = "voice_dictation"
    engine_used: str = "engine_c"
    edited_after_dictation: bool = False
    store_transcript: bool = False


class ConfirmDraftIn(BaseModel):
    issue_type: str | None = None
    location_text: str | None = None
    duration_days: int | None = None
    water_in_homes: bool | None = None
    vulnerable: bool | None = None


class OfficialCivicDossier(BaseModel):
    formal_title: str
    issue_category: Literal[
        "Drain Overflow", "Water Logging", "Road Damage",
        "Garbage Pileup", "Streetlight Outage", "Tree / Electrical Hazard",
    ]
    department_name: str
    department_code: Literal["HMWSSB", "GHMC_ENGG", "GHMC_SANITATION", "GHMC_ELEC", "GHMC_DRF"]
    severity: Literal["Low", "Medium", "High", "Urgent"]
    sla_hours: int
    executive_summary: str
    recommended_action: str
    impact_tags: list[str]
    citizen_confirmation_native: str


def build_structured_dossier(raw_text: str, intake: dict, triage: dict, ctx: dict | None, case_id: str = "C-DRAFT") -> dict:
    """Build an OfficialCivicDossier using LLM when available, with deterministic fallback."""
    b = (ctx or {}).get("boundary") or {}
    w = (ctx or {}).get("weather") or {}
    address = (ctx or {}).get("address") or intake.get("location_text") or "Hyderabad"
    ward = f"Ward {b['ward_id']} {b['ward_name']}" if b.get("ward_id") and b.get("ward_name") else (b.get("ward_name") or "Ward 105 Gachibowli")
    zone = b.get("zone") or "West Zone"
    rain_mm = float(w.get("rain_next_24h_mm") or 0)
    lang = intake.get("language") or "en"
    issue = intake.get("issue_type") or "other"
    sev = (triage.get("severity") or "medium").title()
    sla_map = {"Urgent": 12, "High": 24, "Medium": 72, "Low": 120}

    if llm.get_client() is not None:
        prompt = (
            f"You are the NagarVaani Civic Triage Agent for Greater Hyderabad (GHMC / HMWSSB).\n"
            f"Citizen Input ({lang}): \"{raw_text}\"\n"
            f"Resolved Location: {address} (Ward: {ward}, Zone: {zone})\n"
            f"Open-Meteo 24h Rain Forecast: {rain_mm} mm\n"
            f"If rain_mm >= 5.0 and issue involves drainage/water/road, upgrade severity to Urgent (12h SLA).\n"
            f"Write formal_title, executive_summary, and recommended_action in crisp administrative English.\n"
            f"Write citizen_confirmation_native in '{lang}'."
        )
        llm_out = llm.call_json(
            "Convert raw citizen report into a formal OfficialCivicDossier JSON.",
            prompt,
            schema=OfficialCivicDossier,
            retries=1,
        )
        if llm_out:
            return {**llm_out, "case_id": case_id, "ward": ward, "zone": zone, "raw_transcript": raw_text, "status": "DRAFT"}

    cat_map = {
        "drain_overflow": ("Drain Overflow", "HMWSSB Sewerage & Drainage Wing", "HMWSSB", "Deploy jetting machine to clear choked trunk line and inspect manhole."),
        "water_logging": ("Water Logging", "GHMC Disaster Response Force (DRF)", "GHMC_DRF", "Clear stormwater catch-pit grates and deploy dewatering pump."),
        "road_damage": ("Road Damage", "GHMC Engineering & Roads Wing", "GHMC_ENGG", "Inspect carriageway hazard, barricade site, and schedule hot-mix patching."),
        "garbage": ("Garbage Pileup", "GHMC Solid Waste & Sanitation", "GHMC_SANITATION", "Dispatch tipper vehicle for immediate waste clearance and bleaching."),
        "streetlight": ("Streetlight Outage", "GHMC Electrical & Street Lighting", "GHMC_ELEC", "Inspect feeder pillar and replace faulty LED luminaire."),
    }
    cat, dept_name, dept_code, action = cat_map.get(
        issue,
        ("Tree / Electrical Hazard", "GHMC Engineering & Urban Forestry", "GHMC_ENGG", "Conduct site inspection and initiate corrective field action."),
    )
    loc_short = intake.get("location_text") or ward
    conf_map = {
        "te": f"{ward} ({zone}) లో మీ {cat} ఫిర్యాదును {dept_name}కు పంపడానికి సిద్ధం చేశాము.",
        "hi": f"{ward} ({zone}) में आपकी {cat} शिकायत {dept_name} को भेजने के लिए तैयार है।",
        "en": f"Your {cat.lower()} report for {ward} ({zone}) is structured and ready for {dept_name}.",
    }
    return {
        "case_id": case_id,
        "formal_title": f"{cat} Reported at {loc_short}",
        "issue_category": cat,
        "department_name": dept_name,
        "department_code": dept_code,
        "severity": sev,
        "sla_hours": sla_map.get(sev, 72),
        "executive_summary": f"Resident reported {cat.lower()} near {loc_short} under {ward} ({zone}). Routed to {dept_name} with {sev.upper()} priority ({sla_map.get(sev, 72)}h SLA).",
        "recommended_action": action,
        "impact_tags": ["Pedestrian Hazard", "Civic Infrastructure", "Public Health Risk" if issue in ("drain_overflow", "garbage") else "Traffic Safety"],
        "citizen_confirmation_native": conf_map.get(lang, conf_map["en"]),
        "ward": ward,
        "zone": zone,
        "raw_transcript": raw_text,
        "status": "DRAFT",
    }


@router.post("/api/reports/generate")
async def api_generate_structured_report(body: FromDictationIn):
    return await report_from_dictation(body)


@router.post("/reports/from-dictation")
async def report_from_dictation(body: FromDictationIn):
    clean_transcript = guard.redact_pii(body.transcript.strip())
    if not clean_transcript:
        raise HTTPException(status_code=400, detail="Transcript cannot be empty.")

    intake = run_intake(clean_transcript)
    has_loc = bool(intake.get("location_text")) or (body.lat is not None and body.lng is not None)

    safety = run_safety({
        "language": intake.get("language") or body.device_lang or "en",
        "issue_type": intake.get("issue_type") or "other",
        "water_in_homes": intake.get("water_in_homes"),
        "emergency": intake.get("emergency") is True,
        "text": clean_transcript,
    })

    ctx_dump = None
    if body.lat is not None and body.lng is not None:
        ctx = await build_context(body.lat, body.lng, intake.get("issue_type"))
        ctx_dump = ctx.model_dump()

    triage = run_triage(intake, context=ctx_dump)

    if not has_loc:
        draft_id = "D-" + uuid.uuid4().hex[:8].upper()
        draft = ReportDraft(
            draft_id=draft_id,
            needs_clarification=True,
            clarification_question=intake.get("reply") or "Where is this problem located?",
            intake=intake,
            triage=triage,
            safety=safety,
            complaint={},
            location_context=ctx_dump,
            transcript=clean_transcript if body.store_transcript else "",
            transcript_lang_mix=body.segment_langs or body.lang_mix or [intake.get("language", "en")],
            engine_used=body.engine_used,
            edited_after_dictation=body.edited_after_dictation,
        )
        _DRAFTS[draft_id] = {**draft.model_dump(), "_raw_transcript": clean_transcript, "lat": body.lat, "lng": body.lng, "store_transcript": body.store_transcript}
        return draft.model_dump()

    b = (ctx_dump or {}).get("boundary") or {}
    complaint = run_complaint({
        "original_text": clean_transcript,
        "language": intake.get("language") or "en",
        "issue_type": intake.get("issue_type") or "other",
        "location_text": intake.get("location_text") or (ctx_dump or {}).get("address"),
        "duration_days": intake.get("duration_days"),
        "water_in_homes": intake.get("water_in_homes"),
        "vulnerable": intake.get("vulnerable", False),
        "severity": triage["severity"],
        "department": triage["department"]["en"],
        "affected_count": 1,
        "authority_id": b.get("authority_id") or "ghmc",
        "lat": body.lat,
        "lng": body.lng,
    })

    draft_id = "D-" + uuid.uuid4().hex[:8].upper()
    draft = ReportDraft(
        draft_id=draft_id,
        needs_clarification=False,
        intake=intake,
        triage=triage,
        safety=safety,
        complaint=complaint,
        location_context=ctx_dump,
        transcript=clean_transcript if body.store_transcript else "",
        transcript_lang_mix=body.segment_langs or body.lang_mix or [intake.get("language", "en")],
        engine_used=body.engine_used,
        edited_after_dictation=body.edited_after_dictation,
    )
    structured = build_structured_dossier(clean_transcript, intake, triage, ctx_dump, case_id=draft_id)
    out_payload = {
        **draft.model_dump(),
        "structured_dossier": structured,
    }
    _DRAFTS[draft_id] = {
        **out_payload,
        "_raw_transcript": clean_transcript,
        "lat": body.lat,
        "lng": body.lng,
        "store_transcript": body.store_transcript,
    }
    return out_payload


@router.post("/reports/{draft_id}/confirm")
def confirm_dictation_report(
    draft_id: str,
    body: ConfirmDraftIn | None = None,
    user: dict | None = Depends(auth.get_current_user),
):
    draft = _DRAFTS.pop(draft_id, None)
    if not draft:
        raise HTTPException(status_code=404, detail="Report draft not found or already confirmed.")

    intake = dict(draft["intake"])
    if body:
        for k in ("issue_type", "location_text", "duration_days", "water_in_homes", "vulnerable"):
            val = getattr(body, k)
            if val is not None:
                intake[k] = val

    triage = draft["triage"]
    safety = draft["safety"]
    complaint = draft["complaint"]
    structured = draft.get("structured_dossier") or {}
    ctx = draft.get("location_context") or {}
    b = ctx.get("boundary") or {}

    case_payload = {
        "original_text": draft["_raw_transcript"] if draft.get("store_transcript") else (complaint.get("body") or "[Transcript not stored per resident preference]"),
        "formal_title": structured.get("formal_title"),
        "summary_en": structured.get("executive_summary"),
        "recommended_action": structured.get("recommended_action"),
        "impact_tags": structured.get("impact_tags") or [],
        "language": intake.get("language") or "en",
        "issue_type": intake.get("issue_type") or "other",
        "location_text": intake.get("location_text") or ctx.get("address"),
        "duration_days": intake.get("duration_days"),
        "water_in_homes": intake.get("water_in_homes"),
        "sewage_suspected": intake.get("sewage_suspected", False),
        "vulnerable": intake.get("vulnerable", False),
        "severity": triage["severity"],
        "department_en": triage["department"]["en"],
        "department": triage["department"],
        "escalation_path": triage["escalation_path"],
        "reference": complaint.get("reference", ""),
        "complaint_sent": complaint.get("sent", False),
        "dry_run": complaint.get("dry_run", True),
        "dispatch_results": complaint.get("dispatch_results", []),
        "emergency": safety.get("emergency", False),
        "lat": draft.get("lat"),
        "lng": draft.get("lng"),
        "ward_id": b.get("ward_id"),
        "ward_name": b.get("ward_name"),
        "circle": b.get("circle") or b.get("ward_name") or "",
        "zone": b.get("zone") or "",
        "authority_id": b.get("authority_id") or "ghmc",
        "boundary_version": b.get("boundary_version", "none"),
        "location_context": ctx,
        "source": "voice_dictation",
        "transcript_lang_mix": draft.get("transcript_lang_mix", []),
        "engine_used": draft.get("engine_used", "engine_c"),
        "edited_after_dictation": draft.get("edited_after_dictation", False),
    }

    case_id = db.create_case(case_payload, user_id=user["id"] if user else None)
    with db.db() as c:
        db.add_event(c, case_id, "dictation_started", f"Dictation started ({draft.get('engine_used')})")
        db.add_event(c, case_id, "dictation_finalized", f"Transcript finalized (langs: {','.join(draft.get('transcript_lang_mix', []))})")
        db.add_event(c, case_id, "report_generated", f"Report draft {draft_id} generated")
        db.add_event(c, case_id, "report_confirmed", f"Resident confirmed report {case_id}")

    cluster_res = assign(case_id)
    whatsapp.send_case_update(case_id, "issue_taken")
    return {"id": case_id, "case_id": case_id, **cluster_res, "source": "voice_dictation"}
