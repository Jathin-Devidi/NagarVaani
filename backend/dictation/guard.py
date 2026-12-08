import os
import re
import time
from collections import defaultdict

from agents.safety import run_safety

# Configurable limits
MAX_RECORDING_SECONDS = int(os.getenv("DICTATION_MAX_SECONDS") or 180)
SILENCE_STOP_SECONDS = int(os.getenv("DICTATION_SILENCE_STOP_S") or 8)
MAX_AUDIO_BYTES = int(os.getenv("DICTATION_MAX_AUDIO_BYTES") or (10 * 1024 * 1024))
RATE_LIMIT_PER_IP_PER_DAY = int(os.getenv("DICTATION_RATE_LIMIT_PER_IP_PER_DAY") or 60)

_IP_HITS: dict[str, list[float]] = defaultdict(list)

_PHONE_RE = re.compile(r"(?<!\d)(?:\+91[\s-]?)?[6-9]\d{9}(?!\d)")
_AADHAAR_RE = re.compile(r"(?<!\d)\d{4}[\s-]?\d{4}[\s-]?\d{4}(?!\d)")
_EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")


def redact_pii(text: str) -> str:
    """Redact phone numbers, 12-digit Aadhaar-like numbers, and emails."""
    if not text:
        return ""
    out = _EMAIL_RE.sub("[REDACTED_EMAIL]", text)
    out = _AADHAAR_RE.sub("[REDACTED_ID]", out)
    out = _PHONE_RE.sub("[REDACTED_PHONE]", out)
    return out


def check_rate_limit(ip: str) -> bool:
    """Return True if request is allowed under per-IP daily limit."""
    now = time.time()
    cutoff = now - 86400
    hits = [t for t in _IP_HITS[ip] if t >= cutoff]
    if len(hits) >= RATE_LIMIT_PER_IP_PER_DAY:
        _IP_HITS[ip] = hits
        return False
    hits.append(now)
    _IP_HITS[ip] = hits
    return True


def reset_rate_limits():
    _IP_HITS.clear()


def check_segment_safety(text: str, lang: str = "en") -> dict | None:
    """Run deterministic safety rules on a final segment; return safety event payload if emergency."""
    if not text or not text.strip():
        return None
    norm_lang = lang if lang in ("en", "te", "hi") else "en"
    res = run_safety({"language": norm_lang, "text": text, "emergency": False})
    if res.get("emergency"):
        return {
            "type": "safety",
            "emergency": True,
            "message": (res.get("messages") or ["Emergency detected. Call 112."])[0],
            "href": (res.get("emergency_action") or {}).get("href", "tel:112"),
        }
    return None
