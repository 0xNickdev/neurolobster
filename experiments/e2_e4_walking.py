"""E2 gain sweep, E3 leg loss, E4 leg mismatch with a disconnected-load control, E5 numerical robustness,
E6 effective body weight (buoyancy) against load-sensor calibration.

  python experiments/e2_e4_walking.py mismatch|sweep|lesion|robust|buoyancy [--workers 5]
"""
import argparse
import json
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from neurolobster.metrics import summarise
from neurolobster.walker import Params, Walker

OUT = Path(__file__).resolve().parent.parent / "results"
SEEDS = 10
T, BURN = 60.0, 10.0  # long enough for uncoupled legs to drift apart by several cycles
CONDS = {"none": (0, 0), "central": (0, 0.75), "feedback": (0.5, 0), "both": (0.5, 0.75)}


def trial(job):
    kw, seed, tag, body, dt = job
    w = Walker(Params(**kw), seed=seed, **body)
    if dt:
        w.m.opt.timestep = dt
    log = w.run(T)
    return dict(tag=tag, seed=seed, **kw, **summarise(log, BURN))


def jobs(kind):
    if kind == "sweep":
        g = [0, 0.25, 0.5, 1.0]
        return [(dict(k_fb=a, k_c=b), s, "sweep", {}, 0) for a in g for b in g for s in range(8)]
    if kind == "lesion":
        les = {"intact": (), "L2": ("L2",), "L2+R3": ("L2", "R3"), "L2+L3": ("L2", "L3")}
        return [(dict(k_fb=f, k_c=c, lesion=l), 100 + s, f"{cn}|{ln}", {}, 0)
                for cn, (f, c) in CONDS.items() for ln, l in les.items() for s in range(SEEDS)]
    if kind == "mismatch":  # how different may the legs be? "cut" legs share no signal at all
        c = {"cut": dict(k_fb=0.5, k_c=0.0, load_source="self"), "body": dict(k_fb=0.5, k_c=0.0),
             "nerves": dict(k_fb=0.0, k_c=0.75), "both": dict(k_fb=0.5, k_c=0.75), "weak": dict(k_fb=0.25, k_c=0.75)}
        return [({**kw, "sigma_drive": sd}, 100 + s, f"{sd}|{n}", {}, 0)
                for sd in (0.0, 0.03, 0.06, 0.10, 0.15) for n, kw in c.items() for s in range(SEEDS)]
    if kind == "robust":
        base = dict(k_fb=0.25, k_c=0.75)
        v = [("baseline", {}, 0), ("dt 0.5 ms", {}, 0.0005), ("friction 0.5", dict(friction=0.5), 0),
             ("friction 1.3", dict(friction=1.3), 0), ("slope +5 deg", dict(slope_deg=5), 0),
             ("no buoyancy", dict(buoyancy=0.0), 0), ("buoyancy 0.80", dict(buoyancy=0.80), 0)]
        out = [(base, 300 + s, n, b, dt) for n, b, dt in v for s in range(6)]
        for n, kw in (("backward", dict(direction=-1.0)), ("turn", dict(turn=0.6)), ("turn right", dict(turn=-0.6))):
            out += [({**base, **kw}, 300 + s, n, {}, 0) for s in range(6)]
        return out
    if kind == "buoyancy":
        unit = Walker(Params()).weight / 8  # N per leg at the reference buoyancy
        return [(dict(k_fb=f, k_c=c, load_unit=u), 400 + s, f"{b}|{cal}|{cn}", dict(buoyancy=b), 0)
                for b in (0.0, 0.5, 0.80, 0.876, 0.94, 0.97) for cal, u in (("adaptive", 0.0), ("fixed", unit))
                for cn, f, c in (("feedback", 0.5, 0), ("both", 0.25, 0.75)) for s in range(SEEDS)]
    raise SystemExit(kind)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("kind")
    ap.add_argument("--workers", type=int, default=3)
    a = ap.parse_args()
    t0 = time.time()
    js = jobs(a.kind)
    with ProcessPoolExecutor(a.workers) as ex:
        rows = list(ex.map(trial, js, chunksize=4))
    OUT.mkdir(exist_ok=True)
    (OUT / f"walk_{a.kind}.json").write_text(json.dumps(rows))
    print(a.kind, len(rows), "trials", round(time.time() - t0), "s; failed", sum(not r["ok"] for r in rows))
