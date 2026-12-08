import json
from pathlib import Path
from typing import Literal
from pydantic import BaseModel, Field

from geo.weather import HEAVY_RAIN_MM

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
ROUTING = json.loads((DATA_DIR / "routing.json").read_text(encoding="utf-8"))
JURISDICTIONS = json.loads((DATA_DIR / "jurisdictions.json").read_text(encoding="utf-8"))

SEVERITY_ORDER = ["low", "medium", "high", "urgent"]
WATER_ISSUES = {"water_logging", "drain_overflow", "sewage_overflow", "blocked_storm_drain"}


class DepartmentInfo(BaseModel):
    en: str
    te: str
    hi: str
    email: str = "grievance@nagarvaani.local"


class TriageOut(BaseModel):
    department: DepartmentInfo
    escalation_path: list[str]
    severity: Literal["low", "medium", "high", "urgent"]
    reasons: list[str]
    context_reasons: list[dict] = []
    authority_name: dict | None = None
    authority_guidance: str | None = None


def _is_vulnerable(val) -> bool:
    if isinstance(val, bool):
        return val
    if isinstance(val, list):
        return len(val) > 0
    return bool(val)


def decide_severity(case: dict) -> tuple[str, list[str]]:
    """Deterministic severity rules."""
    reasons = []
    emergency = case.get("emergency") is True
    water = case.get("water_in_homes") is True
    vulnerable = _is_vulnerable(case.get("vulnerable"))
    days = case.get("duration_days") or 0

    if emergency:
        reasons.append("Immediate safety or life-hazard indicator reported")
    if water:
        reasons.append("Water is entering homes")
    if vulnerable:
        reasons.append("Vulnerable residents (children/elderly/disabled) affected")
    if days >= 3:
        reasons.append(f"Problem has persisted for {days} days")

    if emergency or (water and vulnerable):
        return "urgent", reasons or ["Urgent safety condition"]
    if water or days >= 3:
        return "high", reasons
    if vulnerable or days >= 1:
        return "medium", reasons or ["Active neighborhood issue"]
    return "low", ["No immediate risk reported"]


def apply_context_boost(severity: str, issue_type: str, context: dict | None) -> tuple[str, list[dict]]:
    """Deterministically adjust severity (+2 max, cap at urgent) using location & weather context."""
    if not context or issue_type not in WATER_ISSUES:
        return severity, []

    idx = SEVERITY_ORDER.index(severity) if severity in SEVERITY_ORDER else 1
    boosts = 0
    reasons: list[dict] = []

    flood_pt = context.get("flood_point")
    if flood_pt:
        boosts += 1
        reasons.append({
            "en": f"Near a known flooding location ({flood_pt.get('name', 'flood point')}, {flood_pt.get('distance_m', '?')}m)",
            "te": f"వరద ముంపు ప్రాంతానికి సమీపంలో ఉంది ({flood_pt.get('name', 'flood point')})",
            "hi": f"ज्ञात जलभराव स्थान के पास ({flood_pt.get('name', 'flood point')})",
            "source": flood_pt.get("source") or "Reference flood dataset",
            "fetched_at": "static-reference",
        })

    w = context.get("weather") or {}
    rain_next = w.get("rain_next_24h_mm")
    rain_6h = w.get("rain_next_6h_mm")
    heavy_forecast = (
        (rain_next is not None and float(rain_next) >= HEAVY_RAIN_MM)
        or (rain_6h is not None and float(rain_6h) >= HEAVY_RAIN_MM)
    )
    if heavy_forecast and boosts < 2:
        boosts += 1
        reasons.append({
            "en": f"Heavy rain forecast: risk will increase ({rain_6h or rain_next} mm); GHMC DRF alerted",
            "te": f"భారీ వర్ష సూచన: ప్రమాదం పెరిగే అవకాశం ఉంది ({rain_6h or rain_next} mm); GHMC DRF అలర్ట్",
            "hi": f"भारी बारिश का पूर्वानुमान: जोखिम बढ़ेगा ({rain_6h or rain_next} mm); GHMC DRF अलर्ट",
            "source": w.get("source", "Open-Meteo"),
            "fetched_at": w.get("fetched_at", ""),
        })

    rain_last = w.get("rain_last_24h_mm")
    if rain_last is not None and float(rain_last) >= HEAVY_RAIN_MM and boosts < 2:
        boosts += 1
        reasons.append({
            "en": f"Heavy rain in the last 24 hours ({rain_last} mm)",
            "te": f"గత 24 గంటల్లో భారీ వర్షం ({rain_last} mm)",
            "hi": f"पिछले 24 घंटों में भारी बारिश ({rain_last} mm)",
            "source": w.get("source", "Open-Meteo"),
            "fetched_at": w.get("fetched_at", ""),
        })

    new_idx = min(idx + min(boosts, 2), len(SEVERITY_ORDER) - 1)
    if heavy_forecast and issue_type in ("drain_overflow", "water_logging", "road_damage"):
        new_idx = len(SEVERITY_ORDER) - 1
    return SEVERITY_ORDER[new_idx], reasons


def resolve_jurisdiction_routing(issue_type: str, boundary: dict | None) -> dict:
    auth_id = (boundary or {}).get("authority_id") or "unknown"
    jur = JURISDICTIONS.get(auth_id, JURISDICTIONS["unknown"])
    depts = jur.get("departments") or {}
    dept = depts.get(issue_type) or depts.get("other")

    ward_name = (boundary or {}).get("ward_name")
    zone_name = (boundary or {}).get("zone")
    ward_label = f"Ward {ward_name}" if ward_name else "Ward"
    zone_label = f"{zone_name} Zone" if zone_name else "Zonal"

    path = [
        step.format(ward_label=ward_label, zone_label=zone_label)
        for step in jur.get("escalation_path", [])
    ]
    return {
        "authority_id": auth_id,
        "authority_name": jur.get("name"),
        "authority_guidance": jur.get("guidance"),
        "department": dept,
        "escalation_path": path,
        "contact": jur.get("contact") or {},
        "dispatch": jur.get("dispatch") or ["email", "handoff"],
    }


def run_triage(case: dict, context: dict | None = None) -> dict:
    issue = case.get("issue_type") or "other"
    route = ROUTING.get(issue, ROUTING["other"])
    severity, reasons = decide_severity(case)
    context_reasons: list[dict] = []

    if context:
        severity, context_reasons = apply_context_boost(severity, issue, context)

    boundary = (context or {}).get("boundary")
    if boundary and boundary.get("authority_id"):
        jr = resolve_jurisdiction_routing(issue, boundary)
        dept_info = DepartmentInfo(
            en=(jr["department"] or {}).get("en", route["dept_en"]),
            te=(jr["department"] or {}).get("te", route["dept_te"]),
            hi=(jr["department"] or {}).get("hi", route["dept_hi"]),
            email=route.get("email", "grievance@nagarvaani.local"),
        )
        esc_path = jr["escalation_path"] or route["escalation"]
        auth_name = jr["authority_name"]
        auth_guidance = jr["authority_guidance"]
    else:
        dept_info = DepartmentInfo(
            en=route["dept_en"],
            te=route["dept_te"],
            hi=route["dept_hi"],
            email=route.get("email", "grievance@nagarvaani.local"),
        )
        esc_path = route["escalation"]
        auth_name = None
        auth_guidance = None

    if severity == "urgent" and "GHMC Disaster Response Force (DRF)" not in esc_path:
        esc_path = ["GHMC Disaster Response Force (DRF)", *esc_path]

    out = TriageOut(
        department=dept_info,
        escalation_path=esc_path,
        severity=severity,
        reasons=reasons,
        context_reasons=context_reasons,
        authority_name=auth_name,
        authority_guidance=auth_guidance,
    )
    return out.model_dump()


async def check_rain_escalation(lat: float, lon: float) -> tuple[bool, float]:
    """Check Open-Meteo 6h precipitation forecast; escalate if >= 5.0 mm."""
    import httpx

    url = (
        f"https://api.open-meteo.com/v1/forecast"
        f"?latitude={lat}&longitude={lon}&hourly=precipitation&forecast_hours=6"
    )
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.get(url)
            data = resp.json()
            precip = (data.get("hourly") or {}).get("precipitation") or [0.0]
            max_rain_mm = float(max(precip))
            return (max_rain_mm >= 5.0, max_rain_mm)
    except Exception:
        return (False, 0.0)


class CivicTriageOutput(BaseModel):
    issue_category: Literal[
        "Drain overflow", "Water logging", "Streetlight",
        "Garbage", "Road damage", "Other",
    ]
    department_code: Literal["HMWSSB", "GHMC_ENGG", "GHMC_SANITATION", "GHMC_ELEC", "GHMC_DRF"]
    base_severity: Literal["Low", "Medium", "High", "Urgent"]
    cleaned_summary_en: str = Field(description="Formal English summary for municipal dossier")
    citizen_ack_native: str = Field(description="Empathetic confirmation in citizen's language (EN/TE/HI)")
    estimated_families_affected: int = Field(default=1, ge=1)


MUNICIPAL_ROUTING_TABLE = {
    "HMWSSB": {
        "dept_name": "HMWSSB (Sewerage & Drainage)",
        "sla_hours": {"Urgent": 12, "High": 24, "Medium": 72, "Low": 120},
        "officer_email": "customer-support@hyderabadwater.gov.in",
    },
    "GHMC_ENGG": {
        "dept_name": "GHMC Engineering & Roads",
        "sla_hours": {"Urgent": 24, "High": 48, "Medium": 72, "Low": 120},
        "officer_email": "zckz.ghmc@gmail.com",
    },
    "GHMC_SANITATION": {
        "dept_name": "GHMC Sanitation & Solid Waste",
        "sla_hours": {"Urgent": 24, "High": 48, "Medium": 72, "Low": 120},
        "officer_email": "zce.ghmc@gmail.com",
    },
    "GHMC_ELEC": {
        "dept_name": "GHMC Streetlighting & Electrical",
        "sla_hours": {"Urgent": 24, "High": 48, "Medium": 72, "Low": 120},
        "officer_email": "zcs.ghmc@gmail.com",
    },
    "GHMC_DRF": {
        "dept_name": "GHMC Disaster Response Force (DRF)",
        "sla_hours": {"Urgent": 6, "High": 12, "Medium": 24, "Low": 48},
        "officer_email": "commissioner-ghmc@gov.in",
    },
}


async def run_civic_dispatch_agent(raw_text: str, lat: float, lon: float, lang: str = "en") -> dict:
    """Structure report, check Open-Meteo 6h rain risk, and route to GHMC/HMWSSB."""
    from agents.intake import run_intake

    intake = run_intake(raw_text)
    issue_key = intake.get("issue_type") or "other"
    triage_res = run_triage(intake)
    rain_alert, rain_mm = await check_rain_escalation(lat, lon)

    final_severity = triage_res["severity"].title()
    escalation_reason = None
    if rain_alert and issue_key in ("drain_overflow", "water_logging", "road_damage"):
        final_severity = "Urgent"
        escalation_reason = (
            f"Auto-escalated to URGENT: Open-Meteo forecasts {rain_mm}mm rain in next 6h (flood/hazard risk)."
        )

    dept_code = (
        "GHMC_DRF"
        if final_severity == "Urgent" and rain_alert
        else "HMWSSB"
        if issue_key in ("drain_overflow", "water_logging") and intake.get("sewage_suspected")
        else "GHMC_SANITATION"
        if issue_key == "garbage"
        else "GHMC_ELEC"
        if issue_key == "streetlight"
        else "GHMC_ENGG"
    )
    route = MUNICIPAL_ROUTING_TABLE.get(dept_code, MUNICIPAL_ROUTING_TABLE["GHMC_ENGG"])
    return {
        "category": issue_key.replace("_", " ").title(),
        "department": route["dept_name"],
        "department_code": dept_code,
        "severity": final_severity,
        "escalation_reason": escalation_reason,
        "sla_hours": route["sla_hours"].get(final_severity, 48),
        "recipient_email": route["officer_email"],
        "formal_dossier_text": raw_text,
        "citizen_reply": intake.get("reply") or "Complaint registered.",
    }
