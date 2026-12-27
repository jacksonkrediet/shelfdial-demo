"""The page's data file must match the frozen forecast, the training history and the saved results.

The figures are worked out again here, without the export script's code.
"""
import json
import sys
import unittest
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import export_page_data  # noqa: E402


def read(name):
    return json.loads((ROOT / name).read_text(encoding="utf-8"))


class PageDataMatchesTheEvidence(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.text = export_page_data.OUT.read_text(encoding="utf-8")
        body = cls.text[cls.text.index("export default ") + len("export default "):].rstrip().rstrip(";")
        cls.page = json.loads(body.replace(",\n}", "\n}"))
        cls.forecast = np.load(ROOT / "predictions" / "final.npz")
        cls.history = np.load(ROOT / "data" / "history.npz")

    def test_file_is_current(self):
        self.assertEqual(self.text, export_page_data.render())

    def test_all_270_chances_and_records(self):
        store, product = self.history["store"], self.history["product"]
        chance, own, status = self.forecast["p_in_stock"], self.forecast["own_days_in_stock"], self.history["in_stock"]
        checked = 0
        for s, by_product in self.page["chances"].items():
            for p, chances in by_product.items():
                row = np.flatnonzero((store == int(s)) & (product == int(p)))
                self.assertEqual(len(row), 1)
                for h, value in enumerate(chances):
                    record = self.page["records"][s][p][h]
                    self.assertEqual(value, chance[row[0], h])
                    self.assertEqual([int(c) for c in record], status[row[0], 76:90, h].tolist())
                    self.assertEqual(record.count("1"), own[row[0], h])
                    checked += 1
        self.assertEqual(checked, 270)
        self.assertEqual(self.page["recordDates"], [str(d) for d in self.history["days"][76:90]])
        self.assertEqual((self.page["recordDates"][0], self.page["recordDates"][-1]), ("2024-06-12", "2024-06-25"))

    def test_displayed_items_are_the_frozen_ones(self):
        display = read("predictions/display.json")
        self.assertEqual([int(s) for s in self.page["chances"]], display["stores"])
        for by_product in self.page["chances"].values():
            self.assertEqual([int(p) for p in by_product], display["products"])

    def test_reason_figures(self):
        recent = self.history["in_stock"][:, 76:90].astype(float)
        np.testing.assert_allclose(self.page["allProductsInStock"], recent.mean(axis=1).mean(axis=0), atol=1e-12)
        for p, reason in self.page["products"].items():
            rows = self.history["product"] == int(p)
            self.assertEqual(reason["stores"], len(set(self.history["store"][rows].tolist())))
            np.testing.assert_allclose(reason["inStock"], recent[rows].mean(axis=1).mean(axis=0), atol=1e-12)


if __name__ == "__main__":
    unittest.main()
