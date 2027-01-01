"""Collects one recorded walking trial, one pyloric run and all result tables into web/data.js."""
import json
import statistics as st
from pathlib import Path

import numpy as np

from neurolobster.body import LEGS
from neurolobster.metrics import summarise
from neurolobster.stg import PyloricNetwork, analyse
from neurolobster.walker import Params, Walker

ROOT = Path(__file__).resolve().parent.parent
R = ROOT / "results"
read = lambda n: json.loads((R / n).read_text())


def r(a, n=3):
    return np.round(np.asarray(a, float), n).tolist()


def pick_network(e1):
    """The strictly pyloric sampled network closest to the experimental means (z-score distance)."""
    ex = e1["experiment"]
    d = lambda row: sum(((row["f"][k] - m) / s) ** 2 for k, (m, s) in ex.items())
    return min(e1["pyloric_rows"], key=d)


def hero(net):
    T0, T = 8.0, 25.0
    w = Walker(Params(k_fb=0.25, k_c=0.75), seed=3)
    log = w.run(T0 + T + 0.2)
    k = (log.t >= T0) & (log.t < T0 + T + 0.1)
    k = np.where(k)[0][::2]  # 50 Hz
    q = log.qpos[k].copy()
    q[:, :2] -= q[0, :2]
    t, v = PyloricNetwork(tuple(net["cells"]), tuple(net["syn"])).run(33.2, sample_ms=2.0)
    kv = t >= 8.0
    return dict(
        hz=50, seed=3, k_fb=0.25, k_c=0.75, legs=LEGS, weight_N=round(w.weight, 4),
        pos=r(q[:, :3], 5), quat=r(q[:, 3:7], 5),
        joints=r(np.degrees(q[:, w.qadr.ravel()]), 1), load=r(log.load[k] * 1000, 0), swing=r(log.swing[k], 2),
        v_hz=500, v=r(v[:, kv][:, : int(25.1 * 500)], 0), summary=summarise(log, 10.0),
        net=dict(cells=net["cells"], syn=net["syn"], features=net["f"], cv=analyse(t, v).period_cv),
    )


def boot(x, seed=0):
    x = np.asarray(x, float)
    b = np.random.default_rng(seed).choice(x, (4000, len(x))).mean(1)
    return [float(x.mean()), float(np.percentile(b, 2.5)), float(np.percentile(b, 97.5))]


def phase_consistency(rows):
    """Do different seeds settle on the same neighbour phases? 1 = same gait every time."""
    a = np.array([x["ipsi_phase"] + x["contra_phase"] for x in rows if x["ok"]], float)
    return float(np.nanmean(abs(np.nanmean(np.exp(2j * np.pi * a), axis=0))))


def tables(out):
    s = read("walk_sweep.json")
    g = sorted({x["k_fb"] for x in s})
    cell = lambda f, c: [x for x in s if x["k_fb"] == f and x["k_c"] == c]
    out["sweep"] = dict(g=g, **{m: [[boot([x[m] for x in cell(f, c)]) for f in g] for c in g]
                                for m in ("slip", "sync", "speed", "period", "support")},
                        same=[[phase_consistency(cell(f, c)) for f in g] for c in g])
    out["sweep"]["corner"] = {n: dict(ipsi=[p for x in cell(f, c) for p in x["ipsi_phase"] if p == p],
                                      contra=[p for x in cell(f, c) for p in x["contra_phase"] if p == p])
                              for n, (f, c) in dict(none=(0, 0), central=(0, .75), feedback=(.75, 0), both=(.75, .75)).items()}
    c = read("walk_mismatch.json")
    sds = sorted({x["sigma_drive"] for x in c})
    out["mismatch"] = dict(sd=sds, rows={n: [{m: boot([x[m] for x in c if x["tag"] == f"{sd}|{n}"]) for m in ("slip", "speed")} for sd in sds]
                                         for n in ("cut", "body", "nerves", "both", "weak")})
    l = read("walk_lesion.json")
    out["lesion"] = {}
    for x in l:
        cn, ln = x["tag"].split("|")
        out["lesion"].setdefault(cn, {}).setdefault(ln, []).append(x)
    out["lesion"] = {cn: {ln: {m: boot([x[m] for x in v]) for m in ("speed", "slip", "support")} | dict(values=[x["speed"] for x in v])
                          for ln, v in d.items()} for cn, d in out["lesion"].items()}
    b = read("walk_robust.json")
    out["robust"] = [dict(name=n, ok=sum(x["ok"] for x in b if x["tag"] == n), n=sum(x["tag"] == n for x in b),
                          **{m: boot([x.get(m, 0) for x in b if x["tag"] == n]) for m in ("speed", "slip", "period", "yaw_rate")})
                     for n in dict.fromkeys(x["tag"] for x in b)]
    w = read("walk_buoyancy.json")
    bs = sorted({float(x["tag"].split("|")[0]) for x in w})
    out["buoyancy"] = dict(b=bs, weight=[1 - b for b in bs], rows={
        f"{cal}|{cn}": [{m: boot([x[m] for x in w if x["tag"] == f"{b}|{cal}|{cn}"]) for m in ("slip", "speed", "support")} for b in bs]
        for cal in ("adaptive", "fixed") for cn in ("feedback", "both")})
    return


if __name__ == "__main__":
    e1 = read("e1_pyloric.json")
    net = pick_network(e1)
    e1["rows"] = [r["f"] for r in e1.pop("pyloric_rows")]
    data = dict(hero=hero(net), e0=read("e0_v1_audit.json"), e1=e1)
    try:
        tables(data)
    except FileNotFoundError as e:
        print("missing", e.filename)
    clean = json.dumps(data, separators=(",", ":")).replace("NaN", "null")
    (ROOT / "web").mkdir(exist_ok=True)
    (ROOT / "web/data.js").write_text("export default " + clean + "\n")
    print("web/data.js", len(clean) // 1024, "kB")
    print(json.dumps(data["hero"]["net"]), data["hero"]["summary"])
