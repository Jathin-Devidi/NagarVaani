import json
import os
import re
from pathlib import Path
from pydantic import BaseModel, Field

from google.genai import types
import llm
from geo import boundaries
from dictation.schemas import LowConfSpan, NormalizedFields, TranscriptSegment

LEXICON_PATH = Path(__file__).resolve().parent / "lexicon.json"
LEXICON = json.loads(LEXICON_PATH.read_text(encoding="utf-8"))

TRANSCRIBE_SYSTEM = """You are a verbatim multilingual speech-to-text transcriber for NagarVaani (Hyderabad civic reports).
Rules:
1. Transcribe EXACTLY what was said, verbatim, in the native script of the language spoken:
   - Telugu in Telugu script, Hindi in Devanagari, English in Latin script.
   - Preserve code-mixing: keep English words inside Telugu/Hindi speech in Latin script (e.g. drainage, streetlight, KPHB).
   - Do NOT translate, summarize, paraphrase, or fix grammar.
2. If there is only silence or unintelligible noise, return {"segments": []}. Never hallucinate speech.
3. For each segment return: segment_id, text, lang ("te"|"hi"|"en"|"mixed"), confidence (0-1),
   low_conf_spans ([{word, start, end, alternatives}]), and normalized ({duration_days, numbers}).
4. Never overwrite verbatim text with normalized numbers. Return JSON only."""

_TELUGU_DIGITS = str.maketrans("౦౧౨౩౪౫౬౭౮౯", "0123456789")
_DEVANAGARI_DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")

_DURATION_WORDS = {
    "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7,
    "ఒక": 1, "రెండు": 2, "మూడు": 3, "నాలుగు": 4, "ఐదు": 5,
    "एक": 1, "दो": 2, "तीन": 3, "चार": 4, "पांच": 5, "पाँच": 5,
}


class _ModelPayload(BaseModel):
    segments: list[TranscriptSegment] = Field(default_factory=list)


def normalize_text_numbers(text: str) -> NormalizedFields:
    ascii_text = text.translate(_TELUGU_DIGITS).translate(_DEVANAGARI_DIGITS)
    nums = re.findall(r"\d+", ascii_text)
    duration_days = None
    m = re.search(r"(\d+)\s*(?:days?|రోజులు|రోజు|दिन)", ascii_text, re.IGNORECASE)
    if m:
        duration_days = int(m.group(1))
    else:
        low = ascii_text.lower()
        for word, val in _DURATION_WORDS.items():
            if re.search(rf"(?:^|\s){re.escape(word)}\s*(?:days?|రోజులు|రోజు|दिन)", low):
                duration_days = val
                break
    return NormalizedFields(duration_days=duration_days, numbers=nums)


def detect_segment_lang(text: str) -> str:
    has_te = bool(re.search(r"[\u0c00-\u0c7f]", text))
    has_hi = bool(re.search(r"[\u0900-\u097f]", text))
    has_en = bool(re.search(r"[A-Za-z]{2,}", text))
    count = sum([has_te, has_hi, has_en])
    if count > 1:
        return "mixed"
    if has_te:
        return "te"
    if has_hi:
        return "hi"
    return "en"


def build_domain_context() -> str:
    wards = []
    bstat = boundaries.get_boundary_status()
    if bstat.get("loaded"):
        wards = [r["ward_name"] for r in boundaries._INDEX.records[:25] if r.get("ward_name")]
    ctx = {
        "terms": LEXICON.get("terms", {}),
        "localities": LEXICON.get("localities", []) + wards,
    }
    return json.dumps(ctx, ensure_ascii=False)


def parse_model_segments(raw: dict) -> list[TranscriptSegment]:
    validated = _ModelPayload.model_validate(raw)
    out = []
    for i, seg in enumerate(validated.segments, 1):
        txt = seg.text.strip()
        if not txt or re.fullmatch(r"[\[\(]?\s*(?:silence|noise|inaudible|music)\s*[\]\)]?", txt, re.IGNORECASE):
            continue
        seg.segment_id = seg.segment_id or f"seg-{i}"
        seg.normalized = normalize_text_numbers(txt)
        if not seg.lang:
            seg.lang = detect_segment_lang(txt)
        out.append(seg)
    return out


def transcribe_audio_bytes(audio_bytes: bytes, mime_type: str, lang_hint: str = "auto") -> list[TranscriptSegment]:
    """Transcribe recorded audio using Gemini audio understanding with structured JSON output."""
    if not audio_bytes:
        return []
    client = llm.get_client()
    if client is None:
        return []

    lang_note = {
        "te": "Telugu (తెలుగు script; keep English words in Latin script)",
        "hi": "Hindi (Devanagari script; keep English words in Latin script)",
        "en": "English (India)",
    }.get(lang_hint, "Auto-detect Telugu, Hindi, or English (native scripts; keep English loanwords in Latin)")

    model = (os.getenv("GEMINI_TRANSCRIBE_MODEL") or llm.MODEL).strip()
    prompt = (
        f"Language hint: {lang_hint} — {lang_note}\n"
        f"Domain vocabulary context (do not force-output): {build_domain_context()}\n"
        "Transcribe the audio verbatim following all rules."
    )
    try:
        resp = client.models.generate_content(
            model=model,
            contents=[
                types.Part.from_bytes(data=audio_bytes, mime_type=mime_type),
                prompt,
            ],
            config=types.GenerateContentConfig(
                system_instruction=TRANSCRIBE_SYSTEM,
                response_mime_type="application/json",
                response_schema=_ModelPayload,
            ),
        )
        parsed = json.loads(llm.strip_json_fences(resp.text))
        return parse_model_segments(parsed)
    except Exception:
        return []
