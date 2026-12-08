"""WhatsApp Agent for NagarVaani civic issue updates and resolution reminders."""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import urllib.parse
import urllib.request
import uuid
from datetime import datetime, timezone

import db

_TEMPLATES = {
    "issue_taken": {
        "en": (
            "NagarVaani Update: Your issue {case_id} ({issue}) at {location} has been taken up "
            "and routed to {department}. Expected SLA: {sla_days} day(s)."
        ),
        "te": (
            "NagarVaani సమాచారం: {location} వద్ద మీ {issue} ఫిర్యాదు ({case_id}) స్వీకరించబడింది "
            "మరియు {department} కు పంపబడింది. SLA: {sla_days} రోజులు."
        ),
        "hi": (
            "NagarVaani अपडेट: {location} पर आपकी {issue} शिकायत ({case_id}) दर्ज कर ली गई है "
            "और {department} को भेजी गई है। SLA: {sla_days} दिन।"
        ),
    },
    "in_progress": {
        "en": (
            "NagarVaani Process Update: Case {case_id} ({issue} at {location}) is currently '{status}' "
            "with {department}. {note}"
        ),
        "te": (
            "NagarVaani స్థితి సమాచారం: కేసు {case_id} ({location}) ప్రస్తుతం '{status}' దశలో ఉంది ({department}). {note}"
        ),
        "hi": (
            "NagarVaani प्रक्रिया अपडेट: मामला {case_id} ({location}) अभी '{status}' स्थिति में है ({department})। {note}"
        ),
    },
    "escalation_reminder": {
        "en": (
            "NagarVaani Reminder: Case {case_id} ({issue} at {location}) has been pending for {days} day(s) "
            "({affected} families affected) and was escalated to {target}."
        ),
        "te": (
            "NagarVaani రిమైండర్: కేసు {case_id} ({location}) {days} రోజులుగా పెండింగ్‌లో ఉంది "
            "({affected} కుటుంబాలు). {target} కు ఎస్కలేట్ చేయబడింది."
        ),
        "hi": (
            "NagarVaani रिमाइंडर: मामला {case_id} ({location}) {days} दिनों से लंबित है "
            "({affected} परिवार प्रभावित)। {target} को एस्केलेट किया गया है।"
        ),
    },
    "resolution_check": {
        "en": (
            "NagarVaani Verification: {department} marked case {case_id} ({issue} at {location}) as FIXED. "
            "Is it really resolved? Reply 'YES {case_id}' to confirm or 'NO {case_id}' to reopen."
        ),
        "te": (
            "NagarVaani నిర్ధారణ: {department} కేసు {case_id} ({location}) పరిష్కారమైందని తెలిపింది. "
            "నిజంగా పరిష్కారమైందా? అవునైతే 'YES {case_id}', లేదంటే 'NO {case_id}' అని రిప్లై ఇవ్వండి."
        ),
        "hi": (
            "NagarVaani सत्यापन: {department} ने मामला {case_id} ({location}) ठीक होने की सूचना दी है। "
            "क्या यह सच में ठीक हो गया? पुष्टि के लिए 'YES {case_id}' या फिर से खोलने के लिए 'NO {case_id}' लिखें।"
        ),
    },
    "resolution_confirmed": {
        "en": "NagarVaani: Thank you! Case {case_id} has been verified as resolved and closed.",
        "te": "NagarVaani: ధన్యవాదాలు! కేసు {case_id} పరిష్కారమైనట్లు నిర్ధారించబడింది.",
        "hi": "NagarVaani: धन्यवाद! मामला {case_id} सफलतापूर्वक बंद कर दिया गया है।",
    },
    "reopened": {
        "en": "NagarVaani: Case {case_id} has been REOPENED because the issue persists. Escalation timer restarted.",
        "te": "NagarVaani: సమస్య ఇంకా ఉన్నందున కేసు {case_id} మళ్ళీ తెరవబడింది.",
        "hi": "NagarVaani: समस्या बनी रहने के कारण मामला {case_id} फिर से खोल दिया गया है।",
    },
    "email_sent": {
        "en": (
            "NagarVaani Update: Your issue {case_id} ({reference} - {issue} at {location}) "
            "has been forwarded to the GHMC office ({recipients}). You will receive WhatsApp updates on progress and resolution."
        ),
        "te": (
            "NagarVaani సమాచారం: మీ సమస్య {case_id} ({reference} - {location}) GHMC కార్యాలయానికి ({recipients}) "
            "పంపబడింది (ఫార్వర్డ్ చేయబడింది). తదుపరి పురోగతి మరియు పరిష్కార వివరాలు వాట్సాప్‌లో పంపబడతాయి."
        ),
        "hi": (
            "NagarVaani अपडेट: आपकी शिकायत {case_id} ({reference} - {location}) GHMC कार्यालय ({recipients}) को "
            "भेज (फॉरवर्ड कर) दी गई है। आगे की प्रगति और समाधान के अपडेट आपको व्हाट्सएप पर मिलेंगे।"
        ),
    },
}

_SLA_MAP = {"urgent": 1, "high": 2, "medium": 3, "low": 5}


def ensure_whatsapp_table() -> None:
    with db.db() as c:
        c.execute(
            """CREATE TABLE IF NOT EXISTS whatsapp_messages (
                id TEXT PRIMARY KEY,
                case_id TEXT NOT NULL,
                to_phone TEXT NOT NULL,
                language TEXT DEFAULT 'en',
                kind TEXT NOT NULL,
                body TEXT NOT NULL,
                status TEXT NOT NULL,
                dry_run INTEGER DEFAULT 1,
                created_at TEXT NOT NULL
            )"""
        )
        c.execute("CREATE INDEX IF NOT EXISTS idx_wa_case_id ON whatsapp_messages(case_id)")


def get_mode() -> str:
    mode = (os.getenv("WHATSAPP_MODE") or "dry_run").strip().lower()
    if mode in ("twilio", "meta", "dry_run"):
        return mode
    return "dry_run"


def mask_phone(phone: str) -> str:
    digits = re.sub(r"\D", "", phone or "")
    if len(digits) <= 4:
        return "****"
    return f"******{digits[-4:]}"


def format_message(kind: str, case: dict, extra: dict | None = None) -> str:
    data = case.get("data") or {}
    lang = data.get("language") or case.get("language") or "en"
    if lang not in ("en", "te", "hi"):
        lang = "en"
    tpl_map = _TEMPLATES.get(kind) or _TEMPLATES["in_progress"]
    tpl = tpl_map.get(lang, tpl_map["en"])
    ex = extra or {}
    return tpl.format(
        case_id=case["id"],
        issue=(case.get("issue_type") or "civic issue").replace("_", " "),
        location=data.get("location_text") or case.get("location_text") or "your area",
        department=data.get("department_en") or "GHMC",
        sla_days=_SLA_MAP.get(case.get("severity") or "medium", 3),
        status=case.get("status") or "open",
        note=ex.get("note") or "",
        days=ex.get("days", 1),
        affected=data.get("affected_count", 1),
        target=ex.get("target") or "Senior Officer",
        recipients=ex.get("recipients") or (data.get("department_en") or "GHMC Office"),
        reference=ex.get("reference") or case.get("reference") or case["id"],
    ).strip()


def _deliver_external(to_phone: str, body: str, mode: str) -> tuple[str, bool, str | None]:
    if mode == "twilio":
        sid = os.getenv("TWILIO_ACCOUNT_SID", "").strip()
        token = os.getenv("TWILIO_AUTH_TOKEN", "").strip()
        from_num = os.getenv("TWILIO_WHATSAPP_FROM", "").strip()
        if not (sid and token and from_num):
            return "logged_dry_run_missing_creds", True, "Missing Twilio credentials"
        url = f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json"
        payload = urllib.parse.urlencode({
            "From": from_num if from_num.startswith("whatsapp:") else f"whatsapp:{from_num}",
            "To": to_phone if to_phone.startswith("whatsapp:") else f"whatsapp:{to_phone}",
            "Body": body,
        }).encode("utf-8")
        req = urllib.request.Request(url, data=payload, method="POST")
        auth_b64 = base64.b64encode(f"{sid}:{token}".encode()).decode()
        req.add_header("Authorization", f"Basic {auth_b64}")
        try:
            with urllib.request.urlopen(req, timeout=8) as resp:
                return ("sent" if resp.status < 300 else "failed"), False, None
        except Exception as exc:
            return "failed", False, str(exc)

    if mode == "meta":
        token = (os.getenv("WHATSAPP_TOKEN") or os.getenv("WHATSAPP_CLOUD_TOKEN") or "").strip()
        phone_id = os.getenv("WHATSAPP_PHONE_NUMBER_ID", "").strip()
        if not (token and phone_id):
            return "logged_dry_run_missing_creds", True, "Missing Meta WhatsApp credentials"
        url = f"https://graph.facebook.com/v19.0/{phone_id}/messages"
        payload = json.dumps({
            "messaging_product": "whatsapp",
            "to": re.sub(r"\D", "", to_phone),
            "type": "text",
            "text": {"body": body},
        }).encode("utf-8")
        req = urllib.request.Request(url, data=payload, method="POST")
        req.add_header("Authorization", f"Bearer {token}")
        req.add_header("Content-Type", "application/json")
        try:
            with urllib.request.urlopen(req, timeout=8) as resp:
                return ("sent" if resp.status < 300 else "failed"), False, None
        except Exception as exc:
            return "failed", False, str(exc)

    return "sent_dry_run", True, None


def _resolve_recipient_phone(case: dict, override_phone: str | None = None) -> str:
    if override_phone and override_phone.strip():
        return override_phone.strip()
    data = case.get("data") or {}
    if data.get("resident_phone"):
        return str(data["resident_phone"])
    uid = case.get("user_id")
    if uid:
        with db.db() as c:
            row = c.execute("SELECT mobile FROM users WHERE id = ?", (uid,)).fetchone()
            if row and row["mobile"]:
                return row["mobile"]
    return os.getenv("WHATSAPP_DEMO_PHONE", "+919000000000")


def send_case_update(
    case_id: str,
    kind: str,
    to_phone: str | None = None,
    extra: dict | None = None,
) -> dict | None:
    """Send (or dry-run log) a WhatsApp lifecycle update for a case."""
    ensure_whatsapp_table()
    case = db.get_case(case_id)
    if not case:
        return None

    recipient = _resolve_recipient_phone(case, to_phone)
    body = format_message(kind, case, extra=extra)
    mode = get_mode()
    status, dry_run, err = _deliver_external(recipient, body, mode)

    msg_id = "WA-" + uuid.uuid4().hex[:8].upper()
    ts = db.sim_now().isoformat(timespec="seconds")
    lang = (case.get("data") or {}).get("language") or case.get("language") or "en"

    with db.db() as c:
        c.execute(
            """INSERT INTO whatsapp_messages
               (id, case_id, to_phone, language, kind, body, status, dry_run, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (msg_id, case_id, recipient, lang, kind, body, status, 1 if dry_run else 0, ts),
        )
        db.add_event(c, case_id, "whatsapp_sent", f"WhatsApp ({kind}, {'dry-run' if dry_run else 'live'}): {body[:120]}")

    return {
        "id": msg_id,
        "case_id": case_id,
        "to_phone_masked": mask_phone(recipient),
        "language": lang,
        "kind": kind,
        "body": body,
        "status": status,
        "dry_run": dry_run,
        "error": err,
        "created_at": ts,
    }


def list_messages(case_id: str | None = None, limit: int = 50) -> list[dict]:
    ensure_whatsapp_table()
    with db.db() as c:
        if case_id:
            rows = c.execute(
                "SELECT * FROM whatsapp_messages WHERE case_id = ? ORDER BY created_at DESC LIMIT ?",
                (case_id, limit),
            ).fetchall()
        else:
            rows = c.execute(
                "SELECT * FROM whatsapp_messages ORDER BY created_at DESC LIMIT ?",
                (limit,),
            ).fetchall()
    out = []
    for r in rows:
        d = dict(r)
        d["to_phone_masked"] = mask_phone(d.pop("to_phone", ""))
        d["dry_run"] = bool(d.get("dry_run"))
        out.append(d)
    return out


def send_due_reminders() -> list[dict]:
    """Send WhatsApp process/verification reminders for active or fixed_claimed cases."""
    ensure_whatsapp_table()
    now = db.sim_now()
    sent = []
    with db.db() as c:
        rows = c.execute(
            "SELECT id, status, severity, created_at FROM cases WHERE status IN ('open', 'sent', 'escalated', 'reopened', 'fixed_claimed')"
        ).fetchall()

    for r in rows:
        cid = r["id"]
        kind = "resolution_check" if r["status"] == "fixed_claimed" else "in_progress"
        # Avoid duplicate reminders for the same case & kind within 24h
        with db.db() as c:
            prev = c.execute(
                "SELECT created_at FROM whatsapp_messages WHERE case_id = ? AND kind = ? ORDER BY created_at DESC LIMIT 1",
                (cid, kind),
            ).fetchone()
        if prev:
            prev_dt = datetime.fromisoformat(prev["created_at"])
            if prev_dt.tzinfo is None:
                prev_dt = prev_dt.replace(tzinfo=timezone.utc)
            if (now - prev_dt).total_seconds() < 86400:
                continue

        res = send_case_update(cid, kind, extra={"note": "Automated reminder: checking current status."})
        if res:
            sent.append(res)
    return sent


def build_verification_poll_payload(case_id: str, dept: str, issue: str, to_phone: str = "919876543210") -> dict:
    """Build Meta WhatsApp Cloud API interactive Resolution Truth button payload."""
    return {
        "messaging_product": "whatsapp",
        "to": re.sub(r"\D", "", to_phone),
        "type": "interactive",
        "interactive": {
            "type": "button",
            "body": {
                "text": (
                    f"*{dept}* marked your issue *{case_id} ({issue})* as SOLVED.\n\n"
                    "Look outside—is the issue actually fixed?"
                )
            },
            "action": {
                "buttons": [
                    {"type": "reply", "reply": {"id": f"VERIFY_YES_{case_id}", "title": "Yes, It's Fixed"}},
                    {"type": "reply", "reply": {"id": f"VERIFY_NO_{case_id}", "title": "Still Broken"}},
                ]
            },
        },
    }


def build_officer_magic_link(case_id: str) -> str:
    secret = (os.getenv("AUTH_SECRET") or "nagarvaani-officer-magic").encode("utf-8")
    sig = hmac.new(secret, case_id.encode("utf-8"), hashlib.sha256).hexdigest()[:16]
    base = os.getenv("APP_BASE_URL", "http://localhost:8000")
    return f"{base}/whatsapp/magic/{case_id}?sig={sig}"


def verify_officer_magic_sig(case_id: str, sig: str) -> bool:
    secret = (os.getenv("AUTH_SECRET") or "nagarvaani-officer-magic").encode("utf-8")
    expected = hmac.new(secret, case_id.encode("utf-8"), hashlib.sha256).hexdigest()[:16]
    return hmac.compare_digest(expected, (sig or "").strip())


async def send_cloud_whatsapp_text(to_phone: str, text: str) -> bool:
    """Send live text via Meta WhatsApp Cloud API when configured."""
    token = (os.getenv("WHATSAPP_TOKEN") or os.getenv("WHATSAPP_CLOUD_TOKEN") or "").strip()
    phone_id = (os.getenv("WHATSAPP_PHONE_NUMBER_ID") or "").strip()
    if not (token and phone_id):
        return False
    import httpx

    url = f"https://graph.facebook.com/v21.0/{phone_id}/messages"
    headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
    payload = {
        "messaging_product": "whatsapp",
        "to": re.sub(r"\D", "", to_phone),
        "type": "text",
        "text": {"body": text},
    }
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(url, headers=headers, json=payload)
            return resp.status_code < 300
    except Exception:
        return False


async def transcribe_whatsapp_audio(media_id: str) -> str:
    """Fetch WhatsApp voice note and transcribe via Groq Whisper or Gemini fallback."""
    token = (os.getenv("WHATSAPP_TOKEN") or os.getenv("WHATSAPP_CLOUD_TOKEN") or "").strip()
    if not token:
        return ""
    import httpx

    headers = {"Authorization": f"Bearer {token}"}
    async with httpx.AsyncClient(timeout=20.0) as client:
        meta_resp = await client.get(f"https://graph.facebook.com/v21.0/{media_id}", headers=headers)
        media_url = meta_resp.json().get("url")
        if not media_url:
            return ""
        audio_resp = await client.get(media_url, headers=headers)
        audio_bytes = audio_resp.content

    groq_key = (os.getenv("GROQ_API_KEY") or "").strip()
    if groq_key:
        try:
            async with httpx.AsyncClient(timeout=25.0) as client:
                r = await client.post(
                    "https://api.groq.com/openai/v1/audio/transcriptions",
                    headers={"Authorization": f"Bearer {groq_key}"},
                    files={"file": ("voice_note.ogg", audio_bytes, "audio/ogg")},
                    data={"model": "whisper-large-v3-turbo"},
                )
                if r.status_code < 300:
                    return (r.json().get("text") or "").strip()
        except Exception:
            pass

    from dictation.parser import transcribe_audio_bytes

    segs = transcribe_audio_bytes(audio_bytes, "audio/ogg", "auto")
    return " ".join(s.text for s in segs).strip()


def process_inbound_reply(
    from_phone: str,
    text: str,
    after_photo_url: str | None = None,
    lat: float | None = None,
    lng: float | None = None,
) -> dict:
    """Handle officer 'FIXED <CASE_ID>' or resident 'YES'/'NO' Resolution Truth poll."""
    ensure_whatsapp_table()
    clean = (text or "").strip()
    low = clean.lower()

    # 1. Officer reply command: FIXED <CASE_ID>
    fixed_cmd = re.match(r"^(?:fixed|solved|repaired)\s+(C-[A-F0-9]{6,10})", clean, re.IGNORECASE)
    if fixed_cmd:
        cid = fixed_cmd.group(1).upper()
        case = db.get_case(cid)
        if not case:
            return {"ok": False, "action": "not_found", "reply": f"Case {cid} not found."}
        if after_photo_url:
            d = dict(case["data"])
            d["after_photo_url"] = after_photo_url
            db.update_data(cid, d)
        db.set_cluster_status(
            cid,
            "fixed_claimed",
            f"Field officer replied FIXED via WhatsApp ({mask_phone(from_phone)}). Sending Resolution Truth poll to residents.",
        )
        poll = send_case_update(cid, "resolution_check", extra={"note": after_photo_url or ""})
        return {
            "ok": True,
            "action": "fixed_claimed",
            "case_id": cid,
            "interactive_buttons": ["✅ Yes, It's Fixed", "❌ Still Broken (Reopen)"],
            "poll_message": poll,
        }

    # 2. Resident Resolution Truth Poll reply (supports VERIFY_YES_<ID> / VERIFY_NO_<ID> button IDs)
    v_yes = re.match(r"^VERIFY_YES_(C-[A-F0-9]{6,10})$", clean, re.IGNORECASE)
    v_no = re.match(r"^VERIFY_NO_(C-[A-F0-9]{6,10})$", clean, re.IGNORECASE)
    is_yes = bool(v_yes) or any(w in low for w in ("yes", "it's fixed", "its fixed", "fixed", "resolved", "అవును", "हाँ", "हो गया"))
    is_no = bool(v_no) or any(w in low for w in ("no", "still broken", "not fixed", "still", "reopen", "లేదు", "नहीं"))
    if not (is_yes or is_no):
        # 3. Zero-friction inbound WhatsApp report (text/voice transcript + optional pin)
        if len(clean.split()) >= 3:
            from agents.intake import run_intake
            from agents.triage import run_triage
            from agents.cluster import assign
            from geo import boundaries

            intake = run_intake(clean)
            b = boundaries.lookup(lat, lng) if (lat is not None and lng is not None) else None
            triage = run_triage(intake)
            cid = db.create_case({
                "original_text": clean,
                "language": intake.get("language", "en"),
                "issue_type": intake.get("issue_type") or "other",
                "location_text": intake.get("location_text") or "WhatsApp Pin",
                "severity": triage["severity"],
                "department_en": triage["department"]["en"],
                "department": triage["department"],
                "escalation_path": triage["escalation_path"],
                "lat": lat,
                "lng": lng,
                "ward_id": b.ward_id if b else None,
                "ward_name": b.ward_name if b else None,
                "circle": b.circle if b else None,
                "zone": b.zone if b else None,
                "authority_id": (b.authority_id if b and b.authority_id != "unknown" else "ghmc"),
                "source": "whatsapp",
                "resident_phone": from_phone,
            })
            assign(cid)
            send_case_update(cid, "issue_taken", to_phone=from_phone)
            return {"ok": True, "action": "case_created", "case_id": cid}
        return {"ok": False, "action": "ignored", "reply": "Reply YES <CASE_ID>, NO <CASE_ID>, or FIXED <CASE_ID>."}

    case_match = re.search(r"(C-[A-F0-9]{6,10})", clean, re.IGNORECASE)
    case_id = case_match.group(1).upper() if case_match else None

    if not case_id:
        with db.db() as c:
            row = c.execute(
                "SELECT id FROM cases WHERE status = 'fixed_claimed' ORDER BY updated_at DESC LIMIT 1"
            ).fetchone()
            case_id = row["id"] if row else None

    if not case_id:
        return {"ok": False, "action": "not_found", "reply": "No pending fixed_claimed case found to verify."}

    case = db.get_case(case_id)
    if not case or case["status"] != "fixed_claimed":
        return {"ok": False, "action": "invalid_state", "case_id": case_id, "reply": f"Case {case_id} is not awaiting verification."}

    fixed = is_yes and not is_no
    if fixed:
        db.set_cluster_status(case_id, "verified", "Resident confirmed via WhatsApp poll. Case closed.", resolved=True)
        send_case_update(case_id, "resolution_confirmed", to_phone=from_phone)
        return {"ok": True, "action": "verified", "case_id": case_id}
    else:
        from agents.complaint import compose_lifecycle_email
        from dispatch import outbox
        from dispatch.recipients import resolve_recipients

        db.set_cluster_status(case_id, "reopened", "Resident clicked 'Still Broken' on WhatsApp poll. Reopened & Escalated L1.", reopen=True)
        d = dict(case["data"])
        d["escalation_level"] = max(int(d.get("escalation_level") or 0), 1)
        db.apply_escalation(case_id, d, "reopened", "Auto-escalated to Level 1 after resident rejected fix claim.")
        ver_mail = compose_lifecycle_email(
            "verification_result",
            case,
            extra={"note": f"Resident rejected false closure via WhatsApp at {db.sim_now().isoformat(timespec='seconds')}."},
        )
        plan = resolve_recipients({**d, "issue_type": case["issue_type"], "severity": case["severity"]})
        outbox.queue_email(
            case_id=case_id,
            kind="escalation",
            recipients=[r.model_dump() for r in (plan.escalation_chain or plan.primary)],
            cc=[],
            subject=ver_mail["subject"],
            body_text=ver_mail["body"],
            escalation_level=d["escalation_level"] + 50,
        )
        send_case_update(case_id, "reopened", to_phone=from_phone)
        return {"ok": True, "action": "reopened", "case_id": case_id, "escalated_level": d["escalation_level"]}
