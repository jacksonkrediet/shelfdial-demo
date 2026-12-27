"""Leakage tests from P06.5 v1.1. Run from prediction/:  python -m unittest discover -s tests -v"""
import json
import re
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import model  # noqa: E402
import run  # noqa: E402

SETTINGS = {"history_days": 28, "product_weight": 200, "store_weight": 500, "pooled_weight": 56}
CORRECTION = {name: [0.1, 0.9] for name in model.PERIODS}
FOLDS = run.FOLDS


def scramble(history, start, seed=1):
    """Replace every day from `start` onward with random values."""
    x = history["in_stock"].copy()
    later = history["days"] >= np.datetime64(start)
    x[:, later] = np.random.default_rng(seed).integers(0, 2, x[:, later].shape, dtype=np.uint8)
    return {**history, "in_stock": x}


def made_up():
    """Small made-up histories, so testing the tuning code reveals no real tuning result."""
    rng = np.random.default_rng(0)
    store, product = (a.ravel() for a in np.meshgrid(np.arange(20), np.arange(15)))
    days = np.arange(np.datetime64("2024-03-28"), np.datetime64("2024-06-26"))
    chance = model.sigmoid(np.linspace(2.5, 0.3, 15) + rng.normal(0, 0.5, (300, 1)))
    return {"in_stock": (rng.random((300, 90, 15)) < chance[:, None]).astype(np.uint8),
            "store": store, "product": product, "days": days}


class Spy(dict):
    """Fails the test if the model asks for any field it isn't allowed to read."""
    def __getitem__(self, key):
        if key not in model.MODEL_FIELDS:
            raise AssertionError(f"The model read {key!r}.")
        return super().__getitem__(key)


class NoFutureData(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.history = model.load_history(run.HISTORY)

    def test_scrambling_the_future_changes_nothing(self):
        for week in run.WEEKS:
            scrambled = scramble(self.history, FOLDS[week])
            self.assertFalse(np.array_equal(scrambled["in_stock"], self.history["in_stock"]))
            for correction in (None, CORRECTION):
                real = model.forecast(self.history, FOLDS[week], SETTINGS, correction)
                fake = model.forecast(scrambled, FOLDS[week], SETTINGS, correction)
                for part in real:
                    np.testing.assert_array_equal(real[part], fake[part], f"{week} {part}")
            for name in model.BASELINES:
                np.testing.assert_array_equal(model.baseline(self.history, FOLDS[week], name),
                                              model.baseline(scrambled, FOLDS[week], name))

    def test_scrambling_the_day_before_does_change_it(self):
        """Proves the test above can fail."""
        day_before = np.datetime64(FOLDS["confirm1"]) - np.timedelta64(1, "D")
        real = model.forecast(self.history, FOLDS["confirm1"], SETTINGS)["p_in_stock"]
        fake = model.forecast(scramble(self.history, day_before), FOLDS["confirm1"], SETTINGS)["p_in_stock"]
        self.assertFalse(np.array_equal(real, fake))

    def test_history_stops_before_the_final_week(self):
        self.assertEqual(str(self.history["days"][-1]), "2024-06-25")
        self.assertLess(self.history["days"][-1], np.datetime64(FOLDS["final"]))


class OnlyAllowedFields(unittest.TestCase):
    def test_model_reads_only_store_product_date_and_status(self):
        self.assertEqual(set(model.MODEL_FIELDS), {"in_stock", "store", "product", "days"})
        self.assertEqual(set(model.load_history(run.HISTORY)), set(model.MODEL_FIELDS))
        history = Spy(made_up(), city=np.zeros(300), discount=np.zeros(300))
        model.forecast(history, FOLDS["confirm1"], SETTINGS, CORRECTION)
        model.tune(history, FOLDS, run.calibration_error)


class SettingsUseTuningWeeksOnly(unittest.TestCase):
    def test_scrambling_confirmation_weeks_changes_no_setting_or_correction(self):
        history = made_up()
        real = model.tune(history, FOLDS, run.calibration_error)
        fake = model.tune(scramble(history, FOLDS["confirm1"]), FOLDS, run.calibration_error)
        self.assertEqual(real, fake)

    def test_each_trial_correction_uses_only_earlier_tuning_weeks(self):
        history = made_up()
        real = model.tune(history, FOLDS, run.calibration_error)[1]
        for i, week in enumerate(model.TUNING[1:]):
            self.assertEqual(real["correction_trial"][i]["fitted_on"], list(model.TUNING[:i + 1]))
        early = [model.TUNING[0]]
        changed = scramble(history, FOLDS["tune2"])
        fit = lambda h: model.fit_correction(
            [model.forecast(h, FOLDS[w], real["chosen"])["p_in_stock"] for w in early],
            [model.outcomes(h, FOLDS[w]) for w in early])
        self.assertEqual(fit(history), fit(changed))
        self.assertEqual(fit(history), real["correction_trial"][0]["correction"])

    def test_only_the_24_combinations_are_tried(self):
        self.assertEqual(len(model.GRID), 24)
        self.assertEqual(len({tuple(g.values()) for g in model.GRID}), 24)

    def test_refit_refuses_unless_both_confirmation_weeks_passed(self):
        history, chosen = made_up(), {"settings": SETTINGS, "correction": CORRECTION}
        with tempfile.TemporaryDirectory() as folder:
            put = lambda week, passed: (Path(folder) / f"{week}.json").write_text(
                json.dumps({"fold": week, "passed": passed}), encoding="utf-8")
            with self.assertRaises(SystemExit):
                run.refit(history, chosen, folder)
            put("confirm1", True)
            with self.assertRaises(SystemExit):
                run.refit(history, chosen, folder)
            put("confirm2", False)
            with self.assertRaises(SystemExit):
                run.refit(history, chosen, folder)
            put("confirm2", True)
            self.assertEqual(set(run.refit(history, chosen, folder)), set(model.PERIODS))


# The one authorized attempt, December 25, 2026. Written here so that a second attempt can't pass
# by replacing the record and the result together.
AUTHORIZED = {
    "FINAL_ATTEMPT.json": "e6f7c4c0996ee672788382caa371b0ee35fe7c4b50da3e5d6c4a9cc7b3e321a9",
    "FREEZE.json": "ee17da7066adec95e48357295309f55714aeb0b0b32641222f27ee9b3ed6fdf8",
    "results/final.json": "401e069206a84279e7da70b56c2a3d1922c07483e1508b203696b300bc792a19",
    "results/final_display.json": "03527f567a07094a88ff618131ba0c4830d77b3550e387f3e58d1fb458462004",
}


def final_week_problems(root):
    """List every sign of an unauthorized final attempt. An empty list means all is well."""
    root, problems = Path(root), []
    allowed = {"data/raw/train.parquet": run.CONTRACT["dataset"]["train_sha256"]}
    traces = ("FINAL_ATTEMPT.json", "results/final.json", "results/final_display.json", "data/sealed")
    if any((root / name).exists() for name in traces):
        allowed["data/sealed/eval.parquet"] = run.CONTRACT["dataset"]["eval_sha256"]
        for name, digest in AUTHORIZED.items():
            if not (root / name).is_file():
                problems.append(f"{name} is missing")
            elif run.sha256(root / name) != digest:
                problems.append(f"{name} is not the authorized one")
        if (root / "FINAL_ATTEMPT.json").is_file():
            attempt = json.loads((root / "FINAL_ATTEMPT.json").read_text(encoding="utf-8"))
            if attempt.get("stage") != "scored":
                problems.append("the attempt was not scored")
            for key, name in (("freeze_sha256", "FREEZE.json"), ("predictions_sha256", "predictions/final.npz"),
                              ("report_sha256", "results/final.json")):
                if not (root / name).is_file() or run.sha256(root / name) != attempt.get(key):
                    problems.append(f"{name} does not match the attempt record")
    for path in root.rglob("*.parquet"):
        name = path.relative_to(root).as_posix()
        if name.startswith(".venv/"):
            continue
        if name not in allowed:
            problems.append(f"{name} should not be here")
        elif run.sha256(path) != allowed[name]:
            problems.append(f"{name} is not the published file")
    return problems


class FinalWeekStaysSealed(unittest.TestCase):
    def test_final_file_is_not_here(self):
        """Absent before the attempt. Afterward, only the one authorized attempt may be on record."""
        self.assertEqual(final_week_problems(ROOT), [])

    def test_no_other_code_refers_to_it(self):
        allowed = {ROOT / "handoff" / "score.py", Path(__file__).resolve()}
        for path in ROOT.rglob("*.py"):
            if ".venv" in path.parts or path in allowed:
                continue
            code = path.read_text(encoding="utf-8")
            self.assertIsNone(re.search(r"\beval\b|eval_|sealed|score\.py final", code.replace(
                "Only score.py final may fetch them", "")), path.name)


class FinalWeekCheckCanFail(unittest.TestCase):
    """Proves the check above catches tampering, using temporary copies. Nothing is run or downloaded."""

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)

    def copy_record(self):
        for name in (*AUTHORIZED, "predictions/final.npz"):
            (self.root / name).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / name, self.root / name)
        self.assertEqual(final_week_problems(self.root), [])

    def edit(self, name, old, new):
        path = self.root / name
        content = path.read_bytes()
        self.assertIn(old, content)
        path.write_bytes(content.replace(old, new, 1))

    def test_no_attempt_and_no_traces_is_fine(self):
        self.assertEqual(final_week_problems(self.root), [])

    def test_final_data_without_an_attempt_fails(self):
        (self.root / "data" / "sealed").mkdir(parents=True)
        self.assertIn("FINAL_ATTEMPT.json is missing", final_week_problems(self.root))

    def test_missing_record_with_a_result_left_fails(self):
        self.copy_record()
        (self.root / "FINAL_ATTEMPT.json").unlink()
        self.assertEqual(final_week_problems(self.root), ["FINAL_ATTEMPT.json is missing"])

    def test_altered_record_fails(self):
        self.copy_record()
        self.edit("FINAL_ATTEMPT.json", b"2026-12-25", b"2026-12-26")
        self.assertEqual(final_week_problems(self.root), ["FINAL_ATTEMPT.json is not the authorized one"])

    def test_altered_result_fails(self):
        self.copy_record()
        self.edit("results/final.json", b'"passed": true', b'"passed": false')
        self.assertEqual(final_week_problems(self.root), ["results/final.json is not the authorized one",
                                                          "results/final.json does not match the attempt record"])

    def test_replacing_record_and_result_together_fails(self):
        self.copy_record()
        self.edit("results/final.json", b'"passed": true', b'"passed": false')
        self.edit("FINAL_ATTEMPT.json", AUTHORIZED["results/final.json"].encode(),
                  run.sha256(self.root / "results/final.json").encode())
        self.assertEqual(final_week_problems(self.root), ["FINAL_ATTEMPT.json is not the authorized one",
                                                          "results/final.json is not the authorized one"])

    def test_extra_or_swapped_parquet_fails(self):
        self.copy_record()
        for name, problem in (("data/second.parquet", "should not be here"),
                              ("data/sealed/eval.parquet", "is not the published file")):
            path = self.root / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(b"not the published data")
            self.assertEqual(final_week_problems(self.root), [f"{name} {problem}"])
            path.unlink()


class ExplanationAddsUp(unittest.TestCase):
    def test_parts_reproduce_the_chance(self):
        for correction in (None, CORRECTION):
            parts = model.forecast(made_up(), FOLDS["final"], SETTINGS, correction)
            again = model.sigmoid(model.total_log_odds(parts))
            self.assertLess(np.abs(again - parts["p_in_stock"]).max(), 0.001)


if __name__ == "__main__":
    unittest.main()
