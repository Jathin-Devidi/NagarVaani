"""Seed the 15-case Hyderabad dataset (seed_hyderabad_issues.json) into SQLite."""
from __future__ import annotations

import json
from pathlib import Path

import db
from agents import whatsapp
from dispatch import outbox
from geo import boundaries

SEED_JSON_PATH = Path(__file__).resolve().parent / "data" / "seed_hyderabad_issues.json"

_CAT_TO_TYPE = {
    "Drain overflow": "drain_overflow",
    "Water logging": "water_logging",
    "Streetlight": "streetlight",
    "Garbage": "garbage",
    "Road damage": "road_damage",
    "Other": "other",
}


def run_seed():
    db.wipe()
    db.reset_offset()
    boundaries.reload_boundaries()
    outbox.ensure_outbox_table()
    whatsapp.ensure_whatsapp_table()
    with db.db() as c:
        c.execute("DELETE FROM email_outbox")
        c.execute("DELETE FROM whatsapp_messages")

    payload = json.loads(SEED_JSON_PATH.read_text(encoding="utf-8"))
    cluster_map = {c["cluster_id"]: c for c in payload.get("clusters", [])}
    issues = payload.get("issues", [])
    b_ver = boundaries.get_boundary_status().get("boundary_version", "ghmc-hyderabad-2026.1")

    for iss in issues:
        cid = iss["case_id"]
        clu_id = iss.get("cluster_id")
        clu = cluster_map.get(clu_id) if clu_id else None
        issue_type = _CAT_TO_TYPE.get(iss.get("category"), "other")
        sev = (iss.get("severity") or "medium").lower()
        rt = iss.get("resolution_truth") or {}
        res_stat = rt.get("resident_verification_status", "Pending")
        sla_stat = iss.get("sla_status", "")

        if res_stat == "Verified Fixed":
            status = "verified"
        elif "Rejected" in res_stat:
            status = "reopened"
        elif rt.get("department_claimed_fixed"):
            status = "fixed_claimed"
        elif "Escalated" in sla_stat:
            status = "escalated"
        else:
            status = "sent"

        esc_level = 2 if "L2" in sla_stat else (1 if "L1" in sla_stat else 0)
        affected = clu["families_affected"] if clu else 1
        src = "voice_dictation" if "voice" in (iss.get("input_channel") or "") else "text"

        data = {
            "original_text": iss.get("raw_transcript", ""),
            "summary_en": iss.get("summary_en", ""),
            "language": iss.get("language", "en"),
            "issue_type": issue_type,
            "location_text": iss.get("summary_en", "")[:65],
            "severity": sev,
            "department_en": iss.get("department_name", "GHMC"),
            "department": {"en": iss.get("department_name", "GHMC")},
            "reference": f"NV-{cid}",
            "complaint_sent": True,
            "dry_run": True,
            "lat": iss.get("lat_rounded"),
            "lng": iss.get("lon_rounded"),
            "ward_id": str(iss.get("ward_number") or ""),
            "ward_name": iss.get("ward_name"),
            "circle": iss.get("zone"),
            "zone": iss.get("zone"),
            "authority_id": "hmwssb" if iss.get("department_code") == "HMWSSB" else "ghmc",
            "boundary_version": b_ver,
            "cluster_id": clu_id or cid,
            "affected_count": affected,
            "escalation_level": esc_level,
            "reopen_count": rt.get("reopen_count", 0),
            "fixed_claimed": bool(rt.get("department_claimed_fixed")),
            "weather_escalated": bool(iss.get("weather_escalated")),
            "weather_note": iss.get("weather_note"),
            "resolved_at": (rt.get("claimed_fixed_at") or iss.get("created_at")) if status == "verified" else None,
            "source": src,
            "last_action_at": iss.get("created_at"),
            "first_action_at": iss.get("created_at"),
        }

        with db.db() as c:
            c.execute(
                """INSERT INTO cases
                   (id, created_at, updated_at, status, language, issue_type,
                    location_text, severity, reference, data, user_id, source,
                    ward_name, zone, first_action_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?)""",
                (
                    cid,
                    iss.get("created_at"),
                    iss.get("created_at"),
                    status,
                    data["language"],
                    issue_type,
                    data["location_text"],
                    sev,
                    data["reference"],
                    json.dumps(data, ensure_ascii=False),
                    src,
                    data["ward_name"],
                    data["zone"],
                    iss.get("created_at"),
                ),
            )
            db.add_event(c, cid, "complaint_sent", f"Dispatched to {data['department_en']} ({data['reference']}).")
            if esc_level >= 1:
                db.add_event(c, cid, "escalated", f"SLA {sla_stat} — Escalated Level {esc_level}.")
            if rt.get("department_claimed_fixed"):
                db.add_event(c, cid, "fixed_claimed", "Department marked issue as fixed.")
            if res_stat == "Verified Fixed":
                db.add_event(c, cid, "verified", rt.get("resident_feedback_note") or "Resident verified fix.")
            elif "Rejected" in res_stat:
                db.add_event(c, cid, "reopened", rt.get("resident_feedback_note") or "Resident rejected fix claim.")

        q = outbox.queue_email(
            case_id=cid,
            kind="initial",
            recipients=[{"email": "zckz.ghmc@gmail.com", "verified": True}],
            cc=[],
            subject=f"[NagarVaani Ref {data['reference']}] {iss.get('category')} at {iss.get('ward_name')} - {sev}",
            body_text=iss.get("summary_en", ""),
            cluster_id=clu_id or cid,
            mode_override="dry_run",
        )
        outbox.flush_outbox(cid)
        if q.get("id"):
            outbox.handle_email_webhook({"event": "delivered", "outbox_id": q["id"]})

    outbox.handle_email_webhook({"event": "reply", "case_id": "C-104A01", "from": "hmwssb@hyderabadwater.gov.in", "text": "Jetting team assigned."})
    whatsapp.send_case_update("C-105D01", "resolution_check")
    return {"cases": len(issues), "clusters": len(cluster_map), "boundary_version": b_ver}
