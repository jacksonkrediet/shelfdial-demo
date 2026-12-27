"""Rebuild the saved evidence and compare the values, allowing harmless rounding.

  python check_reproduction.py

`run.py reproduce` needs identical files, so tiny rounding differences between computers make it
fail. This rebuilds the same files with the same frozen functions, in a new folder under data/,
and compares what they contain:
- numbers in the JSON files may differ by at most 1e-9
- decimals in final.npz may differ by at most 1e-6
- text, whole numbers, true or false, names and shapes must match exactly

One field is exempt: predictions_sha256, the fingerprint of a forecast file's bytes. Those bytes
record the operating system, so it changes on Linux even when every forecast is identical. Instead,
the rebuilt one must match the rebuilt forecast file. Where the original forecast file is still in
data/predictions/, it must match the saved fingerprint, and its forecasts must be within 1e-6 of the
rebuilt ones. The output says how many fingerprints differ, why, and how many originals are missing.
The saved final.npz must also match its fingerprints in FREEZE.json and results/final.json.

It only reads the saved evidence. It never reads the final week's outcomes, and it isn't another
final evaluation. Run handoff/prepare_data.py first.
"""
import re
import shutil
import sys
import tempfile
from pathlib import Path

import numpy as np

import model
import run

ROOT = run.ROOT
JSON_TOLERANCE = 1e-9
ARRAY_TOLERANCE = 1e-6
FINGERPRINT = "predictions_sha256"
# Written after the freeze by the final evaluation and its display report, so not rebuilt here.
NOT_REBUILT = {"results/final.json", "results/final_display.json", "results/confirm2_display.json"}


def rebuild(history, scratch):
    """The same steps as run.reproduce, writing only inside `scratch`."""
    results, forecasts = scratch / "results", scratch / "forecasts"
    run.baselines(history, results, forecasts)
    chosen, _ = run.tune(history, results, scratch / "settings.json", forecasts)
    run.confirm(history, results, chosen, forecasts)
    run.final_forecast(history, chosen, results, scratch / "predictions")


def evidence(root):
    """Names of the files to compare, relative to `root`."""
    files = [root / "settings.json", *(root / "results").rglob("*.json"), *(root / "predictions").iterdir()]
    return {f.relative_to(root).as_posix() for f in files if f.is_file()} - NOT_REBUILT


def json_differences(new, saved, where=""):
    if type(new) is not type(saved):
        return [f"{where}: {saved!r} saved, {new!r} rebuilt"]
    if isinstance(new, dict):
        if new.keys() != saved.keys():
            return [f"{where}: different names {sorted(new.keys() ^ saved.keys())}"]
        return [d for k in new for d in json_differences(new[k], saved[k], f"{where}/{k}")]
    if isinstance(new, list):
        if len(new) != len(saved):
            return [f"{where}: {len(saved)} entries saved, {len(new)} rebuilt"]
        return [d for i, pair in enumerate(zip(new, saved)) for d in json_differences(*pair, f"{where}/{i}")]
    # Written so that a value that isn't a number fails too.
    same = abs(new - saved) <= JSON_TOLERANCE if isinstance(new, float) else new == saved
    return [] if same else [f"{where}: {saved!r} saved, {new!r} rebuilt"]


def array_differences(new_file, saved_file):
    with np.load(new_file) as new, np.load(saved_file) as saved:
        if set(new.files) != set(saved.files):
            return [f"different names {sorted(set(new.files) ^ set(saved.files))}"]
        found = []
        for name in new.files:
            a, b = new[name], saved[name]
            if a.dtype != b.dtype or a.shape != b.shape:
                found.append(f"/{name}: {b.dtype} {b.shape} saved, {a.dtype} {a.shape} rebuilt")
            elif a.dtype.kind == "f":
                gap = np.abs(a.astype(np.float64) - b.astype(np.float64))
                if not (gap <= ARRAY_TOLERANCE).all():
                    found.append(f"/{name}: differs by up to {gap.max()}")
            elif not np.array_equal(a, b):
                found.append(f"/{name}: {int((a != b).sum())} values differ")
        return found


def fingerprint_differences(name, new, saved, rebuilt_root, saved_root):
    """Check the exempt field on its own. Return the differences, and whether the original file is here."""
    path = Path(name)
    folder = path.parent.name if path.parent.name in model.BASELINES else "chosen"
    rebuilt = rebuilt_root / "forecasts" / folder / f"{path.stem}.npz"
    original = saved_root / "data" / "predictions" / folder / f"{path.stem}.npz"
    found = []
    if new != run.sha256(rebuilt):
        found.append(f"/{FINGERPRINT}: the rebuilt one doesn't match the rebuilt forecast file")
    if not isinstance(saved, str) or not re.fullmatch("[0-9a-f]{64}", saved):
        found.append(f"/{FINGERPRINT}: {saved!r} saved, which isn't a valid fingerprint")
    if not original.is_file():
        return found, False
    if saved != run.sha256(original):
        found.append(f"/{FINGERPRINT}: the saved one doesn't match the original forecast file")
    return found + [f" original forecast file {d}" for d in array_differences(rebuilt, original)], True


def final_fingerprint_differences(saved_root):
    """The saved final forecast against the two records of its fingerprint. Reads no scores."""
    actual = run.sha256(saved_root / "predictions" / "final.npz")
    recorded = {"FREEZE.json": run.read(saved_root / "FREEZE.json")["sha256"]["predictions/final.npz"],
                "results/final.json": run.read(saved_root / "results" / "final.json")[FINGERPRINT]}
    return [f"doesn't match its fingerprint in {name}" for name, value in recorded.items() if value != actual]


def compare(rebuilt_root, saved_root):
    """Return how many files were compared, every difference, and counts for the exempt fingerprints."""
    rebuilt, saved = evidence(rebuilt_root), evidence(saved_root)
    found = [f"{name}: missing from the saved evidence" for name in sorted(rebuilt - saved)]
    found += [f"{name}: saved, but not rebuilt" for name in sorted(saved - rebuilt)]
    prints = {"total": 0, "differ": 0, "originals": 0, "unconfirmed": 0}
    for name in sorted(rebuilt & saved):
        try:
            if name.endswith(".json"):
                new, old = run.read(rebuilt_root / name), run.read(saved_root / name)
                differences = []
                if all(isinstance(value, dict) and FINGERPRINT in value for value in (new, old)):
                    ours, theirs = new.pop(FINGERPRINT), old.pop(FINGERPRINT)
                    differences, here = fingerprint_differences(name, ours, theirs, rebuilt_root, saved_root)
                    prints["total"] += 1
                    prints["differ"] += ours != theirs
                    prints["originals"] += here
                    prints["unconfirmed"] += ours != theirs and not here
                differences += json_differences(new, old)
            else:
                differences = array_differences(rebuilt_root / name, saved_root / name)
                differences += final_fingerprint_differences(saved_root)
        except Exception as error:  # a damaged file is a failure, not a crash
            differences = [f"can't be read ({error})"]
        found += [f"{name}{'' if d.startswith(('/', ' ')) else ' '}{d}" for d in differences]
    return len(rebuilt | saved), found, prints


def describe(prints):
    total, differ, originals = prints["total"], prints["differ"], prints["originals"]
    lines = [f"Fingerprints ({FINGERPRINT}, not required to match): {differ} of {total} differ."]
    if differ:
        lines.append("  Why: they cover a forecast file's bytes, which record the operating system and tiny rounding.")
    if originals:
        lines.append(f"  Original forecast files on this computer: {originals} of {total}. "
                     "Each was checked against its saved fingerprint and the rebuilt forecasts.")
    if originals < total:
        lines.append(f"  Original forecast files not available: {total - originals}.")
    if prints["unconfirmed"]:
        lines.append(f"  Saved fingerprints that can't be confirmed here: {prints['unconfirmed']}. "
                     "Those forecasts are checked only through their scores.")
    return "\n".join(lines)


def main():
    if len(sys.argv) != 1:
        raise SystemExit(__doc__)
    if not run.HISTORY.is_file():
        raise SystemExit("data/history.npz is missing. Run handoff/prepare_data.py first.")
    scratch = Path(tempfile.mkdtemp(prefix="check-", dir=ROOT / "data"))
    rebuild(model.load_history(run.HISTORY), scratch)
    count, found, prints = compare(scratch, ROOT)
    print(describe(prints))
    if found:
        raise SystemExit("\n".join(["Not reproduced:", *(f"  {d}" for d in found),
                                    f"The rebuilt files are in {scratch.relative_to(ROOT).as_posix()}"]))
    shutil.rmtree(scratch)
    print("The saved final.npz matches its fingerprints in FREEZE.json and results/final.json.")
    print(f"Reproduced all {count} saved files. JSON numbers are within {JSON_TOLERANCE:g} "
          f"and final.npz within {ARRAY_TOLERANCE:g}.")


if __name__ == "__main__":
    main()
