"""Download the TRAINING file only, verify it, and save data/history.npz.

The final seven days are deliberately not downloaded here. Only score.py final may fetch them.
"""
import sys
from pathlib import Path

import numpy as np

from common import fetch, load_split

out = Path(sys.argv[1] if len(sys.argv) > 1 else "data")
data = load_split(fetch("train", out / "raw"))
if data["in_stock"].shape != (50000, 90, 15):
    raise SystemExit(f"Unexpected shape {data['in_stock'].shape}")
np.savez_compressed(out / "history.npz", **data)
print("saved", out / "history.npz", data["in_stock"].shape, data["days"][0], "to", data["days"][-1])
print("overall in-stock rate, 7 AM to 9:59 PM:", round(float(data["in_stock"].mean()), 5))
