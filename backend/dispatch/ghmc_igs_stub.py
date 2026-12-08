import os
from dispatch.base import Dispatcher, DispatchResult


class GHMCIGSStubDispatcher(Dispatcher):
    """
    Placeholder adapter for GHMC Integrated Grievance System (IGS).
    Requires an official API integration agreement and credentials from GHMC
    (IGS_API_URL and IGS_API_KEY). Never scrapes or reverse-engineers MyGHMC.
    """

    name = "ghmc_igs"

    def available(self) -> bool:
        return bool((os.getenv("IGS_API_URL") or "").strip() and (os.getenv("IGS_API_KEY") or "").strip())

    def send(self, case: dict, complaint: dict) -> DispatchResult:
        if not self.available():
            return DispatchResult(
                ok=False,
                channel=self.name,
                detail="GHMC IGS integration not configured.",
                error="Requires official GHMC IGS_API_URL and IGS_API_KEY.",
            )
        return DispatchResult(
            ok=False,
            channel=self.name,
            detail="GHMC IGS stub adapter — official API integration pending.",
            error="Stub only.",
        )
