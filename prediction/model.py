"""StockSignal's pooled availability estimate (P06.5 v1.1). Status here: 1 = in stock.

In one sentence: start from how often everything is in stock at that hour, adjust for this
product and this store, then blend in the item's own recent record.

Everything adds up on the log-odds scale:
  usual + product adjustment + store adjustment + item adjustment + correction = final chance

Details P06.5 leaves open, fixed here before any tuning was run:
- Each weight pair is (product weight, store weight), in item-days.
- The product comes first. The store is then compared with what its own mix of products
  predicts, so a store isn't credited or blamed twice for the products it carries.
- A history's own days also count inside its product and store totals.
- "Within 0.0005" means within 0.0005 of the lowest average Brier score. Among those, prefer
  more days of history, then the larger pooled-estimate weight, then the larger weight pair.
- The correction is judged on tune2 to tune4, because tune1 has no earlier week to fit on.
- It is fitted by maximum likelihood on the weekly in-stock shares.
"""
from itertools import product as combinations

import numpy as np

MODEL_FIELDS = ("in_stock", "store", "product", "days")  # nothing else is ever read
FIRST_HOUR = 7
PERIODS = {"7 to 11 AM": slice(0, 5), "noon to 4 PM": slice(5, 10), "5 to 9 PM": slice(10, 15)}
TUNING = ("tune1", "tune2", "tune3", "tune4")
CONFIRMATION = ("confirm1", "confirm2")
GRID = [{"history_days": d, "product_weight": k[0], "store_weight": k[1], "pooled_weight": w}
        for d, k, w in combinations((14, 28), ((200, 500), (1000, 2000)), (14, 28, 56, 112, 224, 448))]
TIE = 0.0005


def load_history(path):
    with np.load(path) as f:
        return {name: f[name] for name in MODEL_FIELDS}


def logit(p):
    return np.log(p) - np.log1p(-p)


def sigmoid(x):
    return 1 / (1 + np.exp(-x))


def past(history, start, window):
    """The last `window` days strictly before `start`."""
    keep = np.flatnonzero(history["days"] < np.datetime64(start))[-window:]
    if len(keep) != window:
        raise ValueError(f"Fewer than {window} days before {start}.")
    return history["in_stock"][:, keep]


def outcomes(history, start):
    """Share of the seven days from `start` each history was in stock, by hour."""
    at = int(np.flatnonzero(history["days"] == np.datetime64(start))[0])
    week = history["in_stock"][:, at:at + 7]
    if week.shape[1] != 7:
        raise ValueError(f"The week from {start} is incomplete.")
    return week.mean(axis=1)


def brier(p, actual):
    return float((p * p - 2 * p * actual + actual).mean())


# Baselines -----------------------------------------------------------------------------------

def baseline(history, start, name):
    window = 14 if name == "item_history_14" else 28
    recent = past(history, start, window)
    shape = (recent.shape[0], recent.shape[2])
    if name == "global":
        return np.full(shape, recent.mean())
    if name == "time_only":
        return np.broadcast_to(recent.mean(axis=(0, 1)), shape).copy()
    return recent.mean(axis=1)


BASELINES = ("global", "time_only", "item_history_28", "item_history_14")


# Pooled estimate -----------------------------------------------------------------------------

def group_sum(values, group, count):
    return np.stack([np.bincount(group, values[:, h], count) for h in range(values.shape[1])], axis=1)


def forecast(history, start, settings, correction=None):
    """Return the chance for every history and hour, with the parts that explain it."""
    recent = past(history, start, settings["history_days"])
    n, days, _ = recent.shape
    own = recent.sum(axis=1, dtype=np.float64)
    usual = own.sum(axis=0) / (n * days)

    _, product = np.unique(history["product"], return_inverse=True)
    item_days = np.bincount(product)[:, None] * days
    weight = settings["product_weight"]
    product_rate = (group_sum(own, product, len(item_days)) + weight * usual) / (item_days + weight)
    product_part = (logit(product_rate) - logit(usual))[product]

    _, store = np.unique(history["store"], return_inverse=True)
    item_days = np.bincount(store)[:, None] * days
    weight = settings["store_weight"]
    expected = group_sum(product_rate[product], store, len(item_days)) * days / item_days
    store_rate = (group_sum(own, store, len(item_days)) + weight * expected) / (item_days + weight)
    store_part = (logit(store_rate) - logit(expected))[store]

    pooled = sigmoid(logit(usual) + product_part + store_part)
    weight = settings["pooled_weight"]
    blended = (own + weight * pooled) / (days + weight)
    item_part = logit(blended) - logit(pooled)

    corrected = apply_correction(blended, correction)
    return {"p_in_stock": corrected, "usual_rate": usual, "product_log_odds": product_part,
            "store_log_odds": store_part, "item_log_odds": item_part,
            "correction_log_odds": logit(corrected) - logit(blended),
            "own_days_in_stock": own.astype(np.uint8)}


def total_log_odds(parts):
    return logit(parts["usual_rate"]) + sum(
        parts[k] for k in ("product_log_odds", "store_log_odds", "item_log_odds", "correction_log_odds"))


# Correction ----------------------------------------------------------------------------------

def apply_correction(p, correction):
    if correction is None:
        return p
    out = np.empty_like(p)
    for name, hours in PERIODS.items():
        shift, slope = correction[name]
        out[:, hours] = sigmoid(shift + slope * logit(p[:, hours]))
    return out


def fit_correction(forecasts, actuals):
    """Two numbers per period: log-odds = shift + slope x log-odds of the forecast."""
    result = {}
    for name, hours in PERIODS.items():
        x = np.concatenate([logit(p[:, hours]).ravel() for p in forecasts])
        y = np.concatenate([a[:, hours].ravel() for a in actuals])
        beta = np.array([0.0, 1.0])
        for _ in range(50):
            q = sigmoid(beta[0] + beta[1] * x)
            v = q * (1 - q)
            gradient = np.array([(y - q).sum(), ((y - q) * x).sum()])
            hessian = np.array([[v.sum(), (v * x).sum()], [(v * x).sum(), (v * x * x).sum()]])
            step = np.linalg.solve(hessian, gradient)
            beta = beta + step
            if np.abs(step).max() < 1e-10:
                break
        else:
            raise RuntimeError("The correction did not converge.")
        result[name] = [float(b) for b in beta]
    return result


# Choosing settings ---------------------------------------------------------------------------

def before(history, date):
    """Drop every day from `date` onward, so later code cannot see it."""
    keep = history["days"] < np.datetime64(date)
    return {**{k: history[k] for k in MODEL_FIELDS}, "in_stock": history["in_stock"][:, keep],
            "days": history["days"][keep]}


def choose(rows):
    best = min(r["mean_brier"] for r in rows)
    close = [r for r in rows if r["mean_brier"] - best <= TIE]
    return max(close, key=lambda r: (r["history_days"], r["pooled_weight"], r["product_weight"]))


def tune(history, folds, calibration_error):
    """Try the 24 combinations, then the one optional correction, on the tuning weeks only."""
    history = before(history, folds["confirm1"])
    actual = {w: outcomes(history, folds[w]) for w in TUNING}
    rows = []
    for settings in GRID:
        scores = {w: brier(forecast(history, folds[w], settings)["p_in_stock"], actual[w]) for w in TUNING}
        rows.append({**settings, **scores, "mean_brier": float(np.mean(list(scores.values())))})
    picked = choose(rows)
    settings = {k: picked[k] for k in GRID[0]}

    plain = {w: forecast(history, folds[w], settings)["p_in_stock"] for w in TUNING}
    trial = []
    for i, week in enumerate(TUNING[1:], start=1):
        earlier = TUNING[:i]
        fitted = fit_correction([plain[w] for w in earlier], [actual[w] for w in earlier])
        fixed = apply_correction(plain[week], fitted)
        trial.append({"week": week, "fitted_on": list(earlier), "correction": fitted,
                      "brier_without": brier(plain[week], actual[week]), "brier_with": brier(fixed, actual[week]),
                      "calibration_error_without": float(calibration_error(plain[week], actual[week])),
                      "calibration_error_with": float(calibration_error(fixed, actual[week]))})
    mean = {k: float(np.mean([t[k] for t in trial])) for k in trial[0] if k.startswith(("brier", "calib"))}
    keep = (mean["brier_with"] < mean["brier_without"]
            and mean["calibration_error_with"] < mean["calibration_error_without"])
    correction = fit_correction([plain[w] for w in TUNING], [actual[w] for w in TUNING]) if keep else None
    return {"settings": settings, "correction": correction}, {
        "combinations": rows, "chosen": settings, "correction_trial": trial,
        "correction_average": mean, "correction_kept": keep}
