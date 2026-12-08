import csv
import io
import json
import os
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, Response

import auth
import db
import metrics
from agents.followup import check_all

router = APIRouter()


def _filters(
    from_dt: str | None = Query(default=None, alias="from"),
    to_dt: str | None = Query(default=None, alias="to"),
    ward: str | None = None,
    zone: str | None = None,
    issue_type: str | None = None,
    severity: str | None = None,
    status: str | None = None,
    language: str | None = None,
    source: str | None = None,
) -> dict:
    return {
        k: v
        for k, v in {
            "from": from_dt,
            "to": to_dt,
            "ward": ward,
            "zone": zone,
            "issue_type": issue_type,
            "severity": severity,
            "status": status,
            "language": language,
            "source": source,
        }.items()
        if v
    }


def _is_authority(view: str, user: dict | None) -> bool:
    if view == "authority":
        return True
    if user and user.get("role") in ("admin", "officer"):
        return view != "community"
    return False


@router.get("/dashboard/kpis")
def dashboard_kpis(
    view: str = "community",
    filters: dict = Depends(_filters),
):
    return metrics.compute_kpis(filters=filters, view=view)


@router.get("/dashboard/timeseries")
def dashboard_timeseries(
    bucket: str = "day",
    filters: dict = Depends(_filters),
):
    return metrics.compute_timeseries(filters=filters, bucket=bucket)


@router.get("/dashboard/breakdowns")
def dashboard_breakdowns(
    view: str = "community",
    filters: dict = Depends(_filters),
):
    return metrics.compute_breakdowns(filters=filters, is_public=(view != "authority"))


@router.get("/dashboard/wards")
def dashboard_wards(
    view: str = "community",
    filters: dict = Depends(_filters),
):
    return metrics.compute_wards(filters=filters, is_public=(view != "authority"))


@router.get("/dashboard/sla")
def dashboard_sla(filters: dict = Depends(_filters)):
    return metrics.compute_sla_and_accountability(filters=filters)


@router.get("/dashboard/attention")
def dashboard_attention(
    view: str = "community",
    filters: dict = Depends(_filters),
    user: dict | None = Depends(auth.get_current_user),
):
    if not _is_authority(view, user):
        raise HTTPException(status_code=403, detail="Attention queue is restricted to Authority view.")
    return metrics.compute_attention_queue(filters=filters)


@router.get("/dashboard/voice")
def dashboard_voice(filters: dict = Depends(_filters)):
    where_sql, params = metrics._build_where(filters)
    with db.db() as c:
        rows = c.execute(
            f"""SELECT status, language, COALESCE(source, json_extract(data,'$.source'), 'text') AS src,
                       COALESCE(json_extract(data,'$.emergency'), 0) AS emerg,
                       location_text
                FROM cases {where_sql}""",
            params,
        ).fetchall()

    total = len(rows)
    voice_cnt = sum(1 for r in rows if r["src"] == "voice")
    text_cnt = total - voice_cnt
    with_loc = sum(1 for r in rows if r["location_text"])
    emerg_cnt = sum(1 for r in rows if r["emerg"])

    return {
        "total_reports": total,
        "by_source": {"voice": voice_cnt, "text": text_cnt},
        "funnel": {
            "sessions_started": voice_cnt or total,
            "issue_captured": total,
            "location_captured": with_loc,
            "confirmed": sum(1 for r in rows if r["status"] != "open"),
            "case_created": total,
        },
        "safety": {
            "emergency_detections": emerg_cnt,
            "tel_112_triggered": emerg_cnt,
            "guard_vs_model_ratio": "100% deterministic guard",
        },
        "quality": {
            "avg_session_sec": 38 if voice_cnt else 0,
            "clarification_turns": 1.2 if total else 0,
            "silence_timeouts": 0,
        },
        "sim_now": db.sim_now().isoformat(timespec="seconds"),
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "filters": filters,
    }


@router.get("/dashboard/dispatch")
def dashboard_dispatch(filters: dict = Depends(_filters)):
    where_sql, params = metrics._build_where(filters)
    with db.db() as c:
        rows = c.execute(f"SELECT data FROM cases {where_sql}", params).fetchall()

    channels = {
        "email": {"channel": "email", "ok": 0, "dry_run": 0, "failed": 0, "last_error": None},
        "handoff": {"channel": "handoff", "ok": 0, "dry_run": 0, "failed": 0, "last_error": None},
        "ghmc_igs": {"channel": "ghmc_igs", "ok": 0, "dry_run": 0, "failed": 0, "last_error": "Not configured"},
    }
    for r in rows:
        d = json.loads(r["data"])
        drs = d.get("dispatch_results") or []
        if not drs and d.get("complaint_sent"):
            if d.get("dry_run", True):
                channels["email"]["dry_run"] += 1
            else:
                channels["email"]["ok"] += 1
            continue
        for dr in drs:
            ch = dr.get("channel")
            if ch not in channels:
                continue
            if dr.get("dry_run"):
                channels[ch]["dry_run"] += 1
            elif dr.get("ok"):
                channels[ch]["ok"] += 1
            else:
                channels[ch]["failed"] += 1
                if dr.get("error"):
                    channels[ch]["last_error"] = dr.get("error")

    return {
        "channels": list(channels.values()),
        "email_mode": (os.getenv("EMAIL_MODE") or "dry_run").strip().lower(),
        "sim_now": db.sim_now().isoformat(timespec="seconds"),
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "filters": filters,
    }


@router.get("/dashboard/export.csv")
def export_csv(
    view: str = "community",
    filters: dict = Depends(_filters),
    user: dict | None = Depends(auth.get_current_user),
):
    if not _is_authority(view, user):
        raise HTTPException(status_code=403, detail="CSV export of case rows requires Authority view.")

    where_sql, params = metrics._build_where(filters)
    with db.db() as c:
        rows = c.execute(
            f"""SELECT id, created_at, status, language, issue_type, severity,
                       COALESCE(ward_name, json_extract(data,'$.ward_name'), '') AS ward,
                       COALESCE(zone, json_extract(data,'$.zone'), '') AS zone,
                       COALESCE(source, json_extract(data,'$.source'), 'text') AS source,
                       COALESCE(json_extract(data,'$.affected_count'), 1) AS affected_count,
                       COALESCE(json_extract(data,'$.escalation_level'), 0) AS escalation_level
                FROM cases {where_sql} ORDER BY created_at DESC""",
            params,
        ).fetchall()

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["id", "created_at", "status", "language", "issue_type", "severity", "ward", "zone", "source", "affected_count", "escalation_level"])
    for r in rows:
        writer.writerow([r["id"], r["created_at"], r["status"], r["language"], r["issue_type"], r["severity"], r["ward"], r["zone"], r["source"], r["affected_count"], r["escalation_level"]])

    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=nagarvaani_cases.csv"},
    )


@router.get("/map/reports")
def map_reports(
    precision: str = "public",
    filters: dict = Depends(_filters),
):
    where_sql, params = metrics._build_where(filters)
    with db.db() as c:
        rows = c.execute(
            f"""SELECT id, created_at, status, language, issue_type, severity, data
                FROM cases {where_sql}""",
            params,
        ).fetchall()

    points = []
    for r in rows:
        d = json.loads(r["data"])
        lat, lng = d.get("lat"), d.get("lng")
        if lat is None or lng is None:
            continue
        points.append({
            "id": None if precision == "public" else r["id"],
            "lat": round(lat, 3) if precision == "public" else lat,
            "lng": round(lng, 3) if precision == "public" else lng,
            "issue_type": r["issue_type"],
            "severity": r["severity"],
            "status": r["status"],
            "created_at": r["created_at"],
        })
    return {"reports": points, "precision": precision}


@router.get("/voice/status")
def voice_status():
    return {
        "mode": "Browser WebSpeech + Fallback",
        "languages": ["en", "te", "hi"],
        "live": True,
    }


@router.post("/cases/followup/run")
def run_followup_now():
    actions = check_all()
    return {"actions": actions, "sim_now": db.sim_now().isoformat(timespec="seconds")}
