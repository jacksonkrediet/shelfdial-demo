# Step 1 report: sections A to C, and the final evaluation

**From:** Claude Code | **For:** Ellis, to review | **Date:** December 25, 2026 | **Frozen at:** commit `a6dd76a`

## Final result, June 26 to July 2

**The frozen forecast passes all five marks.** It ran once, on December 25, 2026, as Jackson authorized. `FINAL_ATTEMPT.json` says "scored". Nothing in the model, marks or displayed items changed.

| Pass mark (judged unrounded) | Needed | Final week |
|---|---|---|
| 1. Error below time alone | 3%, and 5 of 7 days | 4.331367990958501%, 7 days |
| 2. Average gap, points | within 5 | -0.8078625286678021 |
| 2. Evening gap, points | within 7 | -2.3835043930193867 |
| 2. Calibration error, points | at most 5 | 0.8297997362959253 |
| 3. High in stock | 90% | 92.99458442252693% |
| 3. High in stock, evening | 80% | 91.28074985180793% |
| 4. Labels in order | every day | yes |
| 5. Evening trip gain, points | 6 | 7.481809523809535 |

Columns are explained under "Each confirmation day".

| Day | Error below time | Gap | Evening gap | High | Medium | Low | Evening High | Empty trips: ours / item history |
|---|---|---|---|---|---|---|---|---|
| Wed, June 26 | 5.4% | -1.7 | -3.1 | 93.9% | 76.1% | 54.9% | 95.1% | 22.6 / 24.7 |
| Thu, June 27 | 4.6% | -3.5 | -6.3 | 95.1% | 77.5% | 60.6% | 95.0% | 20.9 / 22.5 |
| Fri, June 28 | 1.5% | -5.8 | **-10.6** | 95.2% | 81.0% | 67.4% | 95.1% | 19.0 / 19.8 |
| Sat, June 29 | 4.0% | -3.5 | -8.3 | 94.1% | 78.1% | 62.1% | 94.3% | 20.3 / 20.8 |
| Sun, June 30 | 6.3% | 4.5 | 5.9 | 91.1% | 66.8% | 46.3% | 89.4% | 32.4 / 32.9 |
| Mon, July 1 | 4.6% | 1.8 | 2.0 | 91.3% | 71.3% | 51.7% | 88.8% | 29.3 / 29.8 |
| Tue, July 2 | 3.2% | 2.7 | 3.8 | 90.4% | 70.3% | 52.0% | 81.4% | 33.0 / 33.2 |

| Label, whole week | All hours: used / forecast / actual | Evening: used / forecast / actual |
|---|---|---|
| High | 46.6% / 92.9% / 93.0% | 5.1% / 89.2% / 91.3% |
| Medium | 42.1% / 74.2% / 74.4% | 64.9% / 69.4% / 70.4% |
| Low | 11.3% / 50.8% / 56.4% | 29.9% / 50.7% / 56.0% |

**The 18 displayed items did worse than the whole on most measures.** This is descriptive and can't change the verdict. Eighteen items are too few to judge the method, but these are the ones the page will show.

| Measure, whole week | 18 displayed | All 50,000 |
|---|---|---|
| Actually in stock | 90.5% | 81.1% |
| Error below time alone | 2.6% | 4.3% |
| Error below item history | **-6.3% (worse)** | 3.4% |
| Average gap, points | -6.8 | -0.8 |
| Evening gap, points | **-11.1** | -2.4 |
| Calibration error, points | 6.8 | 0.8 |
| High in stock | 95.3% | 93.0% |
| High in stock, evening | 92.9% | 91.3% |
| Evening trip gain, points | **-1.1** | 7.5 |

**Plainly:**

- **The gain is modest.** Error is 4.3% below time of day and 3.4% below item history. In the evening, that is 0.92 fewer empty trips per 100 than item history, visiting the best-rated half.
- **Daily gaps partly cancel out.** Forecasts were too low from Wednesday to Saturday and too high from Sunday to Tuesday. The weekly gap looks better than most single days.
- **Low was too pessimistic,** by 5.6 points.
- **Products in 10 stores or fewer gain only 1.1%** over time of day, and never rate High in the evening.
- **For the displayed items, the forecasts were too low,** and ranking them by forecast didn't help evening trips.
- **A pass covers one new week in one summer.** It doesn't prove accuracy today, in other seasons or in walk-in stores.

**Tests now:** 10 of 11 pass. `test_final_file_is_not_here` fails, as expected, because the final file is now on the computer. It was left alone. Results are in `results/final*`, and the displayed-item comparison is in `results/final_display.json`.

*Everything below was written before the final run, except the test count under "Evidence".*

## Verdict before the final run

**Both confirmation weeks pass all five marks.** The forecast for June 26 to July 2 is frozen. The final week has not been downloaded or scored. Two cautions: the same settings **fail one mark on tuning week tune2**, and the chosen forecast relies little on an item's own record.

| Pass mark (judged unrounded) | Needed | confirm1, June 12 to 18 | confirm2, June 19 to 25 |
|---|---|---|---|
| 1. Error below time alone | 3%, and 5 of 7 days | 5.873799910111366%, 7 days | 4.991287491457486%, 7 days |
| 2. Average gap, points | within 5 | 2.4835008758185118 | -0.06964689766041365 |
| 2. Evening gap, points | within 7 | 4.479206336448172 | 0.2765658434320861 |
| 2. Calibration error, points | at most 5 | 2.483500875818515 | 0.437998957942695 |
| 3. High in stock | 90% | 92.17372099956934% | 92.93858197540482% |
| 3. High in stock, evening | 80% | 91.58014507182479% | 89.62767505481072% |
| 4. Labels in order | every day | yes | yes |
| 5. Evening trip gain, points | 6 | 9.456095238095251 | 7.792666666666648 |

## Method and tuning

The usual rate at that hour, adjusted for the product, then the store, then blended with the item's own record. Average Brier score on tune1 to tune4 (lower is better). Column heads give days of history, then the product and store weights:

| Pooled weight | 14 days, 200/500 | 14 days, 1,000/2,000 | 28 days, 200/500 | 28 days, 1,000/2,000 |
|---|---|---|---|---|
| 14 | 0.127886 | 0.127364 | 0.129368 | 0.129113 |
| 28 | 0.126968 | 0.126458 | 0.128518 | 0.128204 |
| 56 | 0.126756 | 0.126322 (lowest) | 0.128118 | 0.127789 |
| 112 | 0.126871 | 0.126521 | 0.128122 | 0.127814 |
| 224 | 0.127035 | **0.126747 (chosen)** | 0.128285 | 0.128007 |
| 448 | 0.127155 | 0.126904 | 0.128440 | 0.128186 |

The chosen row is within 0.0005 of the lowest and has the most pooling, as the tie rule says. **The correction was not kept:** on tune2 to tune4 it raised the average Brier score from 0.12708 to 0.12775 and calibration error from 1.67 to 2.90 points.

| Brier score | tune1 | tune2 | tune3 | tune4 | confirm1 | confirm2 |
|---|---|---|---|---|---|---|
| Global, 28 days | 0.14493 | 0.14520 | 0.13601 | 0.15289 | 0.16039 | 0.15668 |
| Time of day, 28 days | 0.13332 | 0.13269 | 0.12573 | 0.14097 | 0.14574 | 0.14290 |
| Item history, 28 days | 0.13121 | 0.13128 | 0.12600 | 0.14118 | 0.14105 | 0.14144 |
| Item history, 14 days | 0.13498 | 0.13322 | 0.12826 | 0.14347 | 0.14354 | 0.14457 |
| **Chosen method** | **0.12576** | **0.12429** | **0.12020** | **0.13674** | **0.13718** | **0.13577** |
| Below time of day | 5.67% | 6.33% | 4.40% | 3.002% | 5.87% | 4.99% |
| All five marks | pass | **fails 3** | pass | pass | pass | pass |

Both 28-day baselines match the reference scores within 0.00002 in all six weeks.

## Each confirmation day

Gaps are forecast minus actual, in points. High, Medium and Low show the actual in-stock rate. Empty trips are per 100, from 6 to 8:59 PM, visiting the best-rated half.

| Day | Error below time | Gap | Evening gap | High | Medium | Low | Evening High | Empty trips: ours / item history |
|---|---|---|---|---|---|---|---|---|
| Wed, June 12 | 6.7% | -1.0 | -0.9 | 94.2% | 75.6% | 50.2% | 97.4% | 20.6 / 22.1 |
| Thu, June 13 | 6.3% | -0.9 | -0.7 | 94.1% | 75.5% | 50.2% | 94.5% | 22.2 / 22.6 |
| Fri, June 14 | 5.7% | -0.9 | -2.0 | 93.4% | 76.2% | 51.7% | 91.6% | 20.2 / 21.7 |
| Sat, June 15 | 6.0% | 5.1 | 7.5 | 90.5% | 66.9% | 41.1% | 89.4% | 28.7 / 29.5 |
| **Sun, June 16** | 5.4% | **8.7** | **13.7** | 88.7% | 61.5% | 36.0% | 88.1% | 33.7 / 34.9 |
| Mon, June 17 | 6.4% | 3.7 | 8.2 | 92.4% | 68.4% | 39.7% | 91.3% | 28.7 / 30.5 |
| Tue, June 18 | 5.0% | 2.7 | 5.6 | 92.0% | 70.2% | 45.1% | 88.6% | 29.1 / 29.8 |
| Wed, June 19 | 7.0% | 0.6 | 3.2 | 93.9% | 73.1% | 46.1% | 91.4% | 26.9 / 28.0 |
| Thu, June 20 | 5.1% | -1.9 | -3.8 | 93.7% | 76.4% | 56.6% | 89.7% | 22.0 / 23.0 |
| Fri, June 21 | 2.1% | -4.0 | -5.8 | 94.9% | 78.9% | 61.7% | 91.8% | 22.3 / 22.8 |
| Sat, June 22 | 3.5% | -0.4 | -1.7 | 92.5% | 74.1% | 57.6% | 89.4% | 27.4 / 27.4 |
| Sun, June 23 | 5.5% | 3.9 | 5.8 | 90.6% | 68.5% | 47.3% | 84.9% | 32.8 / 33.6 |
| Mon, June 24 | 4.9% | 0.3 | 1.3 | 92.4% | 74.0% | 51.2% | 93.0% | 28.3 / 28.8 |
| Tue, June 25 | 6.2% | 1.0 | 2.9 | 92.6% | 73.2% | 47.7% | 87.2% | 28.5 / 29.4 |

| Label, whole week | confirm1: used / forecast / actual | confirm2: used / forecast / actual |
|---|---|---|
| High | 51.7% / 92.7% / 92.2% | 46.8% / 92.7% / 92.9% |
| Medium | 41.6% / 74.6% / 70.6% | 42.4% / 74.4% / 74.0% |
| Low | 6.7% / 53.3% / 44.9% | 10.8% / 51.3% / 52.6% |
| High, evening only | 4.7% / 88.1% / 91.6% | 4.9% / 89.2% / 89.6% |
| Medium, evening only | 76.3% / 71.5% / 67.5% | 65.6% / 70.2% / 69.0% |
| Low, evening only | 19.0% / 53.3% / 45.2% | 29.5% / 51.5% / 53.2% |

**Against item history, the evening gain is small:** 1.14 and 0.71 fewer empty trips per 100 at the 50% level, and only 0.06 on June 22. Visiting everything gives 35.6 and 34.7 empty trips per 100. The 25% and 75% levels are in `results/`.

## Where it fails

- **tune2 fails mark 3.** Evening High was in stock 78.30% of the time; the mark is 80%. tune4 only just clears mark 1, at 3.00226%. Neither week is a gate, but the final week could miss either mark.
- **One forecast covers all seven days, so bad days are missed.** On Sunday, June 16, evening forecasts were 13.7 points too high.
- **High is rare in the evening,** about 5% of forecasts, so its evening result rests on few items.
- **Products in 10 stores or fewer gain little:** 2.1% and 1.8% below time alone, and never rated High in the evening.
- **The item's own record counts for only 6% of the blend** (14 days against a weight of 224). Most of what separates items is the product. A reason line that credits "this item's last 28 days" would mislead: the window is 14 days, and that record moves the answer very little. This affects section D.

## Limits

- The final week is seven neighboring days in one summer. The 50,000 histories share those days, so they aren't 50,000 independent tests.
- The confirmation weeks were used in Ellis's earlier checks, so they aren't untouched. Ellis also saw the final file's overall hourly averages, but tested no forecast on it.
- Every training history has at least five days with a stockout, which suggests filtering. The final week may behave differently.
- Every history is complete, so "Not enough history" isn't tested.
- These are 2024 delivery-warehouse records from China, not live stock in walk-in stores.

## Choices P06.5 left open

These were fixed in commit `940bce2`, before tuning, and are listed at the top of `model.py`. The main ones: weight pairs mean product, then store; a store is compared with what its product mix predicts; the global baseline uses 28 days; the correction is judged on tune2 to tune4. **Ellis should check these readings.**

**Display list:** city 0, stores 35, 231 and 536, products 4, 140, 201, 300, 422 and 486. Seed 20261224, from 4,516,830 qualifying sets, without looking at stock or accuracy.

**Idea, not pursued:** both Sundays were overestimated, so day of week may matter.

## Evidence

All 11 leakage tests passed before the final run (`Ran 11 tests ... OK`); see above for now. They cover scrambled future days, fields read, tuning weeks only, the refit refusal, the sealed final file and explanations that add up. Details by hour and group are in `results/*.json`. After `handoff/prepare_data.py`, this rebuilds every number and compares it with the saved files, from inside `prediction/`. It last matched all 36 files exactly:

```
.venv/Scripts/python.exe run.py reproduce
```

That needs identical files, so tiny rounding differences make it fail on some computers, such as Linux. This rebuilds the same 36 files and compares the values instead: within 1e-9 in the JSON files and 1e-6 in `final.npz`, with everything else exact.

```
.venv/Scripts/python.exe check_reproduction.py
```

**Reviewed by Ellis on Linux, December 26, 2026:** one field, `predictions_sha256`, is exempt from the exact match, as Jackson approved on December 26, 2026. It covers a forecast file's bytes, which record the operating system. The output says how many differ, why, and which original forecast files were available to check.

Tests: `.venv/Scripts/python.exe -m unittest discover -s tests -v`
