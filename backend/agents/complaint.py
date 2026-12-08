"""Formal bilingual civic complaint composition with deterministic facts."""
from __future__ import annotations

import json
import os
import re
import smtplib
import uuid
from datetime import datetime, timezone
from email.message import EmailMessage
from pydantic import BaseModel

import db
import llm
from agents.triage import ROUTING, JURISDICTIONS
from dispatch.registry import dispatch_all
from dispatch.recipients import resolve_recipients

RESIDENT_COPY_HEADER = {
    "en": "Your complaint copy",
    "te": "మీ ఫిర్యాదు ప్రతి",
    "hi": "आपकी शिकायत की प्रति",
}

FOOTER_TEXT = (
    "Sent via NagarVaani on behalf of a resident. "
    "This is a citizen-submitted report, not an official GHMC communication."
)

_PHONE_RE = re.compile(r"(?<!\d)(?:\+91[\s-]?)?[6-9]\d{9}(?!\d)")
_AADHAAR_RE = re.compile(r"(?<!\d)\d{4}[\s-]?\d{4}[\s-]?\d{4}(?!\d)")
_EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")

SYSTEM = """You polish the one-line summary of a civic complaint in formal, polite English.
Return JSON with exact keys: "summary", "resident_copy".
Never invent facts, numbers, or locations. Keep summary under 35 words."""


class _PolishOut(BaseModel):
    summary: str
    resident_copy: str = ""


class ComplaintDraft(BaseModel):
    subject: str
    body: str
    resident_copy: str = ""


class ComplaintOut(BaseModel):
    reference: str
    subject: str
    body: str
    resident_copy: str = ""
    sent: bool
    dry_run: bool = True
    sent_to: str | None = None
    error: str | None = None
    dispatch_results: list[dict] = []
    email: dict = {}


def make_ref() -> str:
    return f"NV-{uuid.uuid4().hex[:6].upper()}"


def _redact_pii(text: str) -> str:
    if not text:
        return ""
    out = _EMAIL_RE.sub("[REDACTED_EMAIL]", text)
    out = _AADHAAR_RE.sub("[REDACTED_ID]", out)
    out = _PHONE_RE.sub("[REDACTED_PHONE]", out)
    return out


def _compose_subject(case: dict, ref: str) -> str:
    issue = (case.get("issue_type") or "other").replace("_", " ").title()
    location = case.get("location_text") or "Location not specified"
    area = case.get("circle") or case.get("ward_name") or case.get("zone") or "Hyderabad"
    severity = (case.get("severity") or "medium").lower()
    prefix = "URGENT: " if severity == "urgent" or case.get("emergency") else ""
    return f"{prefix}[NagarVaani Ref {ref}] {issue} at {location}, {area} - {severity}"


def _build_deterministic_body(
    case: dict,
    ref: str,
    summary_override: str | None = None,
    consent_contact: bool = False,
    attachments: list[dict] | None = None,
    oversized_link: str | None = None,
) -> str:
    issue = (case.get("issue_type") or "other").replace("_", " ")
    location = case.get("location_text") or "Location not specified"
    ward = case.get("ward_name") or "Unknown ward"
    zone = case.get("zone") or "Unknown zone"
    circle = case.get("circle") or ward
    lat = case.get("lat")
    lng = case.get("lng")
    maps_link = f"https://maps.google.com/?q={lat},{lng}" if (lat is not None and lng is not None) else "Not provided"
    accuracy = case.get("location_accuracy") or ("GPS coordinates" if lat is not None else "Text landmark only")

    duration = case.get("duration_days")
    duration_text = f"{duration} day(s)" if duration is not None else "Not specified"
    water = case.get("water_in_homes")
    water_text = "Yes" if water is True else ("No" if water is False else "Not specified")
    vulnerable = case.get("vulnerable")
    vuln_text = "Yes" if vulnerable is True or (isinstance(vulnerable, list) and len(vulnerable) > 0) else "None reported"
    emergency_text = "YES (Urgent)" if (case.get("emergency") or case.get("severity") == "urgent") else "No"

    affected = case.get("affected_count") or 1
    cluster_id = case.get("cluster_id") or case.get("id") or ref
    report_count = case.get("report_count") or affected
    date_range = case.get("date_range") or "Current report"

    ctx = case.get("location_context") or {}
    flood = ctx.get("flood_point")
    weather = ctx.get("weather")
    flood_line = (
        f"Near known flood-prone point: {flood.get('name')} ({flood.get('distance_m')}m, source: OpenCity reference data)"
        if flood
        else "Flood-prone point: None recorded nearby (source: OpenCity reference data)"
    )
    rain_line = (
        f"Rainfall: last 24h {weather.get('rain_last_24h_mm', 0)} mm, next 24h {weather.get('rain_next_24h_mm', 0)} mm "
        f"(source: {weather.get('source', 'Open-Meteo')}, fetched_at: {weather.get('fetched_at', 'n/a')})"
        if weather
        else "Rainfall: Weather data unavailable at filing time"
    )

    raw_desc = case.get("description_override") or case.get("original_text") or ""
    clean_desc = raw_desc if consent_contact else _redact_pii(raw_desc)
    summary = summary_override or f"Formal civic report regarding {issue} at {location} ({ward}, {zone})."

    if consent_contact and (case.get("reporter_name") or case.get("reporter_phone") or case.get("reporter_email")):
        contact_line = (
            f"Reporter contact (consented): {case.get('reporter_name') or 'Resident'} | "
            f"Phone: {case.get('reporter_phone') or 'N/A'} | Email: {case.get('reporter_email') or 'N/A'}"
        )
    else:
        contact_line = "Reporter contact: Not shared (please reply to this email thread)."

    att_list = attachments or []
    if oversized_link:
        photo_line = f"Photos: Exceeded size limit; secure expiring link: {oversized_link}"
    elif att_list:
        photo_line = f"Photos: {len(att_list)} sanitized image(s) attached."
    else:
        photo_line = "Photos: None attached."

    sim_ts = db.sim_now().isoformat(timespec="seconds")
    utc_ts = datetime.now(timezone.utc).isoformat(timespec="seconds")
    case_id = case.get("id") or ref
    tracking_url = f"{os.getenv('APP_BASE_URL', 'http://localhost:5173')}/dashboard?case={case_id}"

    return "\n".join([
        f"Summary: {summary}",
        "",
        f"Location: {location} | Ward: {ward} | Circle: {circle} | Zone: {zone}",
        f"Map: {maps_link} ({accuracy})",
        "",
        f"Issue Details: Type={issue} | Duration={duration_text} | Water in homes={water_text} | Vulnerable={vuln_text} | Emergency={emergency_text}",
        f"Resident note: \"{clean_desc}\"",
        "",
        f"Impact: {affected} family/families affected | Cluster={cluster_id} | Reports={report_count} ({date_range})",
        f"Context: {flood_line}; {rain_line}",
        "",
        "Request: Please inspect and resolve within the applicable service timeline; please reply with the action taken.",
        contact_line,
        photo_line,
        "",
        f"Reference: {ref} | Tracking: {tracking_url}",
        f"Timestamp (sim / UTC): {sim_ts} / {utc_ts}",
        FOOTER_TEXT,
    ])


def _resident_copy_text(case: dict, ref: str) -> str:
    issue = (case.get("issue_type") or "other").replace("_", " ")
    location = case.get("location_text") or "Location not specified"
    lang = case.get("language") or "en"
    raw_dept = case.get("department") or case.get("department_en") or "Municipal Department"
    dept = (raw_dept.get(lang) or raw_dept.get("en") or "Municipal Department") if isinstance(raw_dept, dict) else raw_dept
    severity = (case.get("severity") or "medium").upper()
    if lang == "te":
        return f"{RESIDENT_COPY_HEADER['te']} ({ref}): {location} వద్ద {issue} సమస్యను {dept}కు పంపించాము. ప్రాధాన్యత: {severity}."
    if lang == "hi":
        return f"{RESIDENT_COPY_HEADER['hi']} ({ref}): {location} पर {issue} की शिकायत {dept} को भेज दी गई है। प्राथमिकता: {severity}।"
    return f"{RESIDENT_COPY_HEADER['en']} ({ref}): Your {issue} report at {location} has been prepared for {dept} (urgency: {severity})."


def _fallback_draft(case: dict, ref: str, consent_contact: bool = False, attachments: list[dict] | None = None) -> dict:
    subject = _compose_subject(case, ref)
    body = _build_deterministic_body(case, ref, consent_contact=consent_contact, attachments=attachments)
    resident_copy = _resident_copy_text(case, ref)
    return ComplaintDraft(subject=subject, body=body, resident_copy=resident_copy).model_dump()


def draft_complaint(
    case: dict,
    ref: str,
    consent_contact: bool = False,
    attachments: list[dict] | None = None,
    oversized_link: str | None = None,
) -> dict:
    """Compose formal email with deterministic facts and optional LLM summary polish."""
    summary_override = None
    resident_copy = _resident_copy_text(case, ref)
    if llm.get_client() is not None:
        polish = llm.call_json(
            SYSTEM,
            json.dumps({
                "issue_type": case.get("issue_type"),
                "location_text": case.get("location_text"),
                "ward_name": case.get("ward_name"),
                "severity": case.get("severity"),
                "language": case.get("language", "en"),
            }, ensure_ascii=False),
            schema=_PolishOut,
            retries=1,
        )
        if polish and polish.get("summary"):
            summary_override = polish["summary"].strip()
        if polish and polish.get("resident_copy"):
            resident_copy = polish["resident_copy"].strip()

    subject = _compose_subject(case, ref)
    body = _build_deterministic_body(
        case,
        ref,
        summary_override=summary_override,
        consent_contact=consent_contact,
        attachments=attachments,
        oversized_link=oversized_link,
    )
    return ComplaintDraft(subject=subject, body=body, resident_copy=resident_copy).model_dump()


def compose_lifecycle_email(kind: str, case: dict, extra: dict | None = None) -> dict:
    """Compose follow-up, escalation, cluster_update, or verification_result emails."""
    ex = extra or {}
    data = case.get("data") or case
    ref = case.get("reference") or data.get("reference") or make_ref()
    issue = (case.get("issue_type") or data.get("issue_type") or "other").replace("_", " ")
    location = data.get("location_text") or case.get("location_text") or "Location not specified"
    affected = data.get("affected_count", 1)
    prior_refs = ex.get("prior_refs") or [ref]
    prior_date = ex.get("prior_date") or case.get("created_at") or "earlier"

    if kind == "followup_reminder":
        subject = f"[Reminder] [NagarVaani Ref {ref}] No action yet: {issue} at {location}"
        body = (
            f"Follow-up Reminder for Reference {ref} (filed {prior_date}).\n"
            f"Issue: {issue} at {location}. Families affected: {affected}.\n"
            f"No resolution update has been recorded after {ex.get('days', 1)} day(s). "
            f"Please inspect and reply with the action taken.\n\n{FOOTER_TEXT}"
        )
    elif kind == "escalation_to_next_level":
        target = ex.get("target") or "Senior Authority"
        subject = f"[Escalation] [NagarVaani Ref {ref}] Escalated to {target}: {issue} at {location}"
        body = (
            f"To: {target}\n\n"
            f"Escalation Notice quoting prior reference(s): {', '.join(prior_refs)} (initial date: {prior_date}).\n"
            f"Issue: {issue} at {location}. Families affected: {affected}.\n"
            f"Pending for {ex.get('days', 1)} day(s) without verified resolution. "
            f"Please intervene per GHMC service escalation guidelines.\n\n{FOOTER_TEXT}"
        )
    elif kind == "cluster_update":
        subject = f"[Cluster Update] [NagarVaani Ref {ref}] {affected} families affected at {location}"
        body = (
            f"Cluster Impact Update for Reference {ref}.\n"
            f"Additional residents reported the same {issue} at {location}. "
            f"Total families affected is now {affected}.\n\n{FOOTER_TEXT}"
        )
    else:  # verification_result
        note = ex.get("note") or "Resident reported the issue is still unresolved."
        subject = f"[Reopened] [NagarVaani Ref {ref}] Fix verification failed at {location}"
        body = (
            f"Verification Result for Reference {ref}.\n"
            f"The department marked {issue} at {location} as fixed, but resident verification reports it is NOT fixed.\n"
            f"Resident note: \"{note}\"\n"
            f"Case has been reopened.\n\n{FOOTER_TEXT}"
        )

    return {"reference": ref, "subject": subject, "body": body}


def send_email(subject: str, body: str, dept_email: str | None = None):
    mode = (os.getenv("EMAIL_MODE") or "dry_run").strip().lower()
    target = (os.getenv("DEPT_EMAIL_OVERRIDE") or os.getenv("TEST_INBOX") or dept_email or "sandbox@nagarvaani.local").strip()

    if mode not in ("smtp", "live"):
        return True, True, target, None

    user = os.getenv("SMTP_USER")
    password = os.getenv("SMTP_APP_PASSWORD") or os.getenv("SMTP_PASSWORD")
    host = os.getenv("SMTP_HOST", "smtp.gmail.com")
    port = int(os.getenv("SMTP_PORT", "465"))
    if not (user and password and target):
        return False, False, target, "SMTP mode enabled, but SMTP credentials are missing."
    try:
        msg = EmailMessage()
        msg["From"] = os.getenv("SENDER_ADDRESS") or user
        msg["To"] = target
        if os.getenv("REPLY_TO_ADDRESS"):
            msg["Reply-To"] = os.getenv("REPLY_TO_ADDRESS")
        msg["Subject"] = subject
        msg.set_content(body)
        with smtplib.SMTP_SSL(host, port) as server:
            server.login(user, password)
            server.send_message(msg)
        return True, False, target, None
    except Exception as exc:
        return False, False, target, f"Sending failed: {exc}"


def run_complaint(case: dict) -> dict:
    ref = make_ref()
    draft = draft_complaint(case, ref)
    auth_id = case.get("authority_id") or "ghmc"
    jur = JURISDICTIONS.get(auth_id, JURISDICTIONS["unknown"])
    channels = jur.get("dispatch") or ["email", "handoff"]

    plan = resolve_recipients(case)
    enriched_case = {
        **case,
        "jurisdiction_contact": case.get("jurisdiction_contact") or jur.get("contact") or {},
        "recipient_plan": plan.model_dump(),
    }
    draft_with_ref = {**draft, "reference": ref}
    results = [r.model_dump() for r in dispatch_all(enriched_case, draft_with_ref, channels=channels)]

    email_res = next((r for r in results if r["channel"] == "email"), None)
    sent = bool(email_res and email_res["ok"]) or any(r["ok"] for r in results)
    dry_run = bool(email_res and email_res.get("dry_run"))
    error = email_res.get("error") if email_res and not email_res["ok"] else None
    target = (os.getenv("DEPT_EMAIL_OVERRIDE") or os.getenv("TEST_INBOX") or "sandbox@nagarvaani.local").strip()
    mode = (os.getenv("EMAIL_MODE") or "dry_run").strip().lower()

    out = ComplaintOut(
        reference=ref,
        subject=draft["subject"],
        body=draft["body"],
        resident_copy=draft.get("resident_copy", ""),
        sent=sent,
        dry_run=dry_run,
        sent_to=target if (email_res and email_res["ok"]) else None,
        error=error,
        dispatch_results=results,
        email={
            "status": "queued" if sent else "failed",
            "recipients": [r.email for r in plan.primary],
            "mode": mode,
            "message_id": None,
        },
    )
    return out.model_dump()
