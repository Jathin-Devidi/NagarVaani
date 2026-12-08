"""Outbox pattern, mode guards, retries, bounce fallback, and inbound reply handling."""
from __future__ import annotations

import html
import json
import os
import re
import smtplib
import uuid
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from pathlib import Path

import db
from dictation.guard import redact_pii as _redact_pii
from dispatch.recipients import resolve_recipients

_INVALID_RECIPIENTS: set[str] = set()
MAX_ATTEMPTS = 5


def ensure_outbox_table() -> None:
    with db.db() as c:
        c.execute(
            """CREATE TABLE IF NOT EXISTS email_outbox (
                id TEXT PRIMARY KEY,
                case_id TEXT NOT NULL,
                cluster_id TEXT,
                kind TEXT NOT NULL,
                idempotency_key TEXT UNIQUE NOT NULL,
                recipients TEXT NOT NULL,
                cc TEXT NOT NULL,
                subject TEXT NOT NULL,
                body_text TEXT NOT NULL,
                body_html TEXT NOT NULL,
                attachments TEXT DEFAULT '[]',
                mode TEXT NOT NULL,
                status TEXT NOT NULL,
                attempts INTEGER DEFAULT 0,
                last_error TEXT DEFAULT '',
                message_id TEXT DEFAULT '',
                created_at TEXT NOT NULL,
                sent_at TEXT DEFAULT '',
                next_retry_at TEXT DEFAULT ''
            )"""
        )
        c.execute("CREATE INDEX IF NOT EXISTS idx_outbox_case_id ON email_outbox(case_id)")
        c.execute("CREATE INDEX IF NOT EXISTS idx_outbox_status ON email_outbox(status)")


def get_email_mode() -> str:
    mode = (os.getenv("EMAIL_MODE") or "dry_run").strip().lower()
    return mode if mode in ("dry_run", "sandbox", "live") else "dry_run"


def check_send_guard(mode: str, primary_recipients: list[dict]) -> tuple[bool, str | None]:
    if (os.getenv("EMAIL_DISABLED") or "false").strip().lower() == "true":
        return False, "Email sending is globally disabled (EMAIL_DISABLED=true)."

    if mode == "sandbox":
        override = (os.getenv("DEPT_EMAIL_OVERRIDE") or "").strip()
        if not override:
            return False, "Sandbox mode requires DEPT_EMAIL_OVERRIDE."
        return True, None

    if mode == "live":
        if (os.getenv("LIVE_SEND_CONFIRM") or "").strip() != "I_UNDERSTAND":
            return False, "Live mode requires LIVE_SEND_CONFIRM=I_UNDERSTAND."
        allow_sim = (os.getenv("LIVE_SEND_ALLOWS_SIMULATED_CLOCK") or "false").strip().lower() == "true"
        if not allow_sim and db.get_offset_days() != 0:
            return False, "Live emails cannot be released by simulated clock fast-forward."
        verified_targets = [r for r in primary_recipients if r.get("verified") and r.get("email") not in _INVALID_RECIPIENTS]
        if not verified_targets:
            return False, "No verified recipient available for live sending."
        return True, None

    return True, None


def _check_rate_limits(recipients: list[str]) -> tuple[bool, str | None]:
    ensure_outbox_table()
    max_hr = int(os.getenv("EMAIL_MAX_PER_HOUR") or 100)
    max_rec_day = int(os.getenv("EMAIL_MAX_PER_RECIPIENT_PER_DAY") or 20)
    now_utc = datetime.now(timezone.utc)
    hr_cutoff = (now_utc - timedelta(hours=1)).isoformat(timespec="seconds")
    day_cutoff = (now_utc - timedelta(days=1)).isoformat(timespec="seconds")

    with db.db() as c:
        hr_cnt = c.execute(
            "SELECT COUNT(*) AS n FROM email_outbox WHERE status IN ('sent','delivered') AND sent_at >= ?",
            (hr_cutoff,),
        ).fetchone()["n"]
        if hr_cnt >= max_hr:
            return False, f"Global hourly email cap ({max_hr}) reached."
        for rec in recipients:
            rows = c.execute(
                "SELECT COUNT(*) AS n FROM email_outbox WHERE status IN ('sent','delivered') AND sent_at >= ? AND recipients LIKE ?",
                (day_cutoff, f"%{rec}%"),
            ).fetchone()["n"]
            if rows >= max_rec_day:
                return False, f"Daily per-recipient cap ({max_rec_day}) reached for {rec}."
    return True, None


def _plain_to_html(body_text: str) -> str:
    escaped = html.escape(body_text).replace("\n", "<br>\n")
    return f"<html><body style='font-family:sans-serif;line-height:1.5;color:#1c1917'>{escaped}</body></html>"


def queue_email(
    case_id: str,
    kind: str,
    recipients: list[dict],
    cc: list[dict],
    subject: str,
    body_text: str,
    attachments: list[dict] | None = None,
    escalation_level: int = 0,
    cluster_id: str | None = None,
    mode_override: str | None = None,
) -> dict:
    """Enqueue an email idempotently into email_outbox."""
    ensure_outbox_table()
    mode = mode_override or get_email_mode()
    idem_key = f"{case_id}:{kind}:{escalation_level}"

    with db.db() as c:
        existing = c.execute(
            "SELECT * FROM email_outbox WHERE idempotency_key = ?", (idem_key,)
        ).fetchone()
        if existing:
            d = dict(existing)
            d["recipients"] = json.loads(d["recipients"])
            d["cc"] = json.loads(d["cc"])
            d["attachments"] = json.loads(d["attachments"])
            d["deduped"] = True
            return d

    # Cluster dedupe: at most one cluster_update per 24 simulated hours
    if kind == "cluster_update" and cluster_id:
        sim_cutoff = (db.sim_now() - timedelta(hours=24)).isoformat(timespec="seconds")
        with db.db() as c:
            recent = c.execute(
                "SELECT id FROM email_outbox WHERE cluster_id = ? AND kind = 'cluster_update' AND created_at >= ?",
                (cluster_id, sim_cutoff),
            ).fetchone()
            if recent:
                return {"id": recent["id"], "status": "deduped", "deduped": True, "mode": mode}

    rec_emails = [r.get("email") for r in recipients if r.get("email")]
    cc_emails = [r.get("email") for r in cc if r.get("email")]

    ok_guard, guard_err = check_send_guard(mode, recipients)
    ok_rate, rate_err = _check_rate_limits(rec_emails)

    if not ok_guard:
        status = "blocked"
        last_error = guard_err or "Blocked by mode guard."
    elif not ok_rate:
        status = "blocked"
        last_error = rate_err or "Rate limit exceeded."
    else:
        status = "queued"
        last_error = ""

    # In sandbox mode, prepend intended recipients to the body header
    final_body = body_text
    if mode == "sandbox":
        header = (
            f"[SANDBOX MODE] Intended To: {', '.join(rec_emails) or 'None'} | "
            f"Intended CC: {', '.join(cc_emails) or 'None'}\n\n"
        )
        final_body = header + body_text

    outbox_id = "EM-" + uuid.uuid4().hex[:8].upper()
    ts = db.sim_now().isoformat(timespec="seconds")

    with db.db() as c:
        c.execute(
            """INSERT INTO email_outbox
               (id, case_id, cluster_id, kind, idempotency_key, recipients, cc, subject,
                body_text, body_html, attachments, mode, status, attempts, last_error,
                message_id, created_at, sent_at, next_retry_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, '', ?, '', ?)""",
            (
                outbox_id,
                case_id,
                cluster_id or case_id,
                kind,
                idem_key,
                json.dumps(rec_emails),
                json.dumps(cc_emails),
                subject,
                final_body,
                _plain_to_html(final_body),
                json.dumps(attachments or []),
                mode,
                status,
                last_error,
                ts,
                ts,
            ),
        )
        evt_kind = "email_queued" if status == "queued" else "email_failed"
        db.add_event(c, case_id, evt_kind, f"Email ({kind}, {mode}) {status}: {last_error or subject}")

    return {
        "id": outbox_id,
        "case_id": case_id,
        "kind": kind,
        "recipients": rec_emails,
        "cc": cc_emails,
        "subject": subject,
        "mode": mode,
        "status": status,
        "last_error": last_error,
        "created_at": ts,
    }


def _send_via_smtp(row: dict, to_addrs: list[str], cc_addrs: list[str]) -> str:
    host = os.getenv("SMTP_HOST", "localhost")
    port = int(os.getenv("SMTP_PORT", "587"))
    user = os.getenv("SMTP_USER", "")
    password = os.getenv("SMTP_PASSWORD") or os.getenv("SMTP_APP_PASSWORD") or ""
    use_starttls = (os.getenv("SMTP_STARTTLS") or "true").strip().lower() == "true"
    sender = os.getenv("SENDER_ADDRESS") or user or "noreply@nagarvaani.local"
    reply_to = os.getenv("REPLY_TO_ADDRESS") or sender

    msg = EmailMessage()
    msg["From"] = sender
    msg["To"] = ", ".join(to_addrs)
    if cc_addrs:
        msg["Cc"] = ", ".join(cc_addrs)
    msg["Reply-To"] = reply_to
    msg["Subject"] = row["subject"]
    msg_id = f"<{row['id'].lower()}@nagarvaani.local>"
    msg["Message-ID"] = msg_id
    msg["X-NagarVaani-Ref"] = row["case_id"]
    msg["List-ID"] = "<nagarvaani-civic.local>"

    msg.set_content(row["body_text"])
    msg.add_alternative(row["body_html"], subtype="html")

    for att in json.loads(row.get("attachments") or "[]"):
        p = Path(att.get("path", ""))
        if p.exists():
            data = p.read_bytes()
            msg.add_attachment(data, maintype="image", subtype="jpeg", filename=att.get("filename", p.name))

    with smtplib.SMTP(host, port, timeout=10) as server:
        if use_starttls:
            server.starttls()
        if user and password:
            server.login(user, password)
        server.send_message(msg)
    return msg_id


def flush_outbox(case_id: str | None = None) -> list[dict]:
    """Background worker step: process queued emails with exponential backoff."""
    ensure_outbox_table()
    now_utc = datetime.now(timezone.utc)
    processed = []

    with db.db() as c:
        if case_id:
            rows = c.execute(
                "SELECT * FROM email_outbox WHERE status = 'queued' AND case_id = ?", (case_id,)
            ).fetchall()
        else:
            rows = c.execute("SELECT * FROM email_outbox WHERE status = 'queued'").fetchall()

    for r in rows:
        row = dict(r)
        mode = row["mode"]
        rec_emails = json.loads(row["recipients"])
        cc_emails = json.loads(row["cc"])
        attempts = int(row["attempts"]) + 1

        if mode == "dry_run":
            msg_id = f"<dryrun-{row['id'].lower()}@nagarvaani.local>"
            sent_ts = now_utc.isoformat(timespec="seconds")
            with db.db() as c:
                c.execute(
                    "UPDATE email_outbox SET status='sent', attempts=?, sent_at=?, message_id=? WHERE id=?",
                    (attempts, sent_ts, msg_id, row["id"]),
                )
                db.add_event(c, row["case_id"], "email_sent", f"Email stored in dry-run outbox ({row['id']}).")
            processed.append({"id": row["id"], "status": "sent", "mode": mode, "message_id": msg_id})
            continue

        target_to = [os.getenv("DEPT_EMAIL_OVERRIDE", "").strip()] if mode == "sandbox" else rec_emails
        target_cc = [] if mode == "sandbox" else cc_emails
        target_to = [t for t in target_to if t]

        if not target_to:
            with db.db() as c:
                c.execute(
                    "UPDATE email_outbox SET status='failed', attempts=?, last_error='No target recipient' WHERE id=?",
                    (attempts, row["id"]),
                )
                db.add_event(c, row["case_id"], "email_failed", "Email failed: no target recipient.")
            processed.append({"id": row["id"], "status": "failed", "error": "No target recipient"})
            continue

        try:
            msg_id = _send_via_smtp(row, target_to, target_cc)
            sent_ts = now_utc.isoformat(timespec="seconds")
            with db.db() as c:
                c.execute(
                    "UPDATE email_outbox SET status='sent', attempts=?, sent_at=?, message_id=?, last_error='' WHERE id=?",
                    (attempts, sent_ts, msg_id, row["id"]),
                )
                db.add_event(c, row["case_id"], "email_sent", f"Email accepted by transport ({msg_id}) to {', '.join(target_to)}.")
            processed.append({"id": row["id"], "status": "sent", "mode": mode, "message_id": msg_id})
        except Exception as exc:
            err_msg = str(exc)
            if attempts >= MAX_ATTEMPTS:
                with db.db() as c:
                    c.execute(
                        "UPDATE email_outbox SET status='failed', attempts=?, last_error=? WHERE id=?",
                        (attempts, err_msg, row["id"]),
                    )
                    db.add_event(
                        c,
                        row["case_id"],
                        "email_failed",
                        f"Email failed after {attempts} attempts ({err_msg}). Switched to official hand-off package.",
                    )
                processed.append({"id": row["id"], "status": "failed", "error": err_msg})
            else:
                backoff_s = (2 ** attempts) * 60
                next_try = (now_utc + timedelta(seconds=backoff_s)).isoformat(timespec="seconds")
                with db.db() as c:
                    c.execute(
                        "UPDATE email_outbox SET attempts=?, last_error=?, next_retry_at=? WHERE id=?",
                        (attempts, err_msg, next_try, row["id"]),
                    )
                processed.append({"id": row["id"], "status": "queued", "attempts": attempts, "error": err_msg})

    return processed


def list_case_emails(case_id: str) -> list[dict]:
    ensure_outbox_table()
    with db.db() as c:
        rows = c.execute(
            "SELECT * FROM email_outbox WHERE case_id = ? ORDER BY created_at DESC", (case_id,)
        ).fetchall()
    out = []
    for r in rows:
        d = dict(r)
        d["recipients"] = json.loads(d["recipients"])
        d["cc"] = json.loads(d["cc"])
        d["attachments"] = json.loads(d["attachments"])
        out.append(d)
    return out


def handle_email_webhook(payload: dict) -> dict:
    """Process delivered, bounced, or inbound authority reply events."""
    ensure_outbox_table()
    event = (payload.get("event") or "").strip().lower()
    message_id = (payload.get("message_id") or "").strip()
    outbox_id = (payload.get("outbox_id") or "").strip()
    case_id = (payload.get("case_id") or "").strip()

    with db.db() as c:
        row = None
        if outbox_id:
            row = c.execute("SELECT * FROM email_outbox WHERE id = ?", (outbox_id,)).fetchone()
        elif message_id:
            row = c.execute("SELECT * FROM email_outbox WHERE message_id = ?", (message_id,)).fetchone()
        elif case_id:
            row = c.execute("SELECT * FROM email_outbox WHERE case_id = ? ORDER BY created_at DESC LIMIT 1", (case_id,)).fetchone()

    if not row and not case_id:
        return {"ok": False, "error": "Matching email or case not found."}

    target_case = row["case_id"] if row else case_id

    if event == "delivered" and row:
        with db.db() as c:
            c.execute("UPDATE email_outbox SET status='delivered' WHERE id=?", (row["id"],))
            db.add_event(c, target_case, "email_delivered", f"Delivery confirmed for {row['id']}.")
        return {"ok": True, "status": "delivered", "case_id": target_case}

    if event == "bounced" and row:
        bounced_addr = (payload.get("recipient") or "").strip()
        if bounced_addr:
            _INVALID_RECIPIENTS.add(bounced_addr)
        with db.db() as c:
            c.execute(
                "UPDATE email_outbox SET status='bounced', last_error=? WHERE id=?",
                (f"Bounced: {bounced_addr or 'recipient rejected'}", row["id"]),
            )
            db.add_event(c, target_case, "email_bounced", f"Email bounced for {bounced_addr or 'recipient'}.")

        # Try next verified/eligible recipient in plan
        case_obj = db.get_case(target_case)
        if case_obj:
            plan = resolve_recipients(case_obj["data"], mode=row["mode"])
            next_rec = next(
                (r for r in plan.escalation_chain if r.email != bounced_addr and r.email not in _INVALID_RECIPIENTS),
                None,
            )
            if next_rec:
                queue_email(
                    target_case,
                    "escalation",
                    [next_rec.model_dump()],
                    [],
                    f"[Fallback] {row['subject']}",
                    row["body_text"],
                    escalation_level=int(row["attempts"]) + 10,
                    mode_override=row["mode"],
                )
        return {"ok": True, "status": "bounced", "case_id": target_case}

    if event == "reply":
        from agents import whatsapp

        reply_text = _redact_pii(payload.get("text") or "")
        sender = _redact_pii(payload.get("from") or "Municipal Officer")
        with db.db() as c:
            db.add_event(c, target_case, "authority_reply", f"Reply from {sender}: {reply_text[:300]}")
        if any(w in reply_text.lower() for w in ("fixed", "resolved", "completed", "cleared")):
            db.set_cluster_status(
                target_case,
                "fixed_claimed",
                "Authority replied that issue is fixed. Asking residents to verify.",
            )
            whatsapp.send_case_update(target_case, "resolution_check")
        else:
            whatsapp.send_case_update(target_case, "in_progress", extra={"note": reply_text[:120]})
        return {"ok": True, "status": "reply_recorded", "case_id": target_case}

    return {"ok": False, "error": f"Unsupported webhook event '{event}'."}


def compute_email_kpis() -> dict:
    ensure_outbox_table()
    with db.db() as c:
        rows = c.execute("SELECT status, recipients FROM email_outbox").fetchall()
        replies = c.execute("SELECT COUNT(DISTINCT case_id) AS n FROM events WHERE kind = 'authority_reply'").fetchone()["n"]

    total = len(rows)
    sent_or_deliv = sum(1 for r in rows if r["status"] in ("sent", "delivered"))
    delivered = sum(1 for r in rows if r["status"] == "delivered")
    bounced = sum(1 for r in rows if r["status"] == "bounced")
    queued = sum(1 for r in rows if r["status"] == "queued")

    return {
        "total_emails": total,
        "sent_count": sent_or_deliv,
        "delivered_count": delivered,
        "bounced_count": bounced,
        "queue_depth": queued,
        "delivered_rate": round((delivered / sent_or_deliv) * 100, 1) if sent_or_deliv else None,
        "bounce_rate": round((bounced / total) * 100, 1) if total else None,
        "reply_rate": round((replies / sent_or_deliv) * 100, 1) if sent_or_deliv else None,
        "replies_count": replies,
    }


def reset_invalid_recipients() -> None:
    _INVALID_RECIPIENTS.clear()
