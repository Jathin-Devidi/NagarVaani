import json
from pathlib import Path
from pydantic import BaseModel

MSG = json.loads(
    (Path(__file__).parent.parent / "data" / "safety.json").read_text(encoding="utf-8")
)

DANGER_WORDS = [
    "electric", "electrocution", "current", "live wire", "spark", "shock",
    "trapped", "drown", "collapse", "fire",
    "కరెంట్", "షాక్", "బిజిలీ", "కూలి", "మునిగి",
    "बिजली", "करंट", "डूब", "फंस", "आग", "गिर",
]

ISSUE_TIPS = {
    "drain_overflow": ["sewage_contact", "drinking_water"],
    "sewage_overflow": ["sewage_contact", "drinking_water"],
    "blocked_storm_drain": ["sewage_contact"],
    "water_logging": ["sewage_contact"],
    "garbage": ["sewage_contact"],
    "garbage_in_drain": ["sewage_contact"],
    "water_supply": ["drinking_water"],
    "road_damage": ["road_hazard"],
    "streetlight": ["streetlight_hazard"],
    "other": [],
}

CALL_LABEL = {
    "en": "Call 112 (Emergency)",
    "te": "112కి కాల్ చేయండి (అత్యవసరం)",
    "hi": "112 पर कॉल करें (आपातकाल)",
}


class EmergencyAction(BaseModel):
    label: str
    href: str = "tel:112"


class SafetyOut(BaseModel):
    emergency: bool
    messages: list[str]
    disclaimer: str
    emergency_action: EmergencyAction | None = None


def run_safety(case: dict) -> dict:
    """Deterministic safety check: never downgrades or removes rule-triggered warnings."""
    lang = case.get("language") or "en"
    if lang not in ("en", "te", "hi"):
        lang = "en"

    text = (case.get("text") or "").lower()
    water_in_homes = case.get("water_in_homes") is True
    cue_match = any(w.lower() in text for w in DANGER_WORDS)
    emergency = bool(case.get("emergency")) or water_in_homes or cue_match

    keys = []
    if emergency:
        keys.append("emergency")
    if water_in_homes:
        keys.append("water_in_homes")
    for k in ISSUE_TIPS.get(case.get("issue_type") or "other", []):
        if k not in keys:
            keys.append(k)

    out = SafetyOut(
        emergency=emergency,
        messages=[MSG[k][lang] for k in keys],
        disclaimer=MSG["disclaimer"][lang],
        emergency_action=EmergencyAction(label=CALL_LABEL[lang], href="tel:112") if emergency else None,
    )
    return out.model_dump()
