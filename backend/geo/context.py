import asyncio
import os
import re
from typing import Literal
from pydantic import BaseModel, Field

from geo import boundaries, geocode, risk_layers, weather

SourceStatus = Literal["ok", "skipped", "failed"]


def extract_ward_fallback(nominatim_display_name: str) -> tuple[str | None, str | None, str | None]:
    """Extract (ward_id, ward_name, zone) from Nominatim display_name when polygon misses."""
    if not nominatim_display_name:
        return None, None, None
    ward_match = re.search(r"Ward\s+(\d+)\s+([^,]+)", nominatim_display_name, re.IGNORECASE)
    zone_match = re.search(
        r"(Greater Hyderabad Municipal Corporation\s+[^,]+|[^,]+Zone)",
        nominatim_display_name,
        re.IGNORECASE,
    )
    ward_id = ward_match.group(1).strip() if ward_match else None
    ward_name = ward_match.group(2).strip() if ward_match else None
    zone = (
        zone_match.group(1).replace("Greater Hyderabad Municipal Corporation", "").strip()
        if zone_match
        else None
    )
    return ward_id, ward_name, zone


class LocationContext(BaseModel):
    lat: float
    lng: float
    boundary: boundaries.BoundaryResult
    address: str | None = None
    landmark: str | None = None
    weather: dict | None = None
    flood_point: dict | None = None
    sources: dict[str, SourceStatus] = Field(default_factory=dict)


async def _run_with_timeout(fn, *args, timeout_s: float):
    return await asyncio.wait_for(asyncio.to_thread(fn, *args), timeout=timeout_s)


async def build_context(lat: float, lng: float, issue_type: str | None = None) -> LocationContext:
    timeout_s = float(os.getenv("GEO_TIMEOUT_S") or 5) + 1.0

    async def _boundary_task():
        try:
            res = await _run_with_timeout(boundaries.lookup, lat, lng, timeout_s=timeout_s)
            status: SourceStatus = "ok" if res.confidence == "exact" else "skipped"
            return res, status
        except Exception:
            return boundaries.BoundaryResult(), "failed"

    async def _geocode_task():
        try:
            res = await _run_with_timeout(geocode.reverse_geocode, lat, lng, timeout_s=timeout_s)
            return res, ("ok" if res else "failed")
        except Exception:
            return None, "failed"

    async def _weather_task():
        try:
            res = await _run_with_timeout(weather.get_rainfall, lat, lng, timeout_s=timeout_s)
            return res, ("ok" if res else "failed")
        except Exception:
            return None, "failed"

    async def _flood_task():
        try:
            if not risk_layers.get_risk_status()["flood_points_loaded"]:
                return None, "skipped"
            res = await _run_with_timeout(risk_layers.nearest_flood_point, lat, lng, timeout_s=timeout_s)
            return res, "ok"
        except Exception:
            return None, "failed"

    (b_res, b_stat), (g_res, g_stat), (w_res, w_stat), (f_res, f_stat) = await asyncio.gather(
        _boundary_task(),
        _geocode_task(),
        _weather_task(),
        _flood_task(),
    )

    if (b_res.authority_id == "unknown" or not b_res.ward_name) and g_res and g_res.get("address"):
        addr = g_res["address"]
        w_id, w_name, z_name = extract_ward_fallback(addr)
        if w_name or "ghmc" in addr.lower() or "hyderabad" in addr.lower():
            b_res = boundaries.BoundaryResult(
                ward_id=w_id or b_res.ward_id,
                ward_name=w_name or b_res.ward_name or "Hyderabad",
                zone=z_name or b_res.zone or "Serilingampally",
                circle=z_name or b_res.circle or "Serilingampally",
                authority_id="ghmc",
                boundary_version=b_res.boundary_version if b_res.boundary_version != "none" else "nominatim-ghmc-fallback",
                confidence="exact" if w_name else b_res.confidence,
            )
            b_stat = "ok"

    return LocationContext(
        lat=lat,
        lng=lng,
        boundary=b_res,
        address=g_res.get("address") if g_res else None,
        landmark=g_res.get("landmark") if g_res else None,
        weather=w_res,
        flood_point=f_res,
        sources={
            "boundaries": b_stat,
            "geocode": g_stat,
            "weather": w_stat,
            "flood_layer": f_stat,
        },
    )


def build_context_sync(lat: float, lng: float, issue_type: str | None = None) -> LocationContext:
    try:
        asyncio.get_running_loop()
        # Fallback if already inside an active event loop
        return LocationContext(
            lat=lat,
            lng=lng,
            boundary=boundaries.lookup(lat, lng),
            weather=weather.get_rainfall(lat, lng),
            flood_point=risk_layers.nearest_flood_point(lat, lng),
            sources={"boundaries": "ok", "geocode": "skipped", "weather": "ok", "flood_layer": "ok"},
        )
    except RuntimeError:
        return asyncio.run(build_context(lat, lng, issue_type))
