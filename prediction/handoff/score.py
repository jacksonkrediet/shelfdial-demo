"""Independent scorer. Codex must not change this file or contract.json.

  python handoff/score.py week FOLD PREDICTIONS.npz [--data data] [--out results]
  python handoff/score.py final PREDICTIONS.npz --freeze FREEZE.json [--data data] [--out results]

PREDICTIONS.npz holds p_in_stock with shape (50000, 15): one chance per history and hour
(7 AM to 9 PM), in the row order of history.npz. The same chances cover all seven days.

Pass marks are judged on unrounded values. Rounding happens only when results are written.
The final command writes FINAL_ATTEMPT.json before it downloads anything, and never runs twice.
"""
import argparse
import csv
import json
import os
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

from common import CONTRACT, FIRST_HOUR, HERE, fetch, load_split, sha256

EVENING = slice(18 - FIRST_HOUR, 21 - FIRST_HOUR)  # 6, 7 and 8 PM
MARKS = CONTRACT["pass_marks"]


TRIP_SHARES = (0.25, 0.50, 0.75)
CATEGORIES = ("High", "Medium", "Low")


def pct(x):
    return None if x is None else 100 * float(x)


def rounded(x):
    """Round for reporting only, after every pass mark has been judged."""
    if isinstance(x, dict):
        return {k: rounded(v) for k, v in x.items()}
    if isinstance(x, list):
        return [rounded(v) for v in x]
    return round(x, 5) if isinstance(x, float) else x


def rate(values, mask):
    return float(values[mask].mean()) if mask.any() else None


def success_rate(p, actual, share):
    """In-stock rate when visiting the best-rated share of histories at each evening hour.

    Histories tied at the cutoff each get an equal fraction of the remaining trips, so row
    order never decides. Every method therefore makes exactly the same number of trips.
    """
    rates = []
    for h in range(EVENING.start, EVENING.stop):
        score, target = p[:, h], share * len(p)
        cutoff = np.partition(score, len(p) - int(np.ceil(target)))[len(p) - int(np.ceil(target))]
        above, tied = score > cutoff, score == cutoff
        weight = above + tied * (target - above.sum()) / tied.sum()
        rates.append((weight * actual[:, h]).sum() / target)
    return float(np.mean(rates))


def shopping(p, item, actual):
    """Empty trips per 100, 6 to 8:59 PM, at the same number of trips for each method."""
    everyone = float(actual[:, EVENING].mean())
    rows = []
    for share in TRIP_SHARES:
        ours, theirs = success_rate(p, actual, share), success_rate(item, actual, share)
        rows.append({"trips_made_pct": 100 * share,
                     "empty_per_100_forecast": 100 * (1 - ours),
                     "empty_per_100_item_history": 100 * (1 - theirs),
                     "empty_per_100_visiting_all": 100 * (1 - everyone),
                     "fewer_empty_than_item_history": 100 * (ours - theirs)})
    return rows


def categories(p, actual):
    """Coverage and calibration for each label, all hours and evening only."""
    high = p >= CONTRACT["labels"]["high_at_least"]
    low = p < CONTRACT["labels"]["low_below"]
    masks = dict(zip(CATEGORIES, (high, ~high & ~low, low)))
    rows = []
    for period, hours in (("all hours", slice(None)), ("evening", EVENING)):
        for name, mask in masks.items():
            m, q, a = mask[:, hours], p[:, hours], actual[:, hours]
            forecast, happened = rate(q, m), rate(a, m)
            rows.append({"period": period, "category": name, "coverage_pct": pct(m.mean()),
                         "forecast_pct": pct(forecast), "in_stock_pct": pct(happened),
                         "gap_points": None if forecast is None else 100 * (forecast - happened)})
    return rows


def calibration_error(p, actual):
    bins = np.minimum((p * 10).astype(int), 9)
    return sum((bins == b).mean() * abs(p[bins == b].mean() - actual[bins == b].mean())
               for b in range(10) if (bins == b).any())


def measure(p, base, item, actual):
    """actual is the in-stock share per history and hour: 0/1 for a day, a mean for a week."""
    brier = lambda q: float((q * q - 2 * q * actual + actual).mean())
    high = p >= CONTRACT["labels"]["high_at_least"]
    low = p < CONTRACT["labels"]["low_below"]
    medium = ~high & ~low
    evening = np.zeros_like(high)
    evening[:, EVENING] = True
    clipped = np.clip(p, 1e-6, 1 - 1e-6)
    return {
        "in_stock_pct": pct(actual.mean()),
        "brier": brier(p),
        "brier_time_only": brier(base),
        "brier_item_history": brier(item),
        "error_reduction_pct": 100 * (1 - brier(p) / brier(base)),
        "error_reduction_vs_item_history_pct": 100 * (1 - brier(p) / brier(item)),
        "log_loss": float(-(actual * np.log(clipped) + (1 - actual) * np.log(1 - clipped)).mean()),
        "gap_points": pct(p.mean() - actual.mean()),
        "evening_gap_points": pct(p[:, EVENING].mean() - actual[:, EVENING].mean()),
        "calibration_error_points": pct(calibration_error(p, actual)),
        "high_share_pct": pct(high.mean()), "medium_share_pct": pct(medium.mean()), "low_share_pct": pct(low.mean()),
        "high_in_stock_pct": pct(rate(actual, high)),
        "medium_in_stock_pct": pct(rate(actual, medium)),
        "low_in_stock_pct": pct(rate(actual, low)),
        "evening_high_share_pct": pct(high[:, EVENING].mean()),
        "evening_high_in_stock_pct": pct(rate(actual, high & evening)),
        "evening_trip_gain_points": pct(success_rate(p, actual, 0.5) - actual[:, EVENING].mean()),
    }


def ordered(m):
    values = [m["high_in_stock_pct"], m["medium_in_stock_pct"], m["low_in_stock_pct"]]
    return None not in values and values[0] > values[1] > values[2]


def judge(week, days):
    at_least = lambda key, mark: week[key] is not None and week[key] >= MARKS[mark]
    return {
        "1 beats time-only": at_least("error_reduction_pct", "min_error_reduction_pct")
        and sum(d["error_reduction_pct"] > 0 for d in days) >= MARKS["min_days_better"],
        "2 honest percentages": abs(week["gap_points"]) <= MARKS["max_gap_points"]
        and abs(week["evening_gap_points"]) <= MARKS["max_evening_gap_points"]
        and week["calibration_error_points"] <= MARKS["max_calibration_error_points"],
        "3 High is dependable": at_least("high_in_stock_pct", "min_high_in_stock_pct")
        and at_least("evening_high_in_stock_pct", "min_evening_high_in_stock_pct"),
        "4 labels in order every day": all(ordered(d) for d in days),
        "5 fewer empty evening trips": at_least("evening_trip_gain_points", "min_evening_trip_gain_points"),
    }


def check_freeze(path, predictions, history):
    """Every frozen file must still match. This guards against mistakes, not bad faith."""
    root = path.resolve().parent
    frozen = json.loads(path.read_text(encoding="utf-8"))["sha256"]
    listed = {(root / name).resolve() for name in frozen}
    needed = [HERE / "contract.json", HERE / "score.py", HERE / "common.py", predictions, history]
    if missing := [str(f) for f in needed if f.resolve() not in listed]:
        raise SystemExit(f"FREEZE.json must also list {missing}. The final test stays sealed.")
    changed = [n for n, digest in frozen.items() if not (root / n).is_file() or sha256(root / n) != digest]
    if changed:
        raise SystemExit(f"Changed or missing since the freeze: {changed}. The final test stays sealed.")


def write_marker(path, record, mode):
    with open(path, mode, encoding="utf-8") as f:
        json.dump(record, f, indent=2)
        f.flush()
        os.fsync(f.fileno())


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("mode", choices=["week", "final"])
    parser.add_argument("names", nargs="+", help="FOLD PREDICTIONS for week, PREDICTIONS for final")
    parser.add_argument("--data", type=Path, default=Path("data"))
    parser.add_argument("--out", type=Path, default=Path("results"))
    parser.add_argument("--freeze", type=Path)
    args = parser.parse_args()
    if len(args.names) != (2 if args.mode == "week" else 1):
        parser.error("week needs FOLD and PREDICTIONS; final needs PREDICTIONS only")
    fold = "final" if args.mode == "final" else args.names[0]
    if args.mode == "week" and (fold == "final" or fold not in CONTRACT["folds"]):
        raise SystemExit("Unknown week. The final week needs the final command.")
    predictions = Path(args.names[-1])
    report = args.out / f"{fold}.json"

    history_file = args.data / "history.npz"
    marker = sealed = None
    if fold == "final":
        if not args.freeze or not args.freeze.is_file():
            raise SystemExit("The final test needs --freeze FREEZE.json.")
        marker = args.freeze.resolve().parent / "FINAL_ATTEMPT.json"
        sealed = args.data / "sealed"
        if marker.exists() or report.exists():
            raise SystemExit("A final attempt is already on record. It runs once. Stop and report it.")
        if (sealed / "eval.parquet").exists() or (sealed / "eval.partial").exists():
            raise SystemExit("The final file is already on this computer without an attempt on record. Stop and report it.")
        check_freeze(args.freeze, predictions, history_file)

    history = np.load(history_file)
    p = np.load(predictions)["p_in_stock"].astype(np.float64)
    shape = (len(history["store"]), history["in_stock"].shape[2])
    if p.shape != shape or not np.isfinite(p).all() or p.min() < 0 or p.max() > 1:
        raise SystemExit(f"p_in_stock must have shape {shape} with values from 0 to 1.")

    start = np.datetime64(CONTRACT["folds"][fold])
    if fold == "final":
        # Everything that can be checked without the final data has passed. Record the attempt
        # first: mode "x" fails if a marker appeared meanwhile.
        attempt = {"stage": "started, final data requested but not verified",
                   "started_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                   "freeze_sha256": sha256(args.freeze), "predictions_sha256": sha256(predictions)}
        write_marker(marker, attempt, "x")
        final_file = fetch("eval", sealed)
        attempt["stage"] = "final data downloaded and verified, not yet scored"
        write_marker(marker, attempt, "w")
        test = load_split(final_file)
        if not all((test[k] == history[k]).all() for k in ("store", "product")):
            raise SystemExit("The final file is not in the same order as the history.")
        actual, dates = test["in_stock"], test["days"]
    else:
        at = int(np.flatnonzero(history["days"] == start)[0])
        actual, dates = history["in_stock"][:, at:at + 7], history["days"][at:at + 7]
    if len(dates) != 7 or dates[0] != start:
        raise SystemExit("Unexpected test dates.")

    past = history["in_stock"][:, history["days"] < start][:, -CONTRACT["time_only_window_days"]:]
    base = np.broadcast_to(past.mean(axis=(0, 1)), p.shape)
    item = past.mean(axis=1)  # each history's own record at that hour
    actual = actual.astype(np.float64)
    weekly = actual.mean(axis=1)
    week = measure(p, base, item, weekly)
    days = [{"date": str(d), **measure(p, base, item, actual[:, i])} for i, d in enumerate(dates)]
    periods = [("week", weekly)] + [(str(d), actual[:, i]) for i, d in enumerate(dates)]
    by_category = [{"date": name, **row} for name, a in periods for row in categories(p, a)]
    evening_trips = [{"date": name, **row} for name, a in periods for row in shopping(p, item, a)]

    size = np.bincount(history["product"])[history["product"]]
    largest = history["city"] == np.bincount(history["city"]).argmax()
    groups = {"products in 10 stores or fewer": size <= 10, "products in more than 10 stores": size > 10,
              "largest city": largest, "other cities": ~largest}
    slices = {name: measure(p[m], base[m], item[m], weekly[m]) for name, m in groups.items() if m.any()}
    by_hour = [{"hour": FIRST_HOUR + h, "predicted_pct": pct(p[:, h].mean()), "actual_pct": pct(actual[:, :, h].mean())}
               for h in range(p.shape[1])]
    verdict = judge(week, days)
    args.out.mkdir(parents=True, exist_ok=True)
    judged = {k: week[k] for k in ("error_reduction_pct", "gap_points", "evening_gap_points", "calibration_error_points",
                                   "high_in_stock_pct", "evening_high_in_stock_pct", "evening_trip_gain_points")}
    report.write_text(json.dumps({"fold": fold, "passed": all(verdict.values()), "checks": verdict,
                                  "judged_values_unrounded": judged, "week": rounded(week),
                                  "days": rounded(days), "by_category": rounded(by_category),
                                  "evening_trips": rounded(evening_trips), "by_hour": rounded(by_hour),
                                  "slices": rounded(slices),
                                  "predictions_sha256": sha256(predictions)}, indent=2), encoding="utf-8")
    for name, rows in (("daily", days), ("categories", by_category), ("evening_trips", evening_trips)):
        with open(args.out / f"{fold}_{name}.csv", "w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=rows[0].keys())
            writer.writeheader()
            writer.writerows(rounded(rows))
    if marker:
        attempt["stage"] = "scored"
        attempt["report_sha256"] = sha256(report)
        write_marker(marker, attempt, "w")
    print(json.dumps({"passed": all(verdict.values()), "checks": verdict, "week": rounded(week),
                      "evening_trips": rounded(evening_trips[:len(TRIP_SHARES)])}, indent=2))


if __name__ == "__main__":
    main()
