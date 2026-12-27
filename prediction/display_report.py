"""Compare the 18 displayed items with all 50,000 (Ellis's amendment 4). Descriptive only.

  python display_report.py WEEK PREDICTIONS.npz SOURCE.parquet

SOURCE is a local file already checked by the scorer; nothing is downloaded. The measures are
the scorer's own. For the final week this refuses to run unless scoring finished, and runs once.
"""
import json
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "handoff"))
from common import CONTRACT, FIRST_HOUR, load_split, sha256  # noqa: E402
from score import measure  # noqa: E402


def read(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def main():
    if len(sys.argv) != 4 or sys.argv[1] not in CONTRACT["folds"]:
        raise SystemExit(__doc__)
    week, predictions, source = sys.argv[1], Path(sys.argv[2]), Path(sys.argv[3])
    out = ROOT / "results" / f"{week}_display.json"
    scored = read(ROOT / "results" / f"{week}.json")
    if week == "final" and (out.exists() or read(ROOT / "FINAL_ATTEMPT.json")["stage"] != "scored"):
        raise SystemExit("Either scoring did not finish or this has already run. Stop.")
    if sha256(predictions) != scored["predictions_sha256"]:
        raise SystemExit("These are not the predictions that were scored.")

    start = np.datetime64(CONTRACT["folds"][week])
    p = np.load(predictions)["p_in_stock"].astype(np.float64)
    history = np.load(ROOT / "data" / "history.npz")
    split = load_split(source)
    if not all((split[k] == history[k]).all() for k in ("store", "product", "city")):
        raise SystemExit("The source is not in the same order as the history.")
    at = int(np.flatnonzero(split["days"] == start)[0])
    actual = split["in_stock"][:, at:at + 7].astype(np.float64)
    if actual.shape[1] != 7:
        raise SystemExit("The week is incomplete.")
    past = history["in_stock"][:, history["days"] < start][:, -CONTRACT["time_only_window_days"]:]
    base, item = np.broadcast_to(past.mean(axis=(0, 1)), p.shape), past.mean(axis=1)

    chosen = read(ROOT / "predictions" / "display.json")
    rows = np.array(chosen["history_rows"]).ravel()
    weekly = actual.mean(axis=1)
    side_by_side = lambda a: {"displayed_18": measure(p[rows], base[rows], item[rows], a[rows]),
                              "all_50000": measure(p, base, item, a)}
    result = {"week": week, "note": "Descriptive only. It cannot change the verdict.",
              "predictions_sha256": scored["predictions_sha256"], "whole_week": side_by_side(weekly),
              "days": [{"date": str(start + np.timedelta64(d, "D")), **side_by_side(actual[:, d])} for d in range(7)],
              "by_hour": [{"hour": FIRST_HOUR + h,
                           "displayed_18_forecast_pct": 100 * float(p[rows, h].mean()),
                           "displayed_18_actual_pct": 100 * float(weekly[rows, h].mean()),
                           "all_50000_forecast_pct": 100 * float(p[:, h].mean()),
                           "all_50000_actual_pct": 100 * float(weekly[:, h].mean())} for h in range(p.shape[1])],
              "items": [{"store": int(history["store"][r]), "product": int(history["product"][r]),
                         "forecast_pct": 100 * float(p[r].mean()), "actual_pct": 100 * float(weekly[r].mean())}
                        for r in rows]}
    for key, value in scored["week"].items():
        ours = result["whole_week"]["all_50000"][key]
        if (ours is None) != (value is None) or (value is not None and abs(ours - value) > 0.00001):
            raise SystemExit(f"{key} does not match the scorer's report.")
    out.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8", newline="\n")
    whole = result["whole_week"]
    for key in whole["all_50000"]:
        print(f"{key:38} {whole['displayed_18'][key]!s:24} {whole['all_50000'][key]}")
    for row in result["items"]:
        print(row)


if __name__ == "__main__":
    main()
