import json
import logging
from google.genai import types

import db
import llm
from agents.intake import run_intake
from agents.triage import run_triage
from agents.safety import run_safety
from agents.complaint import run_complaint
from agents.cluster import assign

logger = logging.getLogger("nagarvaani.orchestrator")
MAX_TOOL_CALLS = 8


def _log_step(case_id: str | None, step_msg: str):
    if not case_id:
        return
    with db.db() as c:
        db.add_event(c, case_id, "agent_step", step_msg)


def _deterministic_auto(
    text: str,
    lat: float | None = None,
    lng: float | None = None,
    user_id: str | None = None,
) -> dict:
    trace = []
    intake_res = run_intake(text)
    trace.append({"tool": "extract_report", "summary": f"Detected {intake_res['language']} · {intake_res['issue_type']}"})

    has_location = bool(intake_res.get("location_text")) or (lat is not None and lng is not None)
    if not has_location:
        return {
            "needs_clarification": True,
            "reply": intake_res.get("reply") or "Where is this problem located?",
            "intake": intake_res,
            "trace": trace,
        }

    triage_res = run_triage(intake_res)
    trace.append({"tool": "triage", "summary": f"Routed to {triage_res['department']['en']} ({triage_res['severity']})"})

    safety_res = run_safety({**intake_res, "text": text})
    trace.append({"tool": "safety_check", "summary": f"Emergency={safety_res['emergency']}, {len(safety_res['messages'])} tips"})

    comp_res = run_complaint({
        "original_text": text,
        "language": intake_res["language"],
        "issue_type": intake_res.get("issue_type") or "other",
        "location_text": intake_res.get("location_text"),
        "duration_days": intake_res.get("duration_days"),
        "water_in_homes": intake_res.get("water_in_homes"),
        "vulnerable": intake_res.get("vulnerable", False),
        "severity": triage_res["severity"],
        "department": triage_res["department"]["en"],
        "affected_count": 1,
    })
    trace.append({"tool": "draft_complaint", "summary": f"Reference {comp_res['reference']} (dry_run={comp_res['dry_run']})"})

    case_id = db.create_case(
        {
            "original_text": text,
            "language": intake_res["language"],
            "issue_type": intake_res.get("issue_type") or "other",
            "location_text": intake_res.get("location_text"),
            "duration_days": intake_res.get("duration_days"),
            "water_in_homes": intake_res.get("water_in_homes"),
            "vulnerable": intake_res.get("vulnerable", False),
            "severity": triage_res["severity"],
            "department_en": triage_res["department"]["en"],
            "department": triage_res["department"],
            "escalation_path": triage_res["escalation_path"],
            "reference": comp_res["reference"],
            "complaint_sent": comp_res["sent"],
            "dry_run": comp_res["dry_run"],
            "emergency": safety_res["emergency"],
            "lat": lat,
            "lng": lng,
        },
        user_id=user_id,
    )
    trace.append({"tool": "create_case", "summary": f"Created case {case_id}"})

    cluster_res = assign(case_id)
    trace.append({"tool": "cluster_case", "summary": f"Cluster {cluster_res['cluster_id']} ({cluster_res['affected_count']} families)"})

    for step in trace:
        _log_step(case_id, f"[{step['tool']}] {step['summary']}")

    return {
        "needs_clarification": False,
        "reply": intake_res.get("reply"),
        "case_id": case_id,
        "intake": intake_res,
        "triage": triage_res,
        "safety": safety_res,
        "complaint": comp_res,
        "cluster": cluster_res,
        "trace": trace,
    }


def run_auto(
    text: str,
    lat: float | None = None,
    lng: float | None = None,
    user_id: str | None = None,
) -> dict:
    """Agentic orchestrator using Gemini function calling (capped at 8 tool calls) with deterministic fallback."""
    client = llm.get_client()
    if client is None:
        return _deterministic_auto(text, lat=lat, lng=lng, user_id=user_id)

    state = {
        "intake": None,
        "triage": None,
        "safety": None,
        "complaint": None,
        "case_id": None,
        "cluster": None,
        "trace": [],
    }

    def extract_report(report_text: str) -> dict:
        """Extract structured civic issue facts and language from resident report text."""
        res = run_intake(report_text)
        state["intake"] = res
        state["trace"].append({"tool": "extract_report", "summary": f"Detected {res['language']} · {res['issue_type']}"})
        return res

    def triage(issue_type: str, duration_days: int | None = None, water_in_homes: bool | None = None, vulnerable: bool = False, emergency: bool = False) -> dict:
        """Determine municipal department, escalation path, and severity."""
        res = run_triage({
            "issue_type": issue_type,
            "duration_days": duration_days,
            "water_in_homes": water_in_homes,
            "vulnerable": vulnerable,
            "emergency": emergency,
        })
        state["triage"] = res
        state["trace"].append({"tool": "triage", "summary": f"Routed to {res['department']['en']} ({res['severity']})"})
        return res

    def safety_check(language: str, issue_type: str, water_in_homes: bool = False, emergency: bool = False) -> dict:
        """Run deterministic safety checks and generate emergency 112 action if needed."""
        res = run_safety({
            "language": language,
            "issue_type": issue_type,
            "water_in_homes": water_in_homes,
            "emergency": emergency,
            "text": text,
        })
        state["safety"] = res
        state["trace"].append({"tool": "safety_check", "summary": f"Emergency={res['emergency']}, {len(res['messages'])} tips"})
        return res

    def draft_complaint(language: str, issue_type: str, location_text: str, severity: str, department: str) -> dict:
        """Draft and dispatch (or dry-run) the formal municipal complaint."""
        intake = state["intake"] or {}
        res = run_complaint({
            "original_text": text,
            "language": language,
            "issue_type": issue_type,
            "location_text": location_text,
            "duration_days": intake.get("duration_days"),
            "water_in_homes": intake.get("water_in_homes"),
            "vulnerable": intake.get("vulnerable", False),
            "severity": severity,
            "department": department,
            "affected_count": 1,
        })
        state["complaint"] = res
        state["trace"].append({"tool": "draft_complaint", "summary": f"Reference {res['reference']} (dry_run={res['dry_run']})"})
        return res

    def create_case() -> dict:
        """Persist the validated civic case into SQLite."""
        intake = state["intake"] or {}
        tr = state["triage"] or run_triage(intake)
        sf = state["safety"] or run_safety({**intake, "text": text})
        cp = state["complaint"] or {}
        cid = db.create_case(
            {
                "original_text": text,
                "language": intake.get("language", "en"),
                "issue_type": intake.get("issue_type") or "other",
                "location_text": intake.get("location_text"),
                "duration_days": intake.get("duration_days"),
                "water_in_homes": intake.get("water_in_homes"),
                "vulnerable": intake.get("vulnerable", False),
                "severity": tr["severity"],
                "department_en": tr["department"]["en"],
                "department": tr["department"],
                "escalation_path": tr["escalation_path"],
                "reference": cp.get("reference", ""),
                "complaint_sent": cp.get("sent", False),
                "dry_run": cp.get("dry_run", True),
                "emergency": sf["emergency"],
                "lat": lat,
                "lng": lng,
            },
            user_id=user_id,
        )
        state["case_id"] = cid
        state["trace"].append({"tool": "create_case", "summary": f"Created case {cid}"})
        return {"case_id": cid}

    def cluster_case(case_id: str) -> dict:
        """Assign the case to a 150m/location cluster and boost priority if 3+ families."""
        res = assign(case_id)
        state["cluster"] = res
        state["trace"].append({"tool": "cluster_case", "summary": f"Cluster {res['cluster_id']} ({res['affected_count']} families)"})
        return res

    tools_map = {
        "extract_report": extract_report,
        "triage": triage,
        "safety_check": safety_check,
        "draft_complaint": draft_complaint,
        "create_case": create_case,
        "cluster_case": cluster_case,
    }

    system_prompt = (
        "You are NagarVaani's orchestrator agent. First call extract_report. "
        "If location_text is null AND no lat/lng was provided, stop and ask the user for their location in their language. "
        "Otherwise call triage, safety_check, draft_complaint, create_case, and cluster_case in order."
    )

    try:
        contents = [
            f"Resident report: {text}\nGPS provided: {lat is not None and lng is not None}"
        ]
        config = types.GenerateContentConfig(
            system_instruction=system_prompt,
            tools=list(tools_map.values()),
        )

        final_reply = ""
        for _ in range(MAX_TOOL_CALLS):
            resp = client.models.generate_content(
                model=llm.MODEL,
                contents=contents,
                config=config,
            )
            calls = getattr(resp, "function_calls", None) or []
            if not calls:
                final_reply = resp.text or ""
                break

            contents.append(resp.candidates[0].content)
            fn_parts = []
            for fc in calls:
                fn = tools_map.get(fc.name)
                result = fn(**(fc.args or {})) if fn else {"error": f"Unknown tool {fc.name}"}
                fn_parts.append(
                    types.Part.from_function_response(name=fc.name, response={"result": result})
                )
            contents.append(types.Content(role="user", parts=fn_parts))

        if state["intake"] and not (state["intake"].get("location_text") or (lat is not None and lng is not None)):
            return {
                "needs_clarification": True,
                "reply": final_reply or state["intake"].get("reply"),
                "intake": state["intake"],
                "trace": state["trace"],
            }

        if not state["case_id"]:
            return _deterministic_auto(text, lat=lat, lng=lng, user_id=user_id)

        for step in state["trace"]:
            _log_step(state["case_id"], f"[{step['tool']}] {step['summary']}")

        return {
            "needs_clarification": False,
            "reply": final_reply or (state["intake"] or {}).get("reply"),
            "case_id": state["case_id"],
            "intake": state["intake"],
            "triage": state["triage"],
            "safety": state["safety"],
            "complaint": state["complaint"],
            "cluster": state["cluster"],
            "trace": state["trace"],
        }
    except Exception as exc:
        logger.warning("Orchestrator failed, falling back: %s", exc)
        return _deterministic_auto(text, lat=lat, lng=lng, user_id=user_id)
