import math
import db
from agents.complaint import compose_lifecycle_email
from dispatch import outbox
from dispatch.recipients import resolve_recipients

RADIUS_M = 150
BOOST_THRESHOLD = 3
RANK = {"low": 0, "medium": 1, "high": 2, "urgent": 3}
NEXT_SEVERITY = {
    "low": "medium",
    "medium": "high",
    "high": "urgent",
    "urgent": "urgent",
}


def distance_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371000
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = p2 - p1
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def norm(s: str | None) -> str:
    return " ".join((s or "").lower().split())


def same_spot(a: dict, b: dict) -> bool:
    if all(x.get("lat") is not None and x.get("lng") is not None for x in (a, b)):
        return distance_m(a["lat"], a["lng"], b["lat"], b["lng"]) <= RADIUS_M
    la, lb = norm(a.get("location_text")), norm(b.get("location_text"))
    return bool(la) and la == lb


def assign(case_id: str) -> dict:
    case = db.get_case(case_id)
    if not case:
        return {"cluster_id": case_id, "affected_count": 1, "priority_raised": False}
    data = case["data"]

    others = [
        c for c in db.active_cases()
        if c["id"] != case_id and c["issue_type"] == case["issue_type"]
    ]
    others.sort(key=lambda c: c["created_at"])
    match = next((c for c in others if same_spot(data, c["data"])), None)

    cluster_id = (match["data"].get("cluster_id") or match["id"]) if match else case_id
    members = [c for c in others if c["data"].get("cluster_id") == cluster_id or c["id"] == cluster_id]
    count = len(members) + 1

    raised = False
    new_severity = case["severity"]
    if count >= BOOST_THRESHOLD and not data.get("cluster_boosted"):
        boosted = NEXT_SEVERITY.get(new_severity, "urgent")
        if RANK.get(boosted, 0) > RANK.get(new_severity, 0):
            new_severity = boosted
            raised = True
            data["cluster_boosted"] = True

    data["cluster_id"] = cluster_id
    data["affected_count"] = count
    if count == 1:
        db.update_data(case_id, data)
    else:
        db.update_data(
            case_id,
            data,
            severity=new_severity if raised else None,
            event=f"Merged with an earlier report of the same spot. {count} families affected."
            + (f" Priority boosted to {new_severity}." if raised else ""),
        )
        for m in members:
            md = m["data"]
            md["cluster_id"] = cluster_id
            md["affected_count"] = count
            m_sev = m["severity"]
            m_boosted = m_sev
            m_raised = False
            if count >= BOOST_THRESHOLD and not md.get("cluster_boosted"):
                cand = NEXT_SEVERITY.get(m_sev, "urgent")
                if RANK.get(cand, 0) > RANK.get(m_sev, 0):
                    m_boosted = cand
                    m_raised = True
                    md["cluster_boosted"] = True
            db.update_data(
                m["id"],
                md,
                severity=m_boosted if m_raised else None,
                event=f"Another family reported this spot. {count} families affected."
                + (f" Priority boosted to {m_boosted}." if m_raised else ""),
            )
        try:
            parent_case = db.get_case(cluster_id)
            if parent_case:
                upd_mail = compose_lifecycle_email("cluster_update", parent_case)
                plan = resolve_recipients({**parent_case["data"], "issue_type": parent_case["issue_type"], "severity": parent_case["severity"]})
                outbox.queue_email(
                    case_id=cluster_id,
                    kind="cluster_update",
                    recipients=[r.model_dump() for r in plan.primary],
                    cc=[r.model_dump() for r in plan.cc],
                    subject=upd_mail["subject"],
                    body_text=upd_mail["body"],
                    cluster_id=cluster_id,
                    escalation_level=count,
                )
        except Exception:
            pass

    return {
        "cluster_id": cluster_id,
        "affected_count": count,
        "priority_raised": raised,
        "severity": new_severity,
    }
