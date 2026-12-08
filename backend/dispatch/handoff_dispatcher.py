import os
from dispatch.base import Dispatcher, DispatchResult


class HandoffDispatcher(Dispatcher):
    """Builds a zero-network, one-tap resident handoff package."""

    name = "handoff"

    def available(self) -> bool:
        return True

    def send(self, case: dict, complaint: dict) -> DispatchResult:
        lat = case.get("lat")
        lng = case.get("lng")
        maps_url = (
            f"https://www.google.com/maps?q={lat},{lng}"
            if lat is not None and lng is not None
            else "https://www.google.com/maps"
        )

        contact = case.get("jurisdiction_contact") or {}
        phone = contact.get("phone")
        tel_href = f"tel:{phone}" if phone else None
        handle = (os.getenv("TWITTER_HANDLE") or contact.get("twitter_handle") or "").strip()
        app_name = contact.get("app_name") or "your local municipal grievance portal"

        issue = (case.get("issue_type") or "civic issue").replace("_", " ")
        loc = case.get("location_text") or "my area"
        ref = complaint.get("reference") or ""
        prefix = f"{handle} " if handle else ""
        tweet_base = f"{prefix}Civic report ({ref}): {issue} at {loc}. Location: {maps_url}"
        tweet_text = tweet_base[:277] + "..." if len(tweet_base) > 280 else tweet_base

        package = {
            "complaint_en": complaint.get("body", ""),
            "complaint_resident": complaint.get("resident_copy", ""),
            "maps_url": maps_url,
            "phone": phone,
            "tel_href": tel_href,
            "tweet_text": tweet_text,
            "app_instruction": f"Open {app_name}, choose '{issue}', paste the complaint text, and attach your location.",
        }

        return DispatchResult(
            ok=True,
            channel=self.name,
            detail="Ready-to-send resident handoff package generated.",
            dry_run=False,
            package=package,
        )
