"""Shared loading code. Status in the source file: 1 = OUT of stock, 0 = in stock."""
import hashlib
import json
import urllib.request
from pathlib import Path

import numpy as np
import pyarrow.parquet as pq

HERE = Path(__file__).resolve().parent
CONTRACT = json.loads((HERE / "contract.json").read_text(encoding="utf-8"))
FIRST_HOUR, LAST_HOUR = CONTRACT["hours"]


def sha256(path):
    digest = hashlib.sha256()
    with open(path, "rb") as f:
        while block := f.read(1 << 20):
            digest.update(block)
    return digest.hexdigest()


def fetch(split, folder):
    """Download one split if needed and refuse it unless the checksum matches."""
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"{split}.parquet"
    if not path.exists():
        partial = path.with_suffix(".partial")
        urllib.request.urlretrieve(CONTRACT["dataset"]["base_url"] + path.name, partial)
        partial.replace(path)
    if sha256(path) != CONTRACT["dataset"][f"{split}_sha256"]:
        raise SystemExit(f"{path} does not match the published checksum. Stop and report it.")
    return path


def load_split(path):
    """Return sorted arrays. in_stock has shape (histories, days, hours)."""
    keys = ["store_id", "product_id", "city_id", "dt"]
    table = pq.read_table(path, columns=keys + ["hours_stock_status", "stock_hour6_22_cnt"])
    store, product, city = (table[k].to_numpy() for k in keys[:3])
    day = np.array(table["dt"].to_pylist(), dtype="datetime64[D]")
    status = table["hours_stock_status"].combine_chunks()
    if hasattr(status, "chunks"):
        status = status.chunk(0)
    status = status.flatten().to_numpy().reshape(-1, 24).astype(np.uint8)

    if not np.isin(status, (0, 1)).all():
        raise SystemExit("Unexpected stock status value.")
    if not (status[:, 6:22].sum(axis=1) == table["stock_hour6_22_cnt"].to_numpy()).all():
        raise SystemExit("1 does not mean out of stock in this file. Stop and report it.")

    order = np.lexsort((day, product, store))
    days = np.unique(day)
    n = len(order) // len(days)
    grid = lambda a: a[order].reshape(n, len(days))
    if not (grid(day) == days).all() or not (np.diff(days).astype(int) == 1).all():
        raise SystemExit("A history has missing or repeated days.")
    for ids in (grid(store), grid(product), grid(city)):
        if not (ids == ids[:, :1]).all():
            raise SystemExit("Histories are not aligned.")
    window = status[order][:, FIRST_HOUR:LAST_HOUR + 1]
    return {
        "in_stock": (1 - window).reshape(n, len(days), -1).astype(np.uint8),
        "store": grid(store)[:, 0], "product": grid(product)[:, 0], "city": grid(city)[:, 0],
        "days": days,
    }
