import re
from typing import Literal
from pydantic import BaseModel, Field

import llm

ISSUE_TYPES = Literal[
    "drain_overflow",
    "water_logging",
    "streetlight",
    "garbage",
    "road_damage",
    "other",
]

_DANGER_WORDS = (
    "electric", "electrocution", "current", "live wire", "spark", "shock",
    "trapped", "drown", "collapse", "fire",
    "కరెంట్", "షాక్", "బిజిలీ", "మునిగి", "కూలి",
    "बिजली", "करंट", "डूब", "फंस", "आग", "गिर",
)

_REPLIES = {
    "en": {
        "ask_issue": "Could you tell me what the problem is (for example: drain overflow, water logging, streetlight, garbage, or road damage)?",
        "ask_location": "Where is this problem located? Please share a landmark, street, or colony name.",
        "confirm": "Thank you. I have noted the {issue} at {location}.",
    },
    "te": {
        "ask_issue": "సమస్య ఏమిటో చెప్పగలరా (డ్రైనేజీ పొంగడం, నీరు నిలవడం, వీధి దీపం, చెత్త, లేదా రోడ్డు పాడవడం)?",
        "ask_location": "ఈ సమస్య ఎక్కడ ఉంది? దయచేసి దగ్గరి ల్యాండ్‌మార్క్ లేదా కాలనీ పేరు చెప్పండి.",
        "confirm": "ధన్యవాదాలు. {location} వద్ద {issue} సమస్యను నమోదు చేశాను.",
    },
    "hi": {
        "ask_issue": "कृपया बताएं कि समस्या क्या है (नाली ओवरफ्लो, जलभराव, स्ट्रीट लाइट, कचरा, या सड़क खराब होना)?",
        "ask_location": "यह समस्या कहाँ है? कृपया किसी नज़दीकी लैंडमार्क या कॉलोनी का नाम बताएं।",
        "confirm": "धन्यवाद। मैंने {location} पर {issue} की समस्या नोट कर ली है।",
    },
}

SYSTEM = """You are the intake agent of NagarVaani, which helps residents report
local civic issues in English, Telugu, Hindi, or mixed scripts (Hinglish/Tenglish).

Extract the facts into JSON with these exact keys:
- language: "te", "hi", or "en"
- issue_type: one of "drain_overflow", "water_logging", "streetlight", "garbage", "road_damage", "other"
- location_text: the landmark or address exactly as stated, or null
- duration_days: integer number of days, or null
- water_in_homes: true, false, or null
- vulnerable: true if elderly, children, or disabled people are mentioned as affected, else false
- emergency: true ONLY if immediate danger to life is mentioned (electric shock, live wire, water entering homes with risk, trapped, drowning, collapse, fire)
- missing_fields: list of important null fields (e.g. ["location_text"])
- reply: 1-2 short, helpful sentences in the resident's language confirming what was understood and asking for the most important missing detail (like location).
Never invent facts. Return JSON only."""


class IntakeOut(BaseModel):
    language: Literal["en", "te", "hi"] = "en"
    issue_type: str | None = None
    location_text: str | None = None
    duration_days: int | None = None
    water_in_homes: bool | None = None
    sewage_suspected: bool = False
    vulnerable: bool = False
    emergency: bool = False
    missing_fields: list[str] = Field(default_factory=list)
    reply: str = ""


def _detect_language(text: str) -> str:
    if re.search(r"[\u0c00-\u0c7f]", text):
        return "te"
    if re.search(r"[\u0900-\u097f]", text):
        return "hi"
    low = text.lower()
    if any(w in low for w in ("paani", "naala", "sadak", "kachra", "bijli", "ghar mein", "nahi")):
        return "hi"
    if any(w in low for w in ("neellu", "drainage", "daggara", "intlo", "chetha", "roju")):
        return "te"
    return "en"


def _fallback_intake(text: str) -> dict:
    lang = _detect_language(text)
    low = text.lower()

    water_in_homes = any(
        w in low
        for w in (
            "in home", "into home", "in house", "into house", "entering home", "entering house",
            "inside home", "inside house", "ghar mein", "gharon mein", "ghar me",
            "ఇంట్లోకి", "ఇంట్లో", "ఇళ్లలోకి", "intlo", "intiloki",
            "घर में", "घरों में", "घर के अंदर",
        )
    )

    issue_type = None
    sewage_suspected = any(w in low for w in ("sewage", "sewer", "manhole", "మురుగు", "सीवर", "गंदा पानी"))
    if any(w in low for w in ("sewage", "drain", "drainage", "gutter", "manhole", "overflow", "naala", "nala", "డ్రైనేజీ", "మురుగు", "కాలువ", "सीवर", "नाली", "नाला", "गंदा पानी")):
        issue_type = "drain_overflow"
    elif any(w in low for w in ("water log", "waterlog", "flood", "standing water", "jalbharav", "నీరు", "నీళ్ళు", "neellu", "जलभराव", "पानी भर")) or water_in_homes:
        issue_type = "water_logging"
    elif any(w in low for w in ("streetlight", "street light", "lamp", "light pole", "dark road", "వీధి దీపం", "లైట్", "स्ट्रीट लाइट", "बत्ती", "खंभा")):
        issue_type = "streetlight"
    elif any(w in low for w in ("garbage", "trash", "waste", "dump", "kachra", "చెత్త", "chetha", "कचरा", "कूड़ा")):
        issue_type = "garbage"
    elif any(w in low for w in ("pothole", "road", "broken road", "sadak", "గుంత", "రోడ్డు", "गड्ढा", "सड़क")):
        issue_type = "road_damage"
    elif len(text.split()) >= 4:
        issue_type = "other"

    location_text = None
    loc_match = re.search(
        r"(?:at|near|in|opposite|beside|behind|pillar|ward|sector|colony|road)\s+([^\n,.!?]{3,60})",
        text,
        re.IGNORECASE,
    )
    if loc_match:
        location_text = loc_match.group(0).strip()
    else:
        lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
        if len(lines) >= 2 and len(lines[-1]) >= 3:
            location_text = lines[-1]

    duration_days = None
    dur_match = re.search(r"(\d+)\s*(?:days?|రోజులు|roju|दिन)", low)
    if dur_match:
        duration_days = int(dur_match.group(1))
    elif any(w in low for w in ("week", "వారం", "हफ्ता")):
        duration_days = 7
    elif any(w in low for w in ("today", "ఈరోజు", "आज")):
        duration_days = 1

    vulnerable = any(
        w in low
        for w in ("child", "kid", "elderly", "old", "senior", "disabled", "పిల్లలు", "వృద్ధులు", "बच्चे", "बुजुर्ग")
    )

    emergency = water_in_homes or any(w.lower() in low for w in _DANGER_WORDS)

    missing = []
    if not issue_type:
        missing.append("issue_type")
    if not location_text:
        missing.append("location_text")

    tpl = _REPLIES[lang]
    if not issue_type:
        reply = tpl["ask_issue"]
    elif not location_text:
        reply = tpl["ask_location"]
    else:
        reply = tpl["confirm"].format(
            issue=issue_type.replace("_", " "),
            location=location_text,
        )

    return IntakeOut(
        language=lang,
        issue_type=issue_type,
        location_text=location_text,
        duration_days=duration_days,
        water_in_homes=True if water_in_homes else None,
        sewage_suspected=sewage_suspected,
        vulnerable=vulnerable,
        emergency=emergency,
        missing_fields=missing,
        reply=reply,
    ).model_dump()


def run_intake(text: str) -> dict:
    llm_data = llm.call_json(SYSTEM, text, schema=IntakeOut, retries=1)
    if llm_data is not None:
        # Ensure deterministic emergency cue if water is in homes or danger word present
        low = text.lower()
        if llm_data.get("water_in_homes") or any(w.lower() in low for w in _DANGER_WORDS):
            llm_data["emergency"] = True
        if any(w in low for w in ("sewage", "sewer", "manhole", "మురుగు", "सीवर", "गंदा पानी")):
            llm_data["sewage_suspected"] = True
        return llm_data
    return _fallback_intake(text)
