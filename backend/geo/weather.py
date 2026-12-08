import json
import logging
import os
import time
import urllib.request
from datetime import datetime, timezone

logger = logging.getLogger("nagarvaani.geo.weather")

# Tunable rainfall thresholds (mm over 24h)
HEAVY_RAIN_MM = 30.0
MODERATE_RAIN_MM = 10.0

CACHE_TTL_S = 15 * 60
_CACHE: dict[tuple[float, float], tuple[float, dict]] = {}


def clear_cache():
    _CACHE.clear()


def _fetch_json(url: str, timeout_s: float) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": "NagarVaani/1.0"})
    with urllib.request.urlopen(req, timeout=timeout_s) as resp:
        return json.loads(resp.read().decode("utf-8"))


def get_rainfall(lat: float, lng: float) -> dict | None:
    """Fetch past-24h and next-24h precipitation from Open-Meteo (free, no API key)."""
    key = (round(lat, 2), round(lng, 2))
    now_mono = time.monotonic()
    cached = _CACHE.get(key)
    if cached and (now_mono - cached[0]) < CACHE_TTL_S:
        return cached[1]

    base_url = (os.getenv("WEATHER_BASE_URL") or "https://api.open-meteo.com/v1/forecast").rstrip("/")
    timeout_s = float(os.getenv("GEO_TIMEOUT_S") or 5)
    url = (
        f"{base_url}?latitude={lat}&longitude={lng}"
        "&hourly=precipitation&past_days=1&forecast_days=1&timezone=UTC"
    )

    last_err = None
    for _ in range(2):  # initial attempt + 1 retry
        try:
            data = _fetch_json(url, timeout_s)
            hourly = data.get("hourly") or {}
            precip = [float(x or 0.0) for x in (hourly.get("precipitation") or [])]
            if not precip:
                return None

            mid = len(precip) // 2
            past_24 = round(sum(precip[:mid]), 1) if mid > 0 else 0.0
            next_24 = round(sum(precip[mid:]), 1)
            result = {
                "rain_last_24h_mm": past_24,
                "rain_next_24h_mm": next_24,
                "source": "Open-Meteo",
                "fetched_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            }
            _CACHE[key] = (now_mono, result)
            return result
        except Exception as exc:
            last_err = exc
    logger.warning("Open-Meteo fetch failed: %s", last_err)
    return None
