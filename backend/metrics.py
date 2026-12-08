from datetime import datetime, timezone
from statistics import mean, median
import db
from agents.followup import SLA_DAYS

RANK = {"low": 0, "medium": 1, "high": 2, "urgent": 3}
SEVERITY_WEIGHT = {"urgent": 40, "high": 25, "medium": 12, "low": 5}
ACTIVE_STATUSES = ("open", "sent", "escalated", "reopened")


def _build_where(filters: dict | None = None) -> tuple[str, list]:
    filters = filters or {}
    clauses = []
    params = []

    if filters.get("from"):
        clauses.append("created_at >= ?")
        params.append(filters["from"])
    if filters.get("to"):
        clauses.append("created_at <= ?")
        params.append(filters["to"] + "T23:59:59" if len(filters["to"]) == 10 else filters["to"])
    if filters.get("ward"):
        clauses.append("COALESCE(ward_name, json_extract(data, '$.ward_name'), '') = ?")
        params.append(filters["ward"])
    if filters.get("zone"):
        clauses.append("COALESCE(zone, json_extract(data, '$.zone'), '') = ?")
        params.append(filters["zone"])
    if filters.get("issue_type"):
        clauses.append("issue_type = ?")
        params.append(filters["issue_type"])
    if filters.get("severity"):
        clauses.append("severity = ?")
        params.append(filters["severity"])
    if filters.get("status"):
        clauses.append("status = ?")
        params.append(filters["status"])
    if filters.get("language"):
        clauses.append("language = ?")
        params.append(filters["language"])
    if filters.get("source"):
        clauses.append("COALESCE(source, json_extract(data, '$.source'), 'text') = ?")
        params.append(filters["source"])

    sql_where = ("WHERE " + " AND ".join(clauses)) if clauses else ""
    return sql_where, params


def suppress_small_cell(count: int, is_public: bool) -> int | str:
    if is_public and 0 < count < 3:
        return "<3"
    return count


def map_clusters(precision: str = "full", filters: dict | None = None):
    where_sql, params = _build_where(filters)
    with db.db() as c:
        rows = c.execute(
            f"""SELECT id, created_at, status, issue_type, location_text, severity, reference, data
                FROM cases {where_sql}""",
            params,
        ).fetchall()

    import json
    groups = {}
    for r in rows:
        d = dict(r)
        d["data"] = json.loads(d["data"])
        cid = d["data"].get("cluster_id") or d["id"]
        groups.setdefault(cid, []).append(d)

    out = []
    for cid, members in groups.items():
        members.sort(key=lambda m: m["created_at"])
        root = members[0]
        point = next(
            ((m["data"]["lat"], m["data"]["lng"]) for m in members
             if m["data"].get("lat") is not None and m["data"].get("lng") is not None),
            None,
        )
        lat = round(point[0], 3) if (point and precision == "public") else (point[0] if point else None)
        lng = round(point[1], 3) if (point and precision == "public") else (point[1] if point else None)
        rd = root["data"]
        out.append({
            "cluster_id": cid,
            "lat": lat,
            "lng": lng,
            "families": len(members),
            "report_count": len(members),
            "affected_count": len(members),
            "issue_type": root["issue_type"],
            "location_text": None if precision == "public" else root["location_text"],
            "ward_id": rd.get("ward_id"),
            "ward_name": rd.get("ward_name"),
            "zone": rd.get("zone"),
            "authority_id": rd.get("authority_id") or "unknown",
            "department": rd.get("department_en") or (rd.get("department") or {}).get("en"),
            "escalation_level": max((m["data"].get("escalation_level", 0) for m in members), default=0),
            "exhausted": any(bool(m["data"].get("exhausted")) for m in members),
            "reopened": any(m["status"] == "reopened" or m["data"].get("reopen_count", 0) > 0 for m in members),
            "created_at": root["created_at"],
            "severity": max((m["severity"] for m in members), key=lambda s: RANK.get(s, 0)),
            "status": root["status"],
            "case_ids": [] if precision == "public" else [m["id"] for m in members],
        })
    return out


def compute_kpis(filters: dict | None = None, view: str = "community") -> dict:
    where_sql, params = _build_where(filters)
    sim = db.sim_now()
    sim_iso = sim.isoformat(timespec="seconds")

    with db.db() as c:
        agg = c.execute(
            f"""SELECT
                COUNT(*) AS total_reports,
                SUM(CASE WHEN status IN ('open','sent','escalated','reopened') THEN 1 ELSE 0 END) AS open_cases,
                SUM(CASE WHEN severity = 'urgent' AND status != 'verified' THEN 1 ELSE 0 END) AS urgent_open,
                SUM(CASE WHEN status = 'verified' THEN 1 ELSE 0 END) AS verified_cases,
                SUM(CASE WHEN status = 'reopened' OR COALESCE(json_extract(data,'$.reopen_count'), 0) > 0 THEN 1 ELSE 0 END) AS reopened_cases,
                SUM(CASE WHEN status = 'fixed_claimed' THEN 1 ELSE 0 END) AS fixed_claimed_cases,
                SUM(CASE WHEN COALESCE(json_extract(data,'$.escalation_level'), 0) > 0 THEN 1 ELSE 0 END) AS escalated_cases
                FROM cases {where_sql}""",
            params,
        ).fetchone()

        cluster_rows = c.execute(
            f"""SELECT
                COALESCE(json_extract(data, '$.cluster_id'), id) AS cid,
                COUNT(*) AS members,
                MAX(CASE WHEN status != 'verified' THEN 1 ELSE 0 END) AS is_open
                FROM cases {where_sql}
                GROUP BY cid""",
            params,
        ).fetchall()

        active_rows = c.execute(
            f"""SELECT severity, created_at, json_extract(data, '$.last_action_at') AS last_act
                FROM cases {where_sql}
                {"AND" if where_sql else "WHERE"} status IN ('open','sent','escalated','reopened')""",
            params,
        ).fetchall()

        res_rows = c.execute(
            f"""SELECT created_at, json_extract(data, '$.resolved_at') AS resolved_at
                FROM cases {where_sql}
                {"AND" if where_sql else "WHERE"} status = 'verified' AND json_extract(data, '$.resolved_at') IS NOT NULL""",
            params,
        ).fetchall()

    total_reports = agg["total_reports"] or 0
    open_cases = agg["open_cases"] or 0
    urgent_open = agg["urgent_open"] or 0
    verified_cases = agg["verified_cases"] or 0
    reopened_cases = agg["reopened_cases"] or 0
    fixed_claimed = agg["fixed_claimed_cases"] or 0
    escalated_cases = agg["escalated_cases"] or 0

    families_affected = sum(r["members"] for r in cluster_rows)
    active_clusters = sum(1 for r in cluster_rows if r["members"] >= 2 and r["is_open"] == 1)

    sla_breached = 0
    for r in active_rows:
        last_str = r["last_act"] or r["created_at"]
        try:
            last_dt = datetime.fromisoformat(last_str)
            if last_dt.tzinfo is None:
                last_dt = last_dt.replace(tzinfo=timezone.utc)
            waited_days = (sim - last_dt).total_seconds() / 86400
            if waited_days >= SLA_DAYS.get(r["severity"], 3):
                sla_breached += 1
        except Exception:
            pass

    ver_denom = verified_cases + reopened_cases
    verified_resolution_rate = round((verified_cases / ver_denom) * 100, 1) if ver_denom > 0 else None

    claim_denom = fixed_claimed + verified_cases + reopened_cases
    reopen_rate = round((reopened_cases / claim_denom) * 100, 1) if claim_denom > 0 else None

    resolve_days = []
    for r in res_rows:
        try:
            d0 = datetime.fromisoformat(r["created_at"])
            d1 = datetime.fromisoformat(r["resolved_at"])
            resolve_days.append(max((d1 - d0).total_seconds() / 86400, 0))
        except Exception:
            pass
    median_days = round(median(resolve_days), 1) if resolve_days else None

    return {
        "view": view,
        "sim_now": sim_iso,
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "filters": filters or {},
        "total_reports": total_reports,
        "open_cases": open_cases,
        "families_affected": families_affected,
        "active_clusters": active_clusters,
        "urgent_open": urgent_open,
        "sla_breached": sla_breached,
        "verified_resolution_rate": verified_resolution_rate,
        "reopen_rate": reopen_rate,
        "median_days_to_fix": median_days,
        "escalated_cases": escalated_cases,
        "verified_cases": verified_cases,
        "reopened_cases": reopened_cases,
        "fixed_claimed_cases": fixed_claimed,
    }


def compute_metrics():
    k = compute_kpis(view="community")
    with db.db() as c:
        lang_rows = c.execute(
            "SELECT COALESCE(language, 'en') AS lang, COUNT(*) AS cnt FROM cases GROUP BY lang"
        ).fetchall()
        cluster_cnt = c.execute(
            "SELECT COUNT(DISTINCT COALESCE(json_extract(data, '$.cluster_id'), id)) AS cnt FROM cases"
        ).fetchone()["cnt"]

    langs = {r["lang"]: r["cnt"] for r in lang_rows}
    return {
        "reports": k["total_reports"],
        "total_cases": k["total_reports"],
        "problems": cluster_cnt,
        "clusters": cluster_cnt,
        "families_affected": k["families_affected"],
        "fixed_confirmed": k["verified_cases"],
        "resolved": k["verified_cases"],
        "open_problems": k["open_cases"],
        "open": k["open_cases"],
        "urgent_open": k["urgent_open"],
        "reopened_reports": k["reopened_cases"],
        "reopen_rate": k["reopen_rate"] or 0.0,
        "escalated_reports": k["escalated_cases"],
        "escalations": k["escalated_cases"],
        "median_days_to_fix": k["median_days_to_fix"],
        "avg_time_to_resolve": k["median_days_to_fix"],
        "languages": langs,
    }


def compute_timeseries(filters: dict | None = None, bucket: str = "day") -> dict:
    where_sql, params = _build_where(filters)
    fmt = "%Y-%m-%d" if bucket == "day" else "%Y-W%W"
    with db.db() as c:
        rep_rows = c.execute(
            f"""SELECT strftime('{fmt}', created_at) AS period, COUNT(*) AS cnt
                FROM cases {where_sql}
                GROUP BY period ORDER BY period""",
            params,
        ).fetchall()
        res_rows = c.execute(
            f"""SELECT strftime('{fmt}', json_extract(data, '$.resolved_at')) AS period, COUNT(*) AS cnt
                FROM cases {where_sql}
                {"AND" if where_sql else "WHERE"} status = 'verified' AND json_extract(data, '$.resolved_at') IS NOT NULL
                GROUP BY period ORDER BY period""",
            params,
        ).fetchall()
        esc_rows = c.execute(
            f"""SELECT strftime('{fmt}', e.ts) AS period, COUNT(*) AS cnt
                FROM events e
                JOIN cases c ON c.id = e.case_id
                {where_sql.replace('created_at', 'c.created_at').replace('status', 'c.status').replace('severity', 'c.severity').replace('issue_type', 'c.issue_type').replace('language', 'c.language').replace('ward_name', 'c.ward_name').replace('zone', 'c.zone').replace('source', 'c.source')}
                {"AND" if where_sql else "WHERE"} e.kind = 'escalated'
                GROUP BY period ORDER BY period""",
            params,
        ).fetchall()

    periods = sorted({r["period"] for r in rep_rows if r["period"]} | {r["period"] for r in res_rows if r["period"]})
    rep_map = {r["period"]: r["cnt"] for r in rep_rows}
    res_map = {r["period"]: r["cnt"] for r in res_rows}
    esc_map = {r["period"]: r["cnt"] for r in esc_rows}

    series = [
        {
            "period": p,
            "reports": rep_map.get(p, 0),
            "resolved": res_map.get(p, 0),
            "escalations": esc_map.get(p, 0),
        }
        for p in periods
    ]
    return {
        "bucket": bucket,
        "series": series,
        "sim_now": db.sim_now().isoformat(timespec="seconds"),
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "filters": filters or {},
    }


def compute_breakdowns(filters: dict | None = None, is_public: bool = True) -> dict:
    where_sql, params = _build_where(filters)
    with db.db() as c:
        issue_rows = c.execute(f"SELECT issue_type AS k, COUNT(*) AS cnt FROM cases {where_sql} GROUP BY k", params).fetchall()
        sev_rows = c.execute(f"SELECT severity AS k, COUNT(*) AS cnt FROM cases {where_sql} GROUP BY k", params).fetchall()
        lang_rows = c.execute(f"SELECT COALESCE(language, 'en') AS k, COUNT(*) AS cnt FROM cases {where_sql} GROUP BY k", params).fetchall()
        src_rows = c.execute(f"SELECT COALESCE(source, json_extract(data,'$.source'), 'text') AS k, COUNT(*) AS cnt FROM cases {where_sql} GROUP BY k", params).fetchall()
        hour_rows = c.execute(f"SELECT CAST(strftime('%H', created_at) AS INTEGER) AS hr, COUNT(*) AS cnt FROM cases {where_sql} GROUP BY hr ORDER BY hr", params).fetchall()

    return {
        "issue_types": [{"name": r["k"] or "other", "count": suppress_small_cell(r["cnt"], is_public), "raw_count": r["cnt"]} for r in issue_rows],
        "severities": [{"name": r["k"] or "medium", "count": r["cnt"]} for r in sev_rows],
        "languages": [{"name": r["k"], "count": r["cnt"]} for r in lang_rows],
        "sources": [{"name": r["k"], "count": r["cnt"]} for r in src_rows],
        "hours": [{"hour": r["hr"], "count": r["cnt"]} for r in hour_rows if r["hr"] is not None],
        "sim_now": db.sim_now().isoformat(timespec="seconds"),
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "filters": filters or {},
    }


def compute_wards(filters: dict | None = None, is_public: bool = True) -> dict:
    where_sql, params = _build_where(filters)
    with db.db() as c:
        rows = c.execute(
            f"""SELECT
                COALESCE(ward_name, json_extract(data, '$.ward_name'), 'Unassigned') AS ward,
                COALESCE(zone, json_extract(data, '$.zone'), 'Unknown') AS zone,
                COUNT(*) AS reports,
                SUM(CASE WHEN status IN ('open','sent','escalated','reopened') THEN 1 ELSE 0 END) AS open_cases,
                SUM(CASE WHEN status = 'verified' THEN 1 ELSE 0 END) AS resolved_cases,
                SUM(CASE WHEN status = 'reopened' OR COALESCE(json_extract(data,'$.reopen_count'),0) > 0 THEN 1 ELSE 0 END) AS reopened_cases
                FROM cases {where_sql}
                GROUP BY ward, zone
                ORDER BY reports DESC""",
            params,
        ).fetchall()

    items = []
    for r in rows:
        rep = r["reports"]
        items.append({
            "ward_name": r["ward"],
            "zone": r["zone"],
            "reports": suppress_small_cell(rep, is_public),
            "raw_reports": rep,
            "open_cases": r["open_cases"] or 0,
            "resolved_cases": r["resolved_cases"] or 0,
            "reopen_rate": round(((r["reopened_cases"] or 0) / rep) * 100, 1) if rep > 0 else 0.0,
        })
    return {
        "wards": items,
        "sim_now": db.sim_now().isoformat(timespec="seconds"),
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "filters": filters or {},
    }


def compute_sla_and_accountability(filters: dict | None = None) -> dict:
    where_sql, params = _build_where(filters)
    sim = db.sim_now()
    with db.db() as c:
        rows = c.execute(
            f"""SELECT id, created_at, status, severity,
                       COALESCE(json_extract(data, '$.department_en'), 'Unassigned') AS dept,
                       json_extract(data, '$.last_action_at') AS last_act,
                       json_extract(data, '$.resolved_at') AS resolved_at,
                       COALESCE(json_extract(data, '$.escalation_level'), 0) AS esc_lvl,
                       COALESCE(json_extract(data, '$.exhausted'), 0) AS exhausted,
                       COALESCE(json_extract(data, '$.reopen_count'), 0) AS reopen_cnt
                FROM cases {where_sql}""",
            params,
        ).fetchall()

    by_sev = {s: {"severity": s, "sla_days": SLA_DAYS[s], "total": 0, "within_sla": 0, "breached": 0} for s in SLA_DAYS}
    depts = {}
    funnel = {
        "reported": len(rows),
        "notified": 0,
        "escalated_l1": 0,
        "escalated_l2": 0,
        "escalated_l3": 0,
        "exhausted": 0,
    }
    claimed = 0
    verified = 0
    reopened = 0

    for r in rows:
        sev = r["severity"] if r["severity"] in by_sev else "medium"
        by_sev[sev]["total"] += 1
        is_active = r["status"] in ACTIVE_STATUSES
        breached = False
        if is_active:
            try:
                last_dt = datetime.fromisoformat(r["last_act"] or r["created_at"])
                if last_dt.tzinfo is None:
                    last_dt = last_dt.replace(tzinfo=timezone.utc)
                if (sim - last_dt).total_seconds() / 86400 >= SLA_DAYS[sev]:
                    breached = True
            except Exception:
                pass
        if breached:
            by_sev[sev]["breached"] += 1
        else:
            by_sev[sev]["within_sla"] += 1

        if r["status"] != "open":
            funnel["notified"] += 1
        lvl = int(r["esc_lvl"] or 0)
        if lvl >= 1:
            funnel["escalated_l1"] += 1
        if lvl >= 2:
            funnel["escalated_l2"] += 1
        if lvl >= 3:
            funnel["escalated_l3"] += 1
        if r["exhausted"]:
            funnel["exhausted"] += 1

        if r["status"] == "fixed_claimed":
            claimed += 1
        if r["status"] == "verified":
            verified += 1
        if r["status"] == "reopened" or int(r["reopen_cnt"] or 0) > 0:
            reopened += 1

        dname = r["dept"]
        d = depts.setdefault(dname, {"department": dname, "cases": 0, "verified": 0, "reopened": 0, "breaching": 0})
        d["cases"] += 1
        if r["status"] == "verified":
            d["verified"] += 1
        if r["status"] == "reopened" or int(r["reopen_cnt"] or 0) > 0:
            d["reopened"] += 1
        if breached:
            d["breaching"] += 1

    total_all = len(rows)
    total_within = sum(v["within_sla"] for v in by_sev.values())
    compliance_pct = round((total_within / total_all) * 100, 1) if total_all > 0 else None

    total_claims = claimed + verified + reopened
    rejected_pct = round((reopened / total_claims) * 100, 1) if total_claims > 0 else None

    dept_list = [
        {
            **v,
            "reopen_rate": round((v["reopened"] / v["cases"]) * 100, 1) if v["cases"] > 0 else 0.0,
        }
        for v in depts.values()
    ]
    dept_list.sort(key=lambda x: x["cases"], reverse=True)

    return {
        "sla_compliance_pct": compliance_pct,
        "by_severity": list(by_sev.values()),
        "escalation_funnel": funnel,
        "resolution_truth": {
            "claimed_fixed": total_claims,
            "pending_verification": claimed,
            "resident_verified": verified,
            "resident_rejected_reopened": reopened,
            "rejected_pct": rejected_pct,
        },
        "departments": dept_list,
        "sim_now": sim.isoformat(timespec="seconds"),
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "filters": filters or {},
    }


def compute_attention_queue(filters: dict | None = None) -> dict:
    where_sql, params = _build_where(filters)
    sim = db.sim_now()
    with db.db() as c:
        rows = c.execute(
            f"""SELECT id, created_at, status, issue_type, severity,
                       COALESCE(ward_name, json_extract(data, '$.ward_name'), 'Unassigned') AS ward,
                       COALESCE(json_extract(data, '$.affected_count'), 1) AS affected_count,
                       COALESCE(json_extract(data, '$.reopen_count'), 0) AS reopen_count,
                       COALESCE(json_extract(data, '$.escalation_level'), 0) AS esc_lvl,
                       COALESCE(json_extract(data, '$.emergency'), 0) AS emergency,
                       COALESCE(json_extract(data, '$.vulnerable'), 0) AS vulnerable,
                       json_extract(data, '$.last_action_at') AS last_act
                FROM cases {where_sql}
                {"AND" if where_sql else "WHERE"} status IN ('open','sent','escalated','reopened')""",
            params,
        ).fetchall()

    ranked = []
    for r in rows:
        sev = r["severity"] or "medium"
        sla = SLA_DAYS.get(sev, 3)
        try:
            last_dt = datetime.fromisoformat(r["last_act"] or r["created_at"])
            if last_dt.tzinfo is None:
                last_dt = last_dt.replace(tzinfo=timezone.utc)
            waited = (sim - last_dt).total_seconds() / 86400
        except Exception:
            waited = 0.0
        days_past_sla = round(waited - sla, 1)
        score = (
            SEVERITY_WEIGHT.get(sev, 10)
            + int(r["affected_count"] or 1) * 5
            + max(days_past_sla, 0) * 10
            + int(r["reopen_count"] or 0) * 15
            + (25 if r["emergency"] else 0)
            + (10 if r["vulnerable"] else 0)
        )
        ranked.append({
            "case_id": r["id"],
            "issue_type": r["issue_type"],
            "ward_name": r["ward"],
            "severity": sev,
            "status": r["status"],
            "affected_count": int(r["affected_count"] or 1),
            "escalation_level": int(r["esc_lvl"] or 0),
            "days_past_sla": days_past_sla,
            "score": round(score, 1),
        })
    ranked.sort(key=lambda x: x["score"], reverse=True)
    return {
        "items": ranked[:25],
        "sim_now": sim.isoformat(timespec="seconds"),
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "filters": filters or {},
    }
