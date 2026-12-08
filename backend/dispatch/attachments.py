"""Sanitized civic photo upload, magic-byte validation, EXIF stripping, and optional vision."""
from __future__ import annotations

import hashlib
import hmac
import io
import json
import os
import time
import uuid
from pathlib import Path
from pydantic import BaseModel

import llm

_data_dir = os.getenv("DATA_DIR")
UPLOAD_ROOT = Path(
    os.getenv("NAGARVAANI_UPLOAD_ROOT")
    or (str(Path(_data_dir) / "uploads") if _data_dir else str(Path(__file__).resolve().parent.parent / "data" / "uploads"))
)
MAX_FILES_PER_CASE = 3
MAX_FILE_BYTES = 5 * 1024 * 1024
MAX_VIDEO_BYTES = 25 * 1024 * 1024
DEFAULT_EMAIL_SIZE_LIMIT_MB = 8
DEFAULT_RETENTION_DAYS = 90


class VisualObsOut(BaseModel):
    visual_observations: list[str] = []
    people_detected: bool = False
    matches_claim: bool = True
    estimated_severity: str = "medium"
    redaction_note: str = ""


def detect_media_type(data: bytes) -> tuple[str, str] | None:
    """Validate image or video format strictly by magic bytes. Returns (kind, fmt)."""
    if not data or len(data) < 12:
        return None
    if data.startswith(b"\xff\xd8\xff"):
        return ("image", "jpeg")
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return ("image", "png")
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return ("image", "webp")
    if data[4:8] == b"ftyp":
        brand = data[8:12]
        if brand in (b"heic", b"heix", b"hevc", b"mif1"):
            return ("image", "heic")
        if brand in (b"isom", b"mp41", b"mp42", b"avc1", b"qt  ", b"M4V "):
            return ("video", "mov" if brand == b"qt  " else "mp4")
    if data.startswith(b"\x1a\x45\xdf\xa3"):
        return ("video", "webm")
    return None


def detect_image_type(data: bytes) -> str | None:
    res = detect_media_type(data)
    return res[1] if res and res[0] == "image" else None


def _strip_jpeg_exif_bytes(raw: bytes) -> bytes:
    """Pure-Python JPEG EXIF/APP segment stripper when Pillow is unavailable."""
    if not raw.startswith(b"\xff\xd8"):
        return raw
    out = bytearray(b"\xff\xd8")
    i = 2
    n = len(raw)
    while i + 1 < n:
        if raw[i] != 0xFF:
            out.extend(raw[i:])
            break
        marker = raw[i + 1]
        if marker == 0xDA:  # Start of Scan -> copy rest verbatim
            out.extend(raw[i:])
            break
        if marker in (0xD8, 0xD9) or (0xD0 <= marker <= 0xD7):
            out.extend(raw[i : i + 2])
            i += 2
            continue
        if i + 3 >= n:
            break
        seg_len = int.from_bytes(raw[i + 2 : i + 4], "big")
        # Drop APP1 (0xE1 EXIF/XMP) and APP2..APP15 metadata segments
        if 0xE1 <= marker <= 0xEF:
            i += 2 + seg_len
        else:
            out.extend(raw[i : i + 2 + seg_len])
            i += 2 + seg_len
    return bytes(out)


def strip_exif_and_convert(data: bytes, fmt: str) -> tuple[bytes, dict | None]:
    """Strip EXIF/GPS metadata and return (sanitized_bytes, optional_suggested_coords)."""
    suggested_coords = None
    try:
        from PIL import Image, ExifTags  # type: ignore

        img = Image.open(io.BytesIO(data))
        exif = img.getexif() if hasattr(img, "getexif") else None
        if exif:
            gps_tag = next((k for k, v in ExifTags.TAGS.items() if v == "GPSInfo"), None)
            if gps_tag and gps_tag in exif:
                gps = exif.get_ifd(gps_tag) if hasattr(exif, "get_ifd") else exif[gps_tag]
                if isinstance(gps, dict) and 2 in gps and 4 in gps:
                    def _to_deg(vals):
                        d, m, s = [float(v) for v in vals]
                        return d + m / 60.0 + s / 3600.0
                    lat = _to_deg(gps[2])
                    lng = _to_deg(gps[4])
                    if gps.get(1) == "S":
                        lat = -lat
                    if gps.get(3) == "W":
                        lng = -lng
                    suggested_coords = {"lat": round(lat, 6), "lng": round(lng, 6)}

        rgb = img.convert("RGB")
        out_buf = io.BytesIO()
        rgb.save(out_buf, format="JPEG", quality=88)
        return out_buf.getvalue(), suggested_coords
    except Exception:
        if fmt == "jpeg":
            return _strip_jpeg_exif_bytes(data), suggested_coords
        return data, suggested_coords


def analyze_photo_bytes(data: bytes, mime_type: str = "image/jpeg", claimed_issue: str = "") -> dict:
    """Optional Gemini vision proof verification without identifying people."""
    if llm.get_client() is None:
        return {
            "visual_observations": [],
            "people_detected": False,
            "matches_claim": True,
            "estimated_severity": "medium",
            "redaction_note": "",
        }
    try:
        from google.genai import types

        resp = llm.get_client().models.generate_content(
            model=llm.MODEL,
            contents=[
                types.Part.from_bytes(data=data, mime_type=mime_type),
                (
                    f"Claimed civic issue: {claimed_issue or 'unspecified'}. "
                    "Describe only the visible civic infrastructure issue in 1-3 short phrases "
                    "(e.g., 'water pooled across road', 'overflowing manhole'). "
                    "Verify if the photo matches the claimed issue (matches_claim), estimate severity (low/medium/high/urgent), "
                    "and set people_detected=true if any person's face or vehicle license plate is clearly identifiable "
                    "(with redaction_note explaining what should be blurred). Never identify individuals. "
                    "Return JSON matching the schema."
                ),
            ],
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=VisualObsOut,
            ),
        )
        parsed = json.loads(llm.strip_json_fences(resp.text))
        return VisualObsOut.model_validate(parsed).model_dump()
    except Exception:
        return {
            "visual_observations": [],
            "people_detected": False,
            "matches_claim": True,
            "estimated_severity": "medium",
            "redaction_note": "",
        }


def save_case_attachment(case_id: str, filename: str, raw_bytes: bytes) -> dict:
    detected = detect_media_type(raw_bytes)
    if not detected:
        raise ValueError("Unsupported or invalid media file (allowed: JPEG, PNG, WEBP, HEIC, MP4, WEBM, MOV).")
    kind, fmt = detected
    limit = MAX_VIDEO_BYTES if kind == "video" else MAX_FILE_BYTES
    if len(raw_bytes) > limit:
        raise ValueError(f"File exceeds {limit // (1024 * 1024)} MB per-{kind} limit.")

    if kind == "image":
        sanitized, suggested_coords = strip_exif_and_convert(raw_bytes, fmt)
        vision = analyze_photo_bytes(sanitized, "image/jpeg" if fmt in ("jpeg", "heic") else f"image/{fmt}")
        out_name = f"{uuid.uuid4().hex[:8]}.jpg" if fmt in ("jpeg", "heic") else f"{uuid.uuid4().hex[:8]}.{fmt}"
    else:
        sanitized = raw_bytes
        suggested_coords = None
        vision = {
            "visual_observations": ["Video evidence attached"],
            "people_detected": False,
            "matches_claim": True,
            "estimated_severity": "medium",
            "redaction_note": "",
        }
        out_name = f"{uuid.uuid4().hex[:8]}.{fmt}"

    case_dir = UPLOAD_ROOT / case_id
    case_dir.mkdir(parents=True, exist_ok=True)
    existing = list(case_dir.glob("*"))
    if len(existing) >= MAX_FILES_PER_CASE:
        raise ValueError(f"Maximum {MAX_FILES_PER_CASE} media files allowed per case.")

    out_path = case_dir / out_name
    out_path.write_bytes(sanitized)

    return {
        "filename": out_name,
        "original_name": filename,
        "path": str(out_path),
        "url": f"/uploads/{case_id}/{out_name}",
        "size_bytes": len(sanitized),
        "kind": kind,
        "format": fmt,
        "suggested_coords": suggested_coords,
        "visual_observations": vision["visual_observations"],
        "people_detected": vision["people_detected"],
    }


def build_signed_attachment_link(case_id: str, expires_in_s: int = 86400) -> str:
    secret = (os.getenv("AUTH_SECRET") or "nagarvaani-attach-secret").encode("utf-8")
    exp = int(time.time()) + expires_in_s
    sig = hmac.new(secret, f"{case_id}:{exp}".encode("utf-8"), hashlib.sha256).hexdigest()[:16]
    base = os.getenv("APP_BASE_URL", "http://localhost:8000")
    return f"{base}/cases/{case_id}/attachments?exp={exp}&sig={sig}"


def check_attachments_size_limit(attachments: list[dict]) -> tuple[list[dict], str | None]:
    limit_mb = int(os.getenv("EMAIL_SIZE_LIMIT_MB") or DEFAULT_EMAIL_SIZE_LIMIT_MB)
    total = sum(a.get("size_bytes", 0) for a in attachments)
    if total > limit_mb * 1024 * 1024 and attachments:
        case_id = Path(attachments[0]["path"]).parent.name
        return [], build_signed_attachment_link(case_id)
    return attachments, None
