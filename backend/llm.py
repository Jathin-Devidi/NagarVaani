import json
import logging
import os
import re
from typing import Type, TypeVar

from dotenv import load_dotenv
from google import genai
from google.genai import types
from pydantic import BaseModel

load_dotenv()

logger = logging.getLogger("nagarvaani.llm")
MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
T = TypeVar("T", bound=BaseModel)


def get_client():
    """Return a configured Gemini client when GEMINI_API_KEY is set, else None."""
    api_key = (os.getenv("GEMINI_API_KEY") or "").strip()
    if not api_key:
        return None
    try:
        return genai.Client(api_key=api_key)
    except Exception as exc:
        logger.warning("Failed to initialize Gemini client: %s", exc)
        return None


def strip_json_fences(raw: str) -> str:
    cleaned = (raw or "").strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    return cleaned


def call_json(
    system_instruction: str,
    user_content: str,
    schema: Type[T] | None = None,
    retries: int = 1,
) -> dict | None:
    """Call Gemini in JSON mode with 1 retry and optional Pydantic validation."""
    client = get_client()
    if client is None:
        return None

    config_kwargs = {
        "system_instruction": system_instruction,
        "response_mime_type": "application/json",
    }
    if schema is not None:
        config_kwargs["response_schema"] = schema

    for attempt in range(retries + 1):
        try:
            response = client.models.generate_content(
                model=MODEL,
                contents=user_content,
                config=types.GenerateContentConfig(**config_kwargs),
            )
            parsed = json.loads(strip_json_fences(response.text))
            if schema is not None:
                validated = schema.model_validate(parsed)
                return validated.model_dump()
            if isinstance(parsed, dict):
                return parsed
        except Exception as exc:
            logger.warning("Gemini JSON call failed (attempt %d): %s", attempt + 1, exc)
    return None
