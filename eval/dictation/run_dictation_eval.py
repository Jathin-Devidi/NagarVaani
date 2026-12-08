"""Evaluation harness for NagarVaani Voice Dictation + Auto-Report."""
from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
BACKEND_DIR = ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from dictation.guard import check_segment_safety  # noqa: E402
from dictation.parser import normalize_text_numbers, transcribe_audio_bytes  # noqa: E402
from dictation_routes import FromDictationIn, report_from_dictation  # noqa: E402


def main() -> None:
    manifest_path = Path(__file__).resolve().parent / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    clips = manifest["clips"]

    audio_ran = 0
    report_ok = 0
    emergency_ok = 0
    emergency_total = 0

    for clip in clips:
        cid = clip["id"]
        audio_file = ROOT / clip["audio_path"]
        transcript = clip["reference_transcript"]

        if audio_file.exists():
            audio_ran += 1
            segs = transcribe_audio_bytes(audio_file.read_bytes(), "audio/wav", clip["lang"])
            hyp = " ".join(s.text for s in segs).strip()
            audio_status = f"transcribed ({len(hyp)} chars)"
        else:
            audio_status = "not run (missing wav)"

        nf = normalize_text_numbers(transcript)
        safety = check_segment_safety(transcript, clip["lang"])
        draft = asyncio.run(
            report_from_dictation(
                FromDictationIn(
                    transcript=transcript,
                    segment_langs=[clip["lang"]],
                    device_lang=clip["lang"],
                    engine_used="eval",
                    edited_after_dictation=False,
                )
            )
        )

        exp = clip["expected"]
        loc_text = (draft.get("intake") or {}).get("location_text") or ""
        loc_match = bool(exp["location"] and exp["location"].lower() in loc_text.lower())
        is_em = bool(safety) or bool((draft.get("safety") or {}).get("emergency"))
        em_match = is_em == bool(exp["emergency"])
        if exp["emergency"]:
            emergency_total += 1
            if em_match:
                emergency_ok += 1
        if loc_match and not draft.get("needs_clarification"):
            report_ok += 1

        print(
            f"[{cid}] lang={clip['lang']} audio={audio_status} "
            f"dur={nf.duration_days} loc_ok={loc_match} emergency_ok={em_match}"
        )

    print(
        f"\nSummary: {len(clips)} clips | audio_ran={audio_ran} | "
        f"report_loc_ok={report_ok}/{len(clips)} | emergency_ok={emergency_ok}/{emergency_total}"
    )


if __name__ == "__main__":
    main()
