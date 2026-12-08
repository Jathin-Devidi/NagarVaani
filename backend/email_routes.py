"""FastAPI routes for formal email preview, consented send, attachments, webhooks, and status."""
from __future__ import annotations

import os
from fastapi import APIRouter, BackgroundTasks, File, HTTPException, Response, UploadFile
from pydantic import BaseModel, Field

import db
from agents.complaint import draft_complaint, make_ref
from agents import whatsapp
from dispatch import attachments as att_mod
from dispatch.dossier import build_grievance_dossier_pdf
from dispatch import outbox
from dispatch.handoff_dispatcher import HandoffDispatcher
from dispatch.recipients import load_recipients, resolve_recipients

router = APIRouter(tags=["email"])


class EmailPreviewIn(BaseModel):
    consent_contact: bool = False
    reporter_name: str = ""
    reporter_phone: str = ""
    reporter_email: str = ""
    description_override: str | None = None


class EmailSendIn(BaseModel):
    consent: bool = False
    consent_contact: bool = False
    reporter_name: str = ""
    reporter_phone: str = ""
    reporter_email: str = ""
    description_override: str | None = None
    removed_attachments: list[str] = Field(default_factory=list)


@router.post("/cases/{case_id}/attachments")
async def upload_case_attachments(case_id: str, files: list[UploadFile] = File(...)):
    case = db.get_case(case_id)
    if not case:
        raise HTTPException(status_code=404, detail="Case not found")
    if len(files) > att_mod.MAX_FILES_PER_CASE:
        raise HTTPException(status_code=400, detail=f"Maximum {att_mod.MAX_FILES_PER_CASE} images allowed.")

    saved_list = list(case["data"].get("attachments") or [])
    for f in files:
        raw = await f.read()
        try:
            meta = att_mod.save_case_attachment(case_id, f.filename or "photo.jpg", raw)
            saved_list.append(meta)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    data = dict(case["data"])
    data["attachments"] = saved_list
    data["media_urls"] = [a["url"] for a in saved_list if a.get("url")]
    obs = [o for a in saved_list for o in (a.get("visual_observations") or [])]
    if obs:
        data["visual_observations"] = obs
    db.update_data(case_id, data)
    return {"case_id": case_id, "attachments": saved_list, "media_urls": data["media_urls"]}


@router.post("/cases/{case_id}/email/preview")
def preview_case_email(case_id: str, body: EmailPreviewIn | None = None):
    case = db.get_case(case_id)
    if not case:
        raise HTTPException(status_code=404, detail="Case not found")

    mode = outbox.get_email_mode()
    data = dict(case["data"])
    data["id"] = case_id
    data["issue_type"] = case["issue_type"]
    data["severity"] = case["severity"]
    if body:
        if body.description_override is not None:
            data["description_override"] = body.description_override
        data["reporter_name"] = body.reporter_name
        data["reporter_phone"] = body.reporter_phone
        data["reporter_email"] = body.reporter_email

    plan = resolve_recipients(data, mode=mode)
    ref = case.get("reference") or data.get("reference") or make_ref()
    raw_atts = data.get("attachments") or []
    kept_atts, oversized_link = att_mod.check_attachments_size_limit(raw_atts)

    draft = draft_complaint(
        data,
        ref,
        consent_contact=bool(body and body.consent_contact),
        attachments=kept_atts,
        oversized_link=oversized_link,
    )
    with db.db() as c:
        db.add_event(c, case_id, "email_drafted", f"Email draft prepared ({ref}, mode={mode}).")

    return {
        "case_id": case_id,
        "reference": ref,
        "mode": mode,
        "draft": draft,
        "recipient_plan": plan.model_dump(),
        "attachments": raw_atts,
        "oversized_link": oversized_link,
        "notice": "Email reaches an officer directly but does not create an official GHMC grievance ID.",
    }


@router.post("/cases/{case_id}/email/send")
def send_case_email(case_id: str, body: EmailSendIn, background_tasks: BackgroundTasks):
    if not body.consent:
        raise HTTPException(status_code=400, detail="Explicit resident consent is required before sending email.")

    case = db.get_case(case_id)
    if not case:
        raise HTTPException(status_code=404, detail="Case not found")

    mode = outbox.get_email_mode()
    data = dict(case["data"])
    data["id"] = case_id
    data["issue_type"] = case["issue_type"]
    data["severity"] = case["severity"]
    if body.description_override is not None:
        data["description_override"] = body.description_override
    data["reporter_name"] = body.reporter_name
    data["reporter_phone"] = body.reporter_phone
    data["reporter_email"] = body.reporter_email

    plan = resolve_recipients(data, mode=mode)
    ref = case.get("reference") or data.get("reference") or make_ref()
    raw_atts = [a for a in (data.get("attachments") or []) if a.get("filename") not in body.removed_attachments]
    kept_atts, oversized_link = att_mod.check_attachments_size_limit(raw_atts)

    draft = draft_complaint(
        data,
        ref,
        consent_contact=body.consent_contact,
        attachments=kept_atts,
        oversized_link=oversized_link,
    )

    with db.db() as c:
        db.add_event(c, case_id, "email_consented", f"Resident consented to send email ({ref}, mode={mode}).")

    queued = outbox.queue_email(
        case_id=case_id,
        kind="initial",
        recipients=[r.model_dump() for r in plan.primary],
        cc=[r.model_dump() for r in plan.cc],
        subject=draft["subject"],
        body_text=draft["body"],
        attachments=kept_atts,
        cluster_id=data.get("cluster_id") or case_id,
        mode_override=mode,
    )

    if mode == "dry_run":
        outbox.flush_outbox(case_id=case_id)
    elif queued.get("status") == "queued":
        background_tasks.add_task(outbox.flush_outbox, case_id)

    handoff = HandoffDispatcher().send(data, {**draft, "reference": ref}).model_dump()
    rows = outbox.list_case_emails(case_id)
    latest = rows[0] if rows else queued

    wa_res = None
    if latest.get("status") not in ("blocked", "failed"):
        rec_str = ", ".join(latest.get("recipients") or []) or "GHMC Office"
        wa_res = whatsapp.send_case_update(
            case_id,
            "email_sent",
            to_phone=body.reporter_phone or None,
            extra={"recipients": rec_str, "reference": ref},
        )
        if wa_res and body.reporter_phone:
            background_tasks.add_task(whatsapp.send_cloud_whatsapp_text, body.reporter_phone, wa_res["body"])

    return {
        "ok": latest.get("status") not in ("blocked", "failed"),
        "case_id": case_id,
        "reference": ref,
        "mode": mode,
        "outbox": latest,
        "whatsapp": wa_res,
        "recipient_plan": plan.model_dump(),
        "handoff": handoff,
        "email": {
            "status": latest.get("status"),
            "recipients": latest.get("recipients", []),
            "mode": mode,
            "message_id": latest.get("message_id") or None,
        },
        "notice": "Email reaches an officer directly but does not create an official GHMC grievance ID.",
    }


@router.get("/cases/{case_id}/email")
def get_case_emails(case_id: str):
    case = db.get_case(case_id)
    if not case:
        raise HTTPException(status_code=404, detail="Case not found")
    mode = outbox.get_email_mode()
    plan = resolve_recipients({**case["data"], "issue_type": case["issue_type"], "severity": case["severity"]}, mode=mode)
    return {
        "case_id": case_id,
        "mode": mode,
        "outbox": outbox.list_case_emails(case_id),
        "recipient_plan": plan.model_dump(),
    }


@router.post("/webhooks/email")
def email_webhook(payload: dict):
    return outbox.handle_email_webhook(payload)


@router.get("/email/status")
def email_status():
    mode = outbox.get_email_mode()
    disabled = (os.getenv("EMAIL_DISABLED") or "false").strip().lower() == "true"
    entries = load_recipients()
    verified_count = sum(1 for e in entries if e.verified)
    kpis = outbox.compute_email_kpis()
    return {
        "mode": mode,
        "disabled": disabled,
        "transport_reachable": bool(os.getenv("SMTP_HOST") or mode == "dry_run"),
        "verified_recipients": verified_count,
        "total_recipients": len(entries),
        "has_unverified_coverage": verified_count < len(entries),
        "queue_depth": kpis["queue_depth"],
        "kpis": kpis,
    }


@router.get("/cases/{case_id}/dossier.pdf")
def download_case_dossier(case_id: str):
    case = db.get_case(case_id)
    if not case:
        raise HTTPException(status_code=404, detail="Case not found")
    pdf_bytes = build_grievance_dossier_pdf(case)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="NagarVaani-Dossier-{case_id}.pdf"'},
    )


@router.post("/dev/email/flush")
def dev_flush_email():
    mode = outbox.get_email_mode()
    if mode == "live":
        raise HTTPException(status_code=403, detail="Manual dev flush is restricted to dry_run or sandbox mode.")
    processed = outbox.flush_outbox()
    return {"mode": mode, "processed": processed}
