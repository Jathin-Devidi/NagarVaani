"""Deterministic municipal recipient resolution from backend/data/recipients.json."""
from __future__ import annotations

import json
import os
from pathlib import Path
from pydantic import BaseModel, Field

from geo import boundaries

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
RECIPIENTS_PATH = DATA_DIR / "recipients.json"
ROUTING_RULES_PATH = DATA_DIR / "routing_rules.json"


class RecipientEntry(BaseModel):
    authority_id: str
    office_name: str
    role: str
    email: str
    zone: str = ""
    circle: str = ""
    source_url: str = ""
    retrieved_on: str = ""
    verified: bool = False
    verified_by: str = ""


class RecipientPlan(BaseModel):
    primary: list[RecipientEntry] = Field(default_factory=list)
    cc: list[RecipientEntry] = Field(default_factory=list)
    escalation_chain: list[RecipientEntry] = Field(default_factory=list)
    notes: list[str] = Field(default_factory=list)
    needs_verified_recipient: bool = False
    urgent: bool = False
    boundary_version: str = "none"


def load_recipients(path: Path | None = None) -> list[RecipientEntry]:
    p = path or RECIPIENTS_PATH
    raw = json.loads(p.read_text(encoding="utf-8"))
    return [RecipientEntry(**r) for r in raw.get("recipients", [])]


def load_routing_rules(path: Path | None = None) -> dict:
    p = path or ROUTING_RULES_PATH
    return json.loads(p.read_text(encoding="utf-8"))


def _match_zone(entry_zone: str, case_zone: str) -> bool:
    if not entry_zone:
        return True
    if not case_zone:
        return False
    ez = entry_zone.lower().strip()
    cz = case_zone.lower().strip()
    return ez in cz or cz in ez


def _match_circle(entry_circle: str, case_circle: str) -> bool:
    if not entry_circle:
        return True
    if not case_circle:
        return False
    ec = entry_circle.lower().strip()
    cc = case_circle.lower().strip()
    return ec in cc or cc in ec


def _find_by_role(
    entries: list[RecipientEntry],
    role: str,
    authority_id: str,
    zone: str,
    circle: str,
    require_verified: bool,
) -> list[RecipientEntry]:
    matched = []
    for e in entries:
        if require_verified and not e.verified:
            continue
        if role == "hmwssb":
            if e.role == "hmwssb" or e.authority_id == "hmwssb":
                matched.append(e)
            continue
        if e.authority_id != authority_id or e.role != role:
            continue
        if role == "zone" and not _match_zone(e.zone, zone):
            continue
        if role == "circle" and not _match_circle(e.circle, circle):
            continue
        matched.append(e)
    return matched


def resolve_recipients(
    case: dict,
    mode: str | None = None,
    recipients_list: list[RecipientEntry] | None = None,
    rules: dict | None = None,
) -> RecipientPlan:
    """Resolve municipal recipients strictly from recipients.json & routing_rules.json."""
    active_mode = (mode or os.getenv("EMAIL_MODE") or "dry_run").strip().lower()
    require_verified = active_mode == "live"
    entries = recipients_list if recipients_list is not None else load_recipients()
    cfg = rules if rules is not None else load_routing_rules()

    bstat = boundaries.get_boundary_status()
    b_version = case.get("boundary_version") or bstat.get("boundary_version") or "none"
    authority_id = (case.get("authority_id") or "ghmc").strip().lower()
    zone = (case.get("zone") or "").strip()
    circle = (case.get("circle") or case.get("ward_name") or "").strip()
    issue_type = (case.get("issue_type") or "other").strip().lower()
    sewage_suspected = bool(case.get("sewage_suspected"))
    water_in_homes = bool(case.get("water_in_homes"))
    emergency = bool(case.get("emergency")) or case.get("severity") == "urgent"

    notes: list[str] = []
    if authority_id == "unknown":
        notes.append("Unknown municipal authority for this location; use the official hand-off package.")
        return RecipientPlan(
            notes=notes,
            needs_verified_recipient=True,
            urgent=emergency or water_in_homes,
            boundary_version=b_version,
        )

    route = (cfg.get("issue_routing") or {}).get(issue_type) or (cfg.get("issue_routing") or {}).get("other", {})
    primary_roles = list(route.get("primary") or ["circle"])
    cc_roles = list(route.get("cc") or ["zone"])

    if (water_in_homes or emergency) and "zone" not in primary_roles:
        primary_roles.append("zone")
        cc_roles = [r for r in cc_roles if r != "zone"]

    primary: list[RecipientEntry] = []
    seen_emails: set[str] = set()

    for role in primary_roles:
        for e in _find_by_role(entries, role, authority_id, zone, circle, require_verified):
            if e.email not in seen_emails:
                primary.append(e)
                seen_emails.add(e.email)

    if route.get("add_hmwssb_on_sewage") and (sewage_suspected or "sewage" in (case.get("original_text") or "").lower()):
        for e in _find_by_role(entries, "hmwssb", "hmwssb", zone, circle, require_verified):
            if e.email not in seen_emails:
                primary.append(e)
                seen_emails.add(e.email)

    # If no circle entry matched (e.g. circles not yet fetched/verified), fall back to nearest verified higher office (zone)
    if not primary:
        for role in ("zone", "commissioner"):
            found = _find_by_role(entries, role, authority_id, zone, circle, require_verified)
            if found:
                for e in found:
                    if e.email not in seen_emails:
                        primary.append(e)
                        seen_emails.add(e.email)
                notes.append(f"Circle office not available; routed to nearest {role} office.")
                break

    cc: list[RecipientEntry] = []
    for role in cc_roles:
        for e in _find_by_role(entries, role, authority_id, zone, circle, require_verified):
            if e.email not in seen_emails:
                cc.append(e)
                seen_emails.add(e.email)

    escalation_chain: list[RecipientEntry] = []
    esc_seen: set[str] = set()
    for role in cfg.get("escalation_chain") or ["circle", "zone", "commissioner", "mayor"]:
        for e in _find_by_role(entries, role, authority_id, zone, circle, require_verified):
            if e.email not in esc_seen:
                escalation_chain.append(e)
                esc_seen.add(e.email)

    needs_verified = len(primary) == 0
    if needs_verified:
        notes.append(
            "No verified recipient exists for this area in the active directory. "
            "Use the hand-off package or verify recipients in backend/data/recipients.json."
        )

    return RecipientPlan(
        primary=primary,
        cc=cc,
        escalation_chain=escalation_chain,
        notes=notes,
        needs_verified_recipient=needs_verified,
        urgent=emergency or water_in_homes,
        boundary_version=b_version,
    )
