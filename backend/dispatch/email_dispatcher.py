"""EmailDispatcher integrating RecipientPlan and the email_outbox worker."""
from __future__ import annotations

import os

from dispatch.base import Dispatcher, DispatchResult
from dispatch.outbox import get_email_mode, queue_email, flush_outbox
from dispatch.recipients import resolve_recipients


class EmailDispatcher(Dispatcher):
    name = "email"

    def available(self) -> bool:
        return True

    def send(self, case: dict, complaint: dict) -> DispatchResult:
        mode = get_email_mode()
        case_id = case.get("id") or complaint.get("reference") or "C-DRAFT"
        plan = resolve_recipients(case, mode=mode)
        primary_dicts = [r.model_dump() for r in plan.primary]
        cc_dicts = [r.model_dump() for r in plan.cc]

        if not primary_dicts and mode == "live":
            return DispatchResult(
                ok=False,
                channel=self.name,
                detail="No verified municipal recipient available for live sending.",
                dry_run=False,
                error="needs_verified_recipient",
            )

        queued = queue_email(
            case_id=case_id,
            kind="initial",
            recipients=primary_dicts,
            cc=cc_dicts,
            subject=complaint.get("subject", "NagarVaani Civic Complaint"),
            body_text=complaint.get("body", ""),
            attachments=case.get("attachments") or [],
            cluster_id=case.get("cluster_id") or case_id,
            mode_override=mode,
        )

        if mode == "dry_run":
            flush_outbox(case_id=case_id)
            dest = ", ".join(queued.get("recipients") or []) or "dry-run-outbox@nagarvaani.local"
            return DispatchResult(
                ok=True,
                channel=self.name,
                detail=f"Dry-run email stored in outbox for {dest}",
                dry_run=True,
                error=None,
            )

        if queued.get("status") == "blocked":
            return DispatchResult(
                ok=False,
                channel=self.name,
                detail=queued.get("last_error") or "Email blocked by mode guard.",
                dry_run=False,
                error=queued.get("last_error"),
            )

        return DispatchResult(
            ok=True,
            channel=self.name,
            detail=f"Email queued ({mode}) for {', '.join(queued.get('recipients') or ['sandbox'])}",
            dry_run=(mode != "live"),
            error=None,
        )
