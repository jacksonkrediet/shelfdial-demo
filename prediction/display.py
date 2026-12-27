"""Pick the 3 stores and 6 products the page will show (Ellis's amendment 4).

Uniformly at random, with a recorded seed, from every set of three stores in one city that
share at least six products. It never reads stock status, forecasts or results.
"""
import numpy as np

SEED = 20261224  # the date the plan was approved


def pick(path, seed=SEED):
    with np.load(path) as f:
        store, product, city = f["store"], f["product"], f["city"]
    stores, s = np.unique(store, return_inverse=True)
    products, p = np.unique(product, return_inverse=True)
    carries = np.zeros((len(stores), len(products)), np.float32)
    carries[s, p] = 1
    home = np.zeros(len(stores), city.dtype)
    home[s] = city
    if not (home[s] == city).all():
        raise SystemExit("A store appears in more than one city. Stop and ask.")

    found = []
    for c in np.unique(home):
        members = np.flatnonzero(home == c)
        for i, a in enumerate(members):
            rest = members[i + 1:]
            shared = carries[rest] * carries[a]
            j, k = np.nonzero(np.triu(shared @ shared.T >= 6, 1))
            found.append(np.stack([np.full(len(j), a), rest[j], rest[k]], axis=1))
    found = np.concatenate(found)
    if not len(found):
        raise SystemExit("No three stores in one city share six products. Stop and ask Jackson.")

    rng = np.random.default_rng(seed)
    trio = found[rng.integers(len(found))]
    common = np.flatnonzero(carries[trio].all(axis=0))
    six = np.sort(rng.choice(common, 6, replace=False))
    row = {(a, b): i for i, (a, b) in enumerate(zip(s.tolist(), p.tolist()))}
    return {"seed": seed, "rule": "Uniform over all sets of three stores in one city sharing at least six products, "
                                  "then six of the shared products. No stock or accuracy data used.",
            "qualifying_sets": len(found), "city": int(home[trio[0]]), "products_shared": len(common),
            "stores": [int(stores[a]) for a in trio], "products": [int(products[b]) for b in six],
            "history_rows": [[row[int(a), int(b)] for b in six] for a in trio]}
