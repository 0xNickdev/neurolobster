"""E1. Does an independent re-implementation reproduce the pyloric database of Prinz et al. (2004)?

Draws networks uniformly from their grid (150 cell triplets, seven synapses) and
compares the pyloric-like and pyloric fractions with the published 20 % and 2.2 %.
"""
import argparse
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

from neurolobster.stg import EXPERIMENT, MEMBRANE, SYNAPSES, PyloricNetwork, analyse

OUT = Path(__file__).resolve().parent.parent / "results"
AB, LP, PY = ([c for c in MEMBRANE if c.startswith(p)] for p in ("AB", "LP", "PY"))
G = [0, 3, 10, 30, 100]
G_PY = [0, 1, 3, 10, 30, 100]


def draw(rng):
    cells = (AB[rng.integers(len(AB))], LP[rng.integers(len(LP))], PY[rng.integers(len(PY))])
    syn = tuple(int(rng.choice(G_PY if name.endswith("PY") else G)) for name, *_ in SYNAPSES)
    return cells, syn


def one(job):
    cells, syn = job
    st = analyse(*PyloricNetwork(cells, syn).run(12.0))
    return dict(cells=cells, syn=syn, like=st.pyloric_like, pyloric=st.pyloric, cv=st.period_cv, f=st.features)


def wilson(k, n, z=1.96):
    p = k / n
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * np.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return [c - h, c + h]


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("-n", type=int, default=3000)
    ap.add_argument("--workers", type=int, default=4)
    a = ap.parse_args()
    rng = np.random.default_rng(2004)
    PyloricNetwork().run(0.1)
    with ThreadPoolExecutor(a.workers) as ex:
        rows = list(ex.map(one, [draw(rng) for _ in range(a.n)]))
    like = [r for r in rows if r["like"]]
    pyl = [r for r in rows if r["pyloric"]]
    OUT.mkdir(exist_ok=True)
    out = dict(
        n=a.n, seed=2004,
        like=len(like), like_ci=wilson(len(like), a.n), like_published=4047375 / 20250000,
        pyloric=len(pyl), pyloric_ci=wilson(len(pyl), a.n), pyloric_published=452516 / 20250000,
        experiment=EXPERIMENT,
        like_periods=[round(r["f"]["period"], 3) for r in like],
        pyloric_rows=pyl,
    )
    (OUT / "e1_pyloric.json").write_text(json.dumps(out))
    print({k: out[k] for k in list(out)[:8]})
