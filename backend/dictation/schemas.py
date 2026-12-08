from typing import Literal
from pydantic import BaseModel, Field


class LowConfSpan(BaseModel):
    word: str
    start: int = 0
    end: int = 0
    alternatives: list[str] = Field(default_factory=list)


class NormalizedFields(BaseModel):
    duration_days: int | None = None
    numbers: list[str] = Field(default_factory=list)


class TranscriptSegment(BaseModel):
    segment_id: str = ""
    text: str = ""
    lang: Literal["te", "hi", "en", "mixed"] = "en"
    confidence: float = 0.9
    start_ms: int = 0
    end_ms: int = 0
    low_conf_spans: list[LowConfSpan] = Field(default_factory=list)
    normalized: NormalizedFields = Field(default_factory=NormalizedFields)


class TranscribeResponse(BaseModel):
    text: str
    segments: list[TranscriptSegment] = Field(default_factory=list)
    engine_used: str = "engine_c"


class ReportDraft(BaseModel):
    draft_id: str
    needs_clarification: bool = False
    clarification_question: str | None = None
    intake: dict
    triage: dict
    safety: dict
    complaint: dict
    location_context: dict | None = None
    transcript: str
    transcript_lang_mix: list[str] = Field(default_factory=list)
    engine_used: str = "engine_c"
    edited_after_dictation: bool = False
