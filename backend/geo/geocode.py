import json
import logging
import os
import threading
import time
import urllib.request
from datetime import datetime, timezone

logger = logging.getLogger("nagarvaani.geo.geocode")

_CACHE: dict[tuple[float, float], dict] = {}
_RATE_LOCK = threading.Lock()
_LAST_REQ_MONO = 0.0


def clear_cache():
    _CACHE.clear()


def _fetch_json(url: str, user_agent: str, timeout_s: float) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": user_agent, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout_s) as resp:
        return json.loads(resp.read().decode("utf-8"))


def reverse_geocode(lat: float, lng: float) -> dict | None:
    """Reverse geocode via Nominatim, respecting 1 req/sec limit and User-Agent policy."""
    key = (round(lat, 4), round(lng, 4))
    if key in _CACHE:
        return _CACHE[key]

    base_url = (os.getenv("NOMINATIM_BASE_URL") or "https://nominatim.openstreetmap.org").rstrip("/")
    user_agent = (
        os.getenv("NOMINATIM_USER_AGENT")
        or "NagarVaani-CivicApp/1.0 (civic-issue-reporting)"
    )
    timeout_s = float(os.getenv("GEO_TIMEOUT_S") or 5)
    url = f"{base_url}/reverse?format=jsonv2&lat={lat}&lon={lng}&zoom=18&addressdetails=1"

    for _ in range(2):  # initial + 1 retry
        try:
            with _RATE_LOCK:
                global _LAST_REQ_MONO
                elapsed = time.monotonic() - _LAST_REQ_MONO
                if elapsed < 1.0:
                    time.sleep(1.0 - elapsed)
                _LAST_REQ_MONO = time.monotonic()

            data = _fetch_json(url, user_agent, timeout_s)
            addr = data.get("address") or {}
            parts = [
                addr.get("road") or addr.get("neighbourhood") or addr.get("suburb"),
                addr.get("city_district") or addr.get("city") or addr.get("town"),
            ]
            short_addr = ", ".join(p for p in parts if p) or data.get("display_name")
            landmark = addr.get("amenity") or addr.get("building") or addr.get("neighbourhood")
            if not short_addr:
                return None

            result = {
                "address": short_addr,
                "landmark": landmark,
                "source": "OpenStreetMap Nominatim",
                "fetched_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            }
            _CACHE[key] = result
            return result
        except Exception as exc:
            logger.warning("Nominatim reverse geocode failed: %s", exc)
    return None
