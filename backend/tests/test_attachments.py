"""Tests for civic photo validation, EXIF stripping, and size limits (Phase 4)."""
from __future__ import annotations

import sys
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from dispatch import attachments


def test_magic_bytes_validation_and_exif_strip(tmp_path, monkeypatch):
    monkeypatch.setattr(attachments, "UPLOAD_ROOT", tmp_path)

    # Reject non-image disguised as .jpg
    with pytest.raises(ValueError, match="Unsupported"):
        attachments.save_case_attachment("C-ATT1", "fake.jpg", b"not-an-image-at-all")

    # Reject >5MB
    oversize_jpg = b"\xff\xd8\xff\xe0" + b"\x00" * (5 * 1024 * 1024 + 10)
    with pytest.raises(ValueError, match="5 MB"):
        attachments.save_case_attachment("C-ATT1", "big.jpg", oversize_jpg)

    # Valid JPEG with fake APP1 EXIF segment -> EXIF stripped
    fake_exif = b"\xff\xe1\x00\x08EXIF\x00\x00"
    valid_jpg = b"\xff\xd8" + fake_exif + b"\xff\xda\x00\x04\x00\x00\xff\xd9"
    saved = attachments.save_case_attachment("C-ATT1", "pothole.jpg", valid_jpg)
    assert saved["size_bytes"] > 0
    stored_bytes = Path(saved["path"]).read_bytes()
    assert b"EXIF" not in stored_bytes


def test_oversized_total_attachments_falls_back_to_signed_link():
    atts = [{"path": "/tmp/C-BIG1/a.jpg", "size_bytes": 9 * 1024 * 1024}]
    kept, link = attachments.check_attachments_size_limit(atts)
    assert kept == []
    assert link and "C-BIG1" in link and "sig=" in link
