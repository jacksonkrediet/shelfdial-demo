# Data handoff for Codex, version 1.1

Everything needed to rebuild the data and score the forecast. **Don't edit any file in this folder.** If something looks wrong, stop and say so.

| File | Purpose |
| --- | --- |
| `contract.json` | Source, checksums, weeks, label cutoffs and pass marks |
| `prepare_data.py` | Downloads the training file, checks it and writes `data/history.npz` |
| `score.py` | Independent scorer, written by Ellis so the builder doesn't grade its own work |
| `common.py` | Shared loading code |
| `reference_baselines.json` | Brier scores your time-only and item-history baselines must match within 0.00002 |
| `requirements.txt` | The two packages |
| `.gitattributes` | Stops Git from changing line endings, which would break checksums |

## Run it, from the project folder

```
python -m pip install -r handoff/requirements.txt
```
```
python handoff/prepare_data.py
```
```
python handoff/score.py week tune1 predictions/tune1.npz
```

Expected from the second command: shape `(50000, 90, 15)`, March 28 to June 25, 2024, overall in-stock rate `0.79214`.

## The data

FreshRetailNet-50K v1.0 by Dingdong-Inc, CC BY 4.0, fixed at revision `c374e85`.

- **In the source file, 1 means OUT of stock.** The paper's Equation 1 says the opposite and doesn't match the file.
- `history.npz` is already flipped: `in_stock` is **1 = in stock**. Its shape is histories × days × hours, with hours 7 to 21. It also holds `store`, `product`, `city` and `days`.
- An hour is a one-hour inventory record, so "7 PM" means 7:00 to 7:59 PM.
- Keep `data/` out of Git.

**Prediction format:** an `.npz` with `p_in_stock`, shape `(50000, 15)`, in the row order of `history.npz`. One set of chances covers all seven days, because a static page won't update during the week.

## The weeks

Each forecast uses only days before its week starts.

| Week | Dates, 2024 | Use |
| --- | --- | --- |
| tune1 to tune4 | May 15 to June 11 | Choose settings |
| confirm1, confirm2 | June 12 to 25 | One check of the chosen method |
| final | June 26 to July 2 | One sealed test |

## Frozen labels and pass marks

**High:** 85% or more. **Medium:** 60% to under 85%. **Low:** under 60%.

All five must pass:

1. **Beats time of day alone:** average squared error at least 3% lower over the week, and lower on at least 5 of 7 days.
2. **Honest percentages:** average forecast within 5 points of what happened, within 7 points from 6 to 8:59 PM, and calibration error of 5 points or less.
3. **High is dependable:** in stock at least 90% of the time overall, and 80% from 6 to 8:59 PM.
4. **Labels keep their order** (High, then Medium, then Low) on every day.
5. **Fewer empty evening trips:** visiting the half of items the forecast rates best finds stock at least 6 points more often than visiting all of them.

**Marks are judged on unrounded numbers.** A 2.9996% improvement fails a 3% mark, even though a report may show 3.0. The report lists the exact judged values.

These are judgments, not industry standards. Ellis set them after trying a rough pooled estimate on the six training weeks. It passed all six, with error 3.4% to 6.6% lower than time alone. The marks sit just below its worst weeks, so a real drop in quality should fail.

## What each report contains

`results/WEEK.json` has everything. Three CSV files cover the week and each day:

- **`WEEK_daily.csv`:** all measures by day.
- **`WEEK_categories.csv`:** for High, Medium and Low, how often each is used (coverage), the average forecast, the actual in-stock rate and the gap between them. It shows all hours and evenings separately.
- **`WEEK_evening_trips.csv`:** empty trips per 100 from 6 to 8:59 PM, when a shopper visits the best-rated 25%, 50% or 75% of items. It compares the forecast with the item's own 28-day hourly history **at exactly the same number of trips**, and with visiting everything. Ties share trips equally.

The item-history comparison is **reported, not a sixth pass mark.** In Ellis's rough trial, the forecast saved about 1 to 3 more empty trips per 100 than item history did at the 50% level. That is a small gain, so report it plainly.

## The seal

- `prepare_data.py` never downloads the final week. `score.py final` does, and only when `FREEZE.json` is valid and no earlier attempt exists.
- `FREEZE.json` sits in the project folder: `{"sha256": {"path": "checksum"}}`, using forward slashes. The scorer requires `handoff/contract.json`, `handoff/score.py`, `handoff/common.py`, `data/history.npz` and the final predictions. Also list every model file and the chosen settings. Don't rebuild `history.npz` after freezing.
- **`FINAL_ATTEMPT.json` is written beside `FREEZE.json` before any final data is requested.** Mistakes caught earlier, such as a wrong file shape, don't use up the attempt. Its `stage` shows how far the run got: started, downloaded or scored.
- Once that file exists, the scorer refuses to run again. **Never delete, move or edit it.** If a run stops partway, report the stage and the error. Only Jackson can approve another attempt, and the first record must be kept.
- This stops accidents. It can't stop someone who works around it, so the commit history matters too.
- **If the final command stops after the download, don't open the data file.**

## Limits to state in the report

- The final week is only seven neighboring days in one summer. The 50,000 histories share those days, so they aren't 50,000 independent tests. Report each day.
- The confirmation weeks were used in Ellis's earlier checks. They aren't untouched.
- Ellis also saw the final file's overall hourly averages during the integrity check, but tested no forecast on it.
- Every training history has at least five days with a stockout, which suggests the publisher filtered them. The final week may behave differently.
- Every history is complete, so "Not enough history" won't appear or be tested here.
- These are 2024 delivery-warehouse records from China, not live stock in walk-in stores.
