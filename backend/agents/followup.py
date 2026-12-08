from datetime import datetime, timezone

import db
from agents.triage import ROUTING
from agents.complaint import compose_lifecycle_email, send_email
from agents import whatsapp
from dispatch import outbox
from dispatch.recipients import resolve_recipients

# Days to wait for a reply before escalating, by urgency
SLA_DAYS = {"urgent": 1, "high": 2, "medium": 3, "low": 5}


def check_all() -> list[dict]:
    now = db.sim_now()
    actions = []

    for case in db.active_cases():
        data = case["data"]
        last = datetime.fromisoformat(data.get("last_action_at") or case["created_at"])
        if last.tzinfo is None:
            last = last.replace(tzinfo=timezone.utc)
        waited = (now - last).total_seconds() / 86400
        sla = SLA_DAYS.get(case["severity"], 3)
        if waited < sla:
            continue

        days = int(waited)
        route = ROUTING.get(case["issue_type"], ROUTING["other"])
        path = data.get("escalation_path") or route["escalation"]
        level = data.get("escalation_level", 0)
        ref = case["reference"]
        affected = data.get("affected_count", 1)

        # Every level already tried: say so once, then stop
        if level >= len(path):
            if not data.get("exhausted"):
                data["exhausted"] = True
                data["last_action_at"] = now.isoformat(timespec="seconds")
                msg = (
                    f"No reply after {days} days and every escalation level has been tried. "
                    f"Families affected: {affected}. Suggest contacting the local ward representative, quoting {ref}."
                )
                db.apply_escalation(case["id"], data, "escalated", msg)
                actions.append({
                    "case_id": case["id"],
                    "reference": ref,
                    "waited_days": days,
                    "escalated_to": None,
                    "note": "All levels exhausted",
                })
            continue

        target = path[level]
        esc_mail = compose_lifecycle_email(
            "escalation_to_next_level",
            case,
            extra={"target": target, "days": days, "prior_refs": [ref], "prior_date": case.get("created_at")},
        )
        plan = resolve_recipients({**data, "issue_type": case["issue_type"], "severity": case["severity"]})
        esc_recipient = (
            plan.escalation_chain[level]
            if level < len(plan.escalation_chain)
            else (plan.escalation_chain[-1] if plan.escalation_chain else None)
        )
        sent, dry_run, to, error = send_email(esc_mail["subject"], esc_mail["body"], dept_email=route.get("email"))
        if esc_recipient:
            outbox.queue_email(
                case_id=case["id"],
                kind="escalation",
                recipients=[esc_recipient.model_dump()],
                cc=[],
                subject=esc_mail["subject"],
                body_text=esc_mail["body"],
                escalation_level=level + 1,
                cluster_id=data.get("cluster_id") or case["id"],
            )
            if outbox.get_email_mode() == "dry_run":
                outbox.flush_outbox(case_id=case["id"])

        data["escalation_level"] = level + 1
        data["last_action_at"] = now.isoformat(timespec="seconds")
        msg = f"No reply in {days} days. Escalated to: {target} (Families affected: {affected})."
        if sent and dry_run:
            msg += " Reminder logged (dry run)."
        elif sent:
            msg += " Reminder email sent."
        else:
            msg += " (Email not sent.)"
        db.apply_escalation(case["id"], data, "escalated", msg)
        with db.db() as c:
            db.add_event(c, case["id"], "escalation_email_sent", f"Escalation email queued/sent to {target} (ref {ref}).")
        whatsapp.send_case_update(
            case["id"],
            "escalation_reminder",
            extra={"days": days, "target": target},
        )

        actions.append({
            "case_id": case["id"],
            "reference": ref,
            "waited_days": days,
            "escalated_to": target,
            "affected_count": affected,
            "email_sent": sent,
            "dry_run": dry_run,
            "error": error,
        })
    return actions


# Backward-compatible alias
run_followup = check_all
