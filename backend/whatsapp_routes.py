"""FastAPI routes for the NagarVaani WhatsApp Agent."""
from __future__ import annotations

import os
import re
from fastapi import APIRouter, BackgroundTasks, HTTPException, Request, Response
from pydantic import BaseModel

import db
from agents import whatsapp
from agents.cluster import assign
from agents.triage import run_civic_dispatch_agent
from dispatch import outbox
from dispatch.recipients import resolve_recipients
from geo import boundaries

router = APIRouter(prefix="/whatsapp", tags=["whatsapp"])
root_webhook_router = APIRouter(tags=["whatsapp"])

_PENDING_REPORTS: dict[str, dict] = {}


class SendWhatsAppIn(BaseModel):
    case_id: str
    kind: str = "in_progress"
    to_phone: str | None = None
    note: str = ""


class InboundWhatsAppIn(BaseModel):
    from_phone: str = "+919000000000"
    text: str
    after_photo_url: str | None = None
    lat: float | None = None
    lng: float | None = None


@router.get("/status")
def whatsapp_status():
    msgs = whatsapp.list_messages(limit=200)
    return {
        "mode": whatsapp.get_mode(),
        "total_messages": len(msgs),
    }


@router.get("/messages")
def whatsapp_messages(case_id: str | None = None, limit: int = 50):
    return whatsapp.list_messages(case_id=case_id, limit=limit)


@router.post("/send")
def whatsapp_send(body: SendWhatsAppIn):
    allowed = {"issue_taken", "email_sent", "in_progress", "escalation_reminder", "resolution_check", "resolution_confirmed", "reopened"}
    if body.kind not in allowed:
        raise HTTPException(status_code=400, detail="Unsupported WhatsApp template kind.")
    res = whatsapp.send_case_update(
        body.case_id,
        body.kind,
        to_phone=body.to_phone,
        extra={"note": body.note},
    )
    if not res:
        raise HTTPException(status_code=404, detail="Case not found.")
    return res


@router.post("/reminders/run")
def whatsapp_run_reminders():
    sent = whatsapp.send_due_reminders()
    return {"sent_count": len(sent), "messages": sent}


@router.post("/webhook")
def whatsapp_webhook(body: InboundWhatsAppIn):
    return whatsapp.process_inbound_reply(
        body.from_phone,
        body.text,
        after_photo_url=body.after_photo_url,
        lat=body.lat,
        lng=body.lng,
    )


@root_webhook_router.get("/webhook/whatsapp")
def verify_whatsapp_webhook(request: Request):
    params = request.query_params
    verify_token = (os.getenv("WHATSAPP_VERIFY_TOKEN") or "nagarvaani_hackathon_2026").strip()
    if params.get("hub.mode") == "subscribe" and params.get("hub.verify_token") == verify_token:
        return Response(content=params.get("hub.challenge") or "", media_type="text/plain")
    raise HTTPException(status_code=403, detail="Invalid verify token")


@root_webhook_router.post("/webhook/whatsapp")
async def whatsapp_cloud_webhook(payload: dict, background_tasks: BackgroundTasks):
    """Supports direct JSON, interactive buttons, and stateful Meta Cloud API voice/location reporting."""
    if "text" in payload and isinstance(payload["text"], str):
        return whatsapp.process_inbound_reply(
            payload.get("from_phone", "+919000000000"),
            payload["text"],
            after_photo_url=payload.get("after_photo_url"),
            lat=payload.get("lat"),
            lng=payload.get("lng"),
        )

    try:
        entry = ((payload.get("entry") or [{}])[0].get("changes") or [{}])[0].get("value") or {}
        messages = entry.get("messages") or []
        if not messages:
            return {"status": "ignored_status_update"}
        msg = messages[0]
    except Exception:
        return {"status": "no_message"}

    sender = msg.get("from", "+919000000000")
    msg_type = msg.get("type", "text")

    if msg_type == "interactive":
        button_id = ((msg.get("interactive") or {}).get("button_reply") or {}).get("id") or ""
        return whatsapp.process_inbound_reply(sender, button_id)

    if msg_type == "text":
        text_body = ((msg.get("text") or {}).get("body") or "").strip()
        if re.match(r"^(?:fixed|solved|repaired|verify_yes_|verify_no_)", text_body, re.IGNORECASE):
            return whatsapp.process_inbound_reply(sender, text_body)

    # Stateful citizen report buffer (Voice / Text + Location Pin)
    session = _PENDING_REPORTS.setdefault(sender, {"text": None, "lat": None, "lon": None})
    if msg_type == "text":
        session["text"] = ((msg.get("text") or {}).get("body") or "").strip()
    elif msg_type == "audio":
        media_id = (msg.get("audio") or {}).get("id")
        if media_id:
            session["text"] = await whatsapp.transcribe_whatsapp_audio(media_id)
    elif msg_type == "location":
        loc = msg.get("location") or {}
        session["lat"] = loc.get("latitude")
        session["lon"] = loc.get("longitude")

    if session["text"] and session["lat"] is None:
        background_tasks.add_task(
            whatsapp.send_cloud_whatsapp_text,
            sender,
            f"Got your report: \"{session['text']}\"\nNow tap + (Attach) -> Location so I can route it to the exact GHMC/HMWSSB ward.",
        )
        return {"status": "awaiting_location"}

    if session["lat"] is not None and not session["text"]:
        background_tasks.add_task(
            whatsapp.send_cloud_whatsapp_text,
            sender,
            "Location received! Now send a voice note (Telugu, Hindi, or English) or text describing the issue.",
        )
        return {"status": "awaiting_description"}

    raw_text = session["text"] or "Civic issue reported via WhatsApp"
    lat = float(session["lat"]) if session["lat"] is not None else 17.4622
    lon = float(session["lon"]) if session["lon"] is not None else 78.3568
    _PENDING_REPORTS.pop(sender, None)

    dispatch_res = await run_civic_dispatch_agent(raw_text, lat, lon, "auto")
    b = boundaries.lookup(lat, lon)
    cid = db.create_case({
        "original_text": raw_text,
        "summary_en": dispatch_res["formal_dossier_text"],
        "language": "te" if re.search(r"[\u0c00-\u0c7f]", raw_text) else ("hi" if re.search(r"[\u0900-\u097f]", raw_text) else "en"),
        "issue_type": dispatch_res["category"].lower().replace(" ", "_"),
        "location_text": f"Ward {b.ward_id or '-'} ({b.ward_name or 'Hyderabad'})",
        "severity": dispatch_res["severity"].lower(),
        "department_en": dispatch_res["department"],
        "department": {"en": dispatch_res["department"]},
        "lat": lat,
        "lng": lon,
        "ward_id": b.ward_id,
        "ward_name": b.ward_name,
        "circle": b.circle,
        "zone": b.zone,
        "authority_id": b.authority_id if b.authority_id != "unknown" else "ghmc",
        "weather_escalated": bool(dispatch_res.get("escalation_reason")),
        "weather_note": dispatch_res.get("escalation_reason"),
        "source": "whatsapp",
        "resident_phone": sender,
    })
    assign(cid)
    plan = resolve_recipients({"authority_id": b.authority_id or "ghmc", "zone": b.zone or "", "issue_type": "other"})
    outbox.queue_email(
        case_id=cid,
        kind="initial",
        recipients=[r.model_dump() for r in plan.primary],
        cc=[r.model_dump() for r in plan.cc],
        subject=f"[NagarVaani Ref NV-{cid}] {dispatch_res['category']} at {b.ward_name or 'Hyderabad'} - {dispatch_res['severity'].lower()}",
        body_text=dispatch_res["formal_dossier_text"],
    )
    whatsapp.send_case_update(cid, "issue_taken", to_phone=sender)
    background_tasks.add_task(
        whatsapp.send_cloud_whatsapp_text,
        sender,
        f"Complaint Dispatched ({cid}) | Ward {b.ward_id or '-'} ({b.ward_name or 'Hyderabad'}) | "
        f"{dispatch_res['department']} | Priority: {dispatch_res['severity']} ({dispatch_res['sla_hours']}h SLA).",
    )
    return {"status": "dispatched", "case_id": cid}


@router.post("/magic/{case_id}/fix")
def officer_magic_fix(case_id: str, sig: str, note: str = "Field officer verified repair via magic link."):
    if not whatsapp.verify_officer_magic_sig(case_id, sig):
        raise HTTPException(status_code=403, detail="Invalid or expired magic link signature.")
    case = db.get_case(case_id)
    if not case:
        raise HTTPException(status_code=404, detail="Case not found.")
    db.set_cluster_status(case_id, "fixed_claimed", note)
    poll = whatsapp.send_case_update(case_id, "resolution_check")
    return {"ok": True, "case_id": case_id, "status": "fixed_claimed", "poll": poll}
