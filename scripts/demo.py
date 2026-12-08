"""End-to-end demo script exercising all 5 steps against http://localhost:8000."""
import json
import urllib.request

BASE = "http://localhost:8000"


def post(path, body=None):
    data = json.dumps(body or {}).encode("utf-8")
    req = urllib.request.Request(
        f"{BASE}{path}",
        data=data,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req) as resp:
        return json.loads(resp.read().decode("utf-8"))


def get(path):
    with urllib.request.urlopen(f"{BASE}{path}") as resp:
        return json.loads(resp.read().decode("utf-8"))


def main():
    post("/dev/wipe")

    print("0. Geo status & location resolve check...")
    print("   geo/status:", json.dumps(get("/geo/status")))
    geo = post("/geo/resolve", {"lat": 17.4948, "lng": 78.3996, "issue_type": "water_logging"})
    print("   ward:", geo["boundary"].get("ward_name"), "authority:", geo["boundary"].get("authority_id"))

    print("1. Telugu emergency report...")
    r1 = post("/cases/auto", {
        "text": "KPHB metro pillar 1156 దగ్గర మా ఇంట్లోకి నీళ్లు వస్తున్నాయి",
        "lat": 17.4948,
        "lng": 78.3996,
    })
    print("   case_id:", r1["case_id"], "severity:", r1["triage"]["severity"], "112:", r1["safety"]["emergency"])

    print("2. Two more households report the same spot...")
    for i, txt in enumerate(["KPHB metro pillar 1156 water logging", "Water logging near pillar 1156"], 2):
        ri = post("/cases/auto", {"text": txt, "lat": 17.4948 + i * 0.0001, "lng": 78.3996})
        print(f"   report {i}: affected_count={ri['cluster']['affected_count']}")

    print("3. Time Machine +2 days -> automatic escalation...")
    ff = post("/dev/fast-forward", {"days": 2})
    print("   escalations:", len(ff["actions"]))

    print("4. Department marks fixed -> resident says still broken -> reopened...")
    mf = post(f"/cases/{r1['case_id']}/mark-fixed")
    print("   prompt:", mf["verification_prompt"])
    vr = post(f"/cases/{r1['case_id']}/verify", {"fixed": False, "note": "Still waterlogged"})
    print("   new status:", vr["status"])

    print("5. Dashboard metrics:")
    print("  ", json.dumps(get("/metrics"), indent=2))


if __name__ == "__main__":
    main()
