import json
import logging
import math
import os
from pathlib import Path

logger = logging.getLogger("nagarvaani.geo.risk_layers")

FLOOD_RADIUS_M = 300
WATERBODY_RADIUS_M = 250
SEWER_RADIUS_M = 150

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
FLOOD_PATH = DATA_DIR / "flood_points.geojson"
WATERBODY_PATH = DATA_DIR / "water_bodies.geojson"
SEWER_PATH = DATA_DIR / "sewer_lines.geojson"


def haversine_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371000
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = p2 - p1
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


class RiskLayerStore:
    def __init__(self):
        self._warned: set[str] = set()
        self.flood_points: list[dict] = []
        self.flood_geojson: dict = {"type": "FeatureCollection", "features": []}
        self.load()

    def load(self, flood_path: Path | None = None):
        target = flood_path or FLOOD_PATH
        self.flood_points = []
        self.flood_geojson = {"type": "FeatureCollection", "features": []}
        if not target.exists():
            if "flood" not in self._warned:
                logger.warning("Flood points file not found at %s; skipping flood layer.", target)
                self._warned.add("flood")
            return
        try:
            raw = json.loads(target.read_text(encoding="utf-8"))
            self.flood_geojson = raw
            for feat in raw.get("features") or []:
                geom = feat.get("geometry") or {}
                if geom.get("type") != "Point":
                    continue
                coords = geom.get("coordinates") or []
                if len(coords) < 2:
                    continue
                props = feat.get("properties") or {}
                self.flood_points.append({
                    "lng": float(coords[0]),
                    "lat": float(coords[1]),
                    "name": props.get("name") or props.get("location") or "Known flood point",
                    "source": props.get("source") or "Reference flood dataset",
                })
        except Exception as exc:
            logger.warning("Failed to load flood points %s: %s", target, exc)


_STORE = RiskLayerStore()


def reload_risk_layers(flood_path: Path | None = None):
    _STORE.load(flood_path)


def get_flood_geojson() -> dict:
    return _STORE.flood_geojson


def get_risk_status() -> dict:
    return {
        "flood_points_loaded": len(_STORE.flood_points) > 0,
        "flood_points_count": len(_STORE.flood_points),
        "feature_waterbodies": os.getenv("FEATURE_WATERBODIES", "false").lower() == "true",
        "feature_sewer": os.getenv("FEATURE_SEWER", "false").lower() == "true",
    }


def nearest_flood_point(lat: float, lng: float, radius_m: float = FLOOD_RADIUS_M) -> dict | None:
    if not _STORE.flood_points:
        return None
    best = None
    best_dist = float("inf")
    for pt in _STORE.flood_points:
        d = haversine_m(lat, lng, pt["lat"], pt["lng"])
        if d <= radius_m and d < best_dist:
            best_dist = d
            best = {
                "distance_m": round(d, 1),
                "name": pt["name"],
                "source": pt["source"],
            }
    return best
