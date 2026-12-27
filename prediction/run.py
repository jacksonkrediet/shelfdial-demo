"""Build and check the forecast. Run from inside prediction/ with its environment's Python.

  python run.py baselines   build and score the four baselines, and check the reference scores
  python run.py tune        choose settings on tune1 to tune4 only
  python run.py confirm     score the chosen method once on confirm1 and confirm2
  python run.py freeze      only if both passed: forecast June 26 to July 2 and write FREEZE.json
  python run.py reproduce   rebuild every number in a scratch folder and compare with what's saved
"""
import json
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "handoff"))
from common import CONTRACT, sha256  # noqa: E402
from score import calibration_error  # noqa: E402

import display  # noqa: E402
import model  # noqa: E402

FOLDS = CONTRACT["folds"]
WEEKS = model.TUNING + model.CONFIRMATION
HISTORY = ROOT / "data" / "history.npz"
FROZEN_CODE = ["model.py", "display.py", "run.py"]


def read(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def write(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    # Fixed line endings, so checksums survive a fresh checkout.
    path.write_text(json.dumps(value, indent=2) + "\n", encoding="utf-8", newline="\n")


def score(jobs):
    """Run Ellis's scorer on (week, forecast file, output folder), a few at a time."""
    def one(job):
        week, file, out = job
        done = subprocess.run([sys.executable, "handoff/score.py", "week", week, str(file), "--out", str(out)],
                              cwd=ROOT, capture_output=True, text=True)
        if done.returncode:
            raise SystemExit(f"score.py failed on {week}: {done.stderr or done.stdout}")
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(one, jobs))


def save(folder, week, p):
    folder.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(folder / f"{week}.npz", p_in_stock=p)
    return folder / f"{week}.npz"


def baselines(history, out, scratch):
    reference = read(ROOT / "handoff" / "reference_baselines.json")
    summary, jobs = {}, []
    for week in WEEKS:
        actual = model.outcomes(history, FOLDS[week])
        summary[week] = {}
        for name in model.BASELINES:
            p = model.baseline(history, FOLDS[week], name)
            summary[week][name] = model.brier(p, actual)
            jobs.append((week, save(scratch / name, week, p), out / "baselines" / name))
        for ours, theirs in (("time_only", "time_only_brier"), ("item_history_28", "item_history_brier")):
            if abs(summary[week][ours] - reference[week][theirs]) > 0.00002:
                raise SystemExit(f"{ours} on {week} is {summary[week][ours]}, not {reference[week][theirs]}. Stop.")
    score(jobs)
    write(out / "baselines" / "summary.json", summary)
    return summary


def tune(history, out, settings_file, scratch):
    chosen, evidence = model.tune(history, FOLDS, calibration_error)
    write(settings_file, chosen)
    write(out / "tuning.json", evidence)
    jobs = []
    for i, week in enumerate(model.TUNING):
        trial = evidence["correction_trial"][i - 1]["correction"] if evidence["correction_kept"] and i else None
        p = model.forecast(history, FOLDS[week], chosen["settings"], trial)["p_in_stock"]
        jobs.append((week, save(scratch / "chosen", week, p), out))
    score(jobs)
    return chosen, evidence


def confirm(history, out, chosen, scratch):
    jobs = []
    for week in model.CONFIRMATION:
        p = model.forecast(history, FOLDS[week], chosen["settings"], chosen["correction"])["p_in_stock"]
        jobs.append((week, save(scratch / "chosen", week, p), out))
    score(jobs)
    return {week: read(out / f"{week}.json")["passed"] for week in model.CONFIRMATION}


def require_confirmed(results):
    """Read both confirmation reports and refuse unless each says it passed."""
    for week in model.CONFIRMATION:
        report = Path(results) / f"{week}.json"
        if not report.is_file():
            raise SystemExit(f"{report.name} is missing. Confirm first.")
        found = read(report)
        if found.get("fold") != week or found.get("passed") is not True:
            raise SystemExit(f"{week} did not pass. Nothing may be refitted or frozen.")


def refit(history, chosen, results):
    """Refit a kept correction on all six weeks. Settings never change."""
    require_confirmed(results)
    if chosen["correction"] is None:
        return None
    pairs = [(model.forecast(history, FOLDS[w], chosen["settings"])["p_in_stock"],
              model.outcomes(history, FOLDS[w])) for w in WEEKS]
    return model.fit_correction([p for p, _ in pairs], [a for _, a in pairs])


def final_forecast(history, chosen, results, folder):
    correction = refit(history, chosen, results)
    parts = model.forecast(history, FOLDS["final"], chosen["settings"], correction)
    if np.abs(model.sigmoid(model.total_log_odds(parts)) - parts["p_in_stock"]).max() > 0.001:
        raise SystemExit("The parts don't add up to the chance.")
    small = {k: v.astype(np.float32) if k.endswith("log_odds") else v for k, v in parts.items()}
    folder.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(folder / "final.npz", **small)
    write(folder / "display.json", display.pick(HISTORY))
    write(folder / "final_correction.json", {"settings": chosen["settings"], "correction": correction})


def committed(name):
    git = lambda *a: subprocess.run(["git", *a, "--", name], cwd=ROOT, capture_output=True, text=True).stdout.strip()
    return bool(git("ls-files")) and not git("status", "--porcelain")


def reproduce(history):
    """Never touches the saved evidence, history.npz or the final data."""
    scratch = ROOT / "data" / "reproduce"
    out = scratch / "results"
    baselines(history, out, scratch / "forecasts")
    chosen, _ = tune(history, out, scratch / "settings.json", scratch / "forecasts")
    confirm(history, out, chosen, scratch / "forecasts")
    pairs = [(scratch / "settings.json", ROOT / "settings.json")]
    pairs += [(f, ROOT / "results" / f.relative_to(out)) for f in sorted(out.rglob("*.json"))]
    if (ROOT / "FREEZE.json").is_file():
        final_forecast(history, chosen, out, scratch / "predictions")
        pairs += [(f, ROOT / "predictions" / f.name) for f in sorted((scratch / "predictions").iterdir())]
    wrong = []
    for new, saved in pairs:
        same = saved.is_file() and (read(new) == read(saved) if new.suffix == ".json" else sha256(new) == sha256(saved))
        if not same:
            wrong.append(str(saved.relative_to(ROOT)))
    if wrong:
        raise SystemExit(f"Not reproduced: {wrong}")
    print(f"Reproduced all {len(pairs)} saved files exactly.")


def main():
    if len(sys.argv) != 2 or sys.argv[1] not in ("baselines", "tune", "confirm", "freeze", "reproduce"):
        raise SystemExit(__doc__)
    step, history = sys.argv[1], model.load_history(HISTORY)
    results, scratch = ROOT / "results", ROOT / "data" / "predictions"
    confirmed = any((results / f"{w}.json").exists() for w in model.CONFIRMATION)
    if step == "baselines":
        print(json.dumps(baselines(history, results, scratch), indent=2))
    elif step == "tune":
        if confirmed:
            raise SystemExit("Confirmation has been scored. Settings are fixed.")
        chosen, evidence = tune(history, results, ROOT / "settings.json", scratch)
        print(json.dumps({**chosen, "correction_average": evidence["correction_average"]}, indent=2))
    elif step == "confirm":
        if confirmed:
            raise SystemExit("The confirmation weeks have been scored. They run once.")
        if not all(committed(f) for f in ["settings.json", "model.py", "run.py"]):
            raise SystemExit("Commit settings.json and the code first.")
        print(json.dumps(confirm(history, results, read(ROOT / "settings.json"), scratch), indent=2))
    elif step == "freeze":
        require_confirmed(results)
        if (ROOT / "FREEZE.json").exists():
            raise SystemExit("Already frozen.")
        final_forecast(history, read(ROOT / "settings.json"), results, ROOT / "predictions")
        names = ["handoff/contract.json", "handoff/score.py", "handoff/common.py", "data/history.npz",
                 "predictions/final.npz", "predictions/display.json", "predictions/final_correction.json",
                 "settings.json", *FROZEN_CODE]
        write(ROOT / "FREEZE.json", {"sha256": {n: sha256(ROOT / n) for n in names}})
        print((ROOT / "FREEZE.json").read_text(encoding="utf-8"))
    else:
        reproduce(history)


if __name__ == "__main__":
    main()
