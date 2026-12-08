import json
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from agents.intake import run_intake
from agents.triage import run_triage


def main():
    dataset = json.loads((Path(__file__).parent / "reports.json").read_text(encoding="utf-8"))
    total = len(dataset)
    issue_ok = 0
    emerg_ok = 0
    sev_ok = 0
    confusion = Counter()

    for row in dataset:
        intake = run_intake(row["text"])
        triage = run_triage(intake)

        pred_issue = intake.get("issue_type") or "other"
        pred_emerg = bool(intake.get("emergency"))
        pred_sev = triage.get("severity")

        if pred_issue == row["issue_type"]:
            issue_ok += 1
        else:
            confusion[(row["issue_type"], pred_issue)] += 1

        if pred_emerg == row["emergency"]:
            emerg_ok += 1
        if pred_sev == row["severity"]:
            sev_ok += 1

    print(f"Evaluated {total} multilingual reports:")
    print(f"  issue_type accuracy: {issue_ok}/{total} ({issue_ok / total * 100:.1f}%)")
    print(f"  emergency  accuracy: {emerg_ok}/{total} ({emerg_ok / total * 100:.1f}%)")
    print(f"  severity   accuracy: {sev_ok}/{total} ({sev_ok / total * 100:.1f}%)")
    if confusion:
        print("Confusion pairs (expected -> predicted):")
        for (exp, pred), cnt in confusion.most_common():
            print(f"  {exp} -> {pred}: {cnt}")


if __name__ == "__main__":
    main()
