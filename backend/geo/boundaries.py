import json
import logging
from pathlib import Path
from typing import Literal
from pydantic import BaseModel

try:
    from shapely.geometry import Point, shape
    from shapely.strtree import STRtree
    HAS_SHAPELY = True
except ImportError:
    HAS_SHAPELY = False

logger = logging.getLogger("nagarvaani.geo.boundaries")

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
DEFAULT_WARDS_PATH = DATA_DIR / "wards.geojson"


class BoundaryResult(BaseModel):
    ward_id: str | None = None
    ward_name: str | None = None
    zone: str | None = None
    circle: str | None = None
    authority_id: str = "unknown"
    boundary_version: str = "none"
    confidence: Literal["exact", "none"] = "none"


def _point_in_ring(lng: float, lat: float, ring: list) -> bool:
    inside = False
    n = len(ring)
    j = n - 1
    for i in range(n):
        xi, yi = ring[i][0], ring[i][1]
        xj, yj = ring[j][0], ring[j][1]
        if ((yi > lat) != (yj > lat)) and (
            lng < (xj - xi) * (lat - yi) / ((yj - yi) or 1e-12) + xi
        ):
            inside = not inside
        j = i
    return inside


def _point_in_geom(lng: float, lat: float, geom: dict) -> bool:
    gtype = geom.get("type")
    coords = geom.get("coordinates") or []
    if gtype == "Polygon":
        return bool(coords) and _point_in_ring(lng, lat, coords[0])
    if gtype == "MultiPolygon":
        return any(poly and _point_in_ring(lng, lat, poly[0]) for poly in coords)
    return False


class BoundaryIndex:
    def __init__(self, path: Path | None = None):
        self.path = path or DEFAULT_WARDS_PATH
        self.loaded = False
        self.boundary_version = "none"
        self.records: list[dict] = []
        self._geoms = []
        self._tree = None
        self._warned_missing = False
        self.load(self.path)

    def load(self, path: Path | None = None):
        target = path or self.path
        self.path = target
        self.records = []
        self._geoms = []
        self._tree = None
        self.loaded = False
        self.boundary_version = "none"

        if not target.exists():
            if not self._warned_missing:
                logger.warning("Boundary dataset not found at %s; using unknown fallback.", target)
                self._warned_missing = True
            return

        try:
            raw = json.loads(target.read_text(encoding="utf-8"))
            self.boundary_version = str(
                raw.get("version")
                or (raw.get("metadata") or {}).get("version")
                or target.name
            )
            for feat in raw.get("features") or []:
                props = feat.get("properties") or {}
                geom = feat.get("geometry")
                if not geom:
                    continue
                rec = {
                    "ward_id": str(props.get("ward_id") or props.get("WARD_NO") or props.get("id") or ""),
                    "ward_name": props.get("ward_name") or props.get("WARD_NAME") or props.get("name"),
                    "zone": props.get("zone") or props.get("ZONE"),
                    "circle": props.get("circle") or props.get("CIRCLE"),
                    "authority_id": props.get("authority_id") or "ghmc",
                    "raw_geom": geom,
                }
                if HAS_SHAPELY:
                    shp = shape(geom)
                    self._geoms.append(shp)
                self.records.append(rec)

            if HAS_SHAPELY and self._geoms:
                self._tree = STRtree(self._geoms)
            self.loaded = True
        except Exception as exc:
            logger.warning("Failed to load boundary dataset %s: %s", target, exc)

    def lookup(self, lat: float, lng: float) -> BoundaryResult:
        if not self.loaded or not self.records:
            return BoundaryResult(authority_id="unknown", boundary_version=self.boundary_version, confidence="none")

        if HAS_SHAPELY and self._tree is not None:
            pt = Point(lng, lat)
            for idx in self._tree.query(pt):
                if self._geoms[idx].covers(pt):
                    r = self.records[idx]
                    return BoundaryResult(
                        ward_id=r["ward_id"] or None,
                        ward_name=r["ward_name"],
                        zone=r["zone"],
                        circle=r["circle"],
                        authority_id=r["authority_id"],
                        boundary_version=self.boundary_version,
                        confidence="exact",
                    )
        else:
            for r in self.records:
                if _point_in_geom(lng, lat, r["raw_geom"]):
                    return BoundaryResult(
                        ward_id=r["ward_id"] or None,
                        ward_name=r["ward_name"],
                        zone=r["zone"],
                        circle=r["circle"],
                        authority_id=r["authority_id"],
                        boundary_version=self.boundary_version,
                        confidence="exact",
                    )

        return BoundaryResult(
            authority_id="unknown",
            boundary_version=self.boundary_version,
            confidence="none",
        )


_INDEX = BoundaryIndex()
BOUNDARY_VERSION = _INDEX.boundary_version


def reload_boundaries(path: Path | None = None):
    global BOUNDARY_VERSION
    _INDEX.load(path)
    BOUNDARY_VERSION = _INDEX.boundary_version


def get_boundary_status() -> dict:
    return {
        "loaded": _INDEX.loaded,
        "count": len(_INDEX.records),
        "boundary_version": _INDEX.boundary_version,
        "path": str(_INDEX.path),
    }


def lookup(lat: float, lng: float) -> BoundaryResult:
    return _INDEX.lookup(lat, lng)
