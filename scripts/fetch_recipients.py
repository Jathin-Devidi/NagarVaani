"""Fetch official GHMC / HMWSSB directory emails into backend/data/recipients.json.

Never infers or guesses email addresses from naming patterns. All newly fetched
entries are written with verified=false so a human reviewer verifies them
against ghmc.gov.in and hyderabadwater.gov.in before enabling live mode.
"""
from __future__ import annotations

import json
import re
import urllib.request
from datetime import date
from pathlib import Path

RECIPIENTS_PATH = Path(__file__).resolve().parent.parent / "backend" / "data" / "recipients.json"
DEFAULT_URLS = [
    ("ghmc", "https://www.ghmc.gov.in/KeyContacts.aspx"),
    ("hmwssb", "https://www.hyderabadwater.gov.in"),
]
EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")


def extract_emails_from_html(html: str) -> list[str]:
    return sorted(set(EMAIL_RE.findall(html or "")))


def fetch_and_merge(urls: list[tuple[str, str]] | None = None) -> int:
    data = json.loads(RECIPIENTS_PATH.read_text(encoding="utf-8"))
    existing = {r["email"].lower() for r in data.get("recipients", [])}
    added = 0
    today = date.today().isoformat()

    for auth_id, url in (urls or DEFAULT_URLS):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "NagarVaani-DirectorySync/1.0"})
            with urllib.request.urlopen(req, timeout=10) as resp:
                html = resp.read().decode("utf-8", errors="ignore")
        except Exception as exc:
            print(f"[warn] Could not fetch {url}: {exc}")
            continue

        for email in extract_emails_from_html(html):
            if email.lower() in existing:
                continue
            existing.add(email.lower())
            data["recipients"].append({
                "authority_id": auth_id,
                "office_name": f"{auth_id.upper()} Directory Contact ({email})",
                "role": "hmwssb" if auth_id == "hmwssb" else "circle",
                "zone": "",
                "circle": "",
                "email": email,
                "source_url": url,
                "retrieved_on": today,
                "verified": False,
                "verified_by": "",
            })
            added += 1

    RECIPIENTS_PATH.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return added


if __name__ == "__main__":
    count = fetch_and_merge()
    print(f"Added {count} unverified directory contact(s) to {RECIPIENTS_PATH}")
