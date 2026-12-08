from dispatch.base import DispatchResult
from dispatch.email_dispatcher import EmailDispatcher
from dispatch.handoff_dispatcher import HandoffDispatcher
from dispatch.ghmc_igs_stub import GHMCIGSStubDispatcher

_ADAPTERS = {
    "email": EmailDispatcher(),
    "handoff": HandoffDispatcher(),
    "ghmc_igs": GHMCIGSStubDispatcher(),
}


def dispatch_all(case: dict, complaint: dict, channels: list[str] | None = None) -> list[DispatchResult]:
    selected = channels or ["email", "handoff"]
    results: list[DispatchResult] = []
    for ch in selected:
        adapter = _ADAPTERS.get(ch)
        if not adapter:
            continue
        if not adapter.available():
            results.append(
                DispatchResult(
                    ok=False,
                    channel=ch,
                    detail=f"Adapter '{ch}' is unavailable.",
                    error="Not configured",
                )
            )
            continue
        try:
            results.append(adapter.send(case, complaint))
        except Exception as exc:
            results.append(
                DispatchResult(
                    ok=False,
                    channel=ch,
                    detail=f"Adapter '{ch}' failed.",
                    error=str(exc),
                )
            )
    return results
