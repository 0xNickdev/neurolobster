"""Gait measures. All are computed from the simulated body and ignore a settling period."""
from __future__ import annotations

import numpy as np

from .walker import ADJ, Log, N


def onsets(t, sw):
    """Swing onsets with hysteresis (on > 0.6, re-arm < 0.4)."""
    out, armed = [], sw[0] < 0.4
    for ti, s in zip(t, sw):
        if armed and s > 0.6:
            out.append(ti)
            armed = False
        elif s < 0.4:
            armed = True
    return np.array(out)


def phase(t, on):
    """Phase in cycles, linear between swing onsets; NaN outside."""
    if len(on) < 3:
        return np.full(len(t), np.nan)
    return np.interp(t, on, np.arange(len(on)), left=np.nan, right=np.nan)


def pair_stats(ph, i, j):
    d = (ph[:, j] - ph[:, i]) * 2 * np.pi
    d = d[np.isfinite(d)]
    if len(d) < 50:
        return 0.0, np.nan
    z = np.exp(1j * d).mean()
    return float(abs(z)), float(np.angle(z) / (2 * np.pi) % 1)


def slip_rate(t, ph, i, j):
    """Drift between two legs in cycles per minute: 0 for coupled legs, the frequency gap otherwise."""
    d = ph[:, j] - ph[:, i]
    ok = np.isfinite(d)
    return float(abs(np.polyfit(t[ok], d[ok], 1)[0]) * 60) if ok.sum() > 50 else np.nan


def summarise(log: Log, burn: float = 5.0) -> dict:
    alive = [i for i in range(N) if i not in log.extra.get("dead", [])]
    k = log.t >= burn
    if not log.ok or k.sum() < 100:
        return dict(ok=False, speed=0.0, sync=0.0, support=0.0)
    t, xy = log.t[k], log.qpos[k, :2]
    dur = t[-1] - t[0]
    disp = xy[-1] - xy[0]
    q = log.qpos[k][:, 3:7]
    yaw = np.unwrap(np.arctan2(2 * (q[:, 0] * q[:, 3] + q[:, 1] * q[:, 2]), 1 - 2 * (q[:, 2] ** 2 + q[:, 3] ** 2)))
    v = np.gradient(xy, t, axis=0)
    fwd = v[:, 0] * np.cos(yaw) + v[:, 1] * np.sin(yaw)
    on = [onsets(t, log.swing[k][:, i]) for i in range(N)]
    ph = np.stack([phase(t, o) for o in on], 1)
    pairs = [(i, j) for i in alive for j in alive if i < j and ADJ[i, j] > 0]
    st = {(i, j): pair_stats(ph, i, j) for i, j in pairs}
    per = np.concatenate([np.diff(on[i]) for i in alive]) if any(len(on[i]) > 1 for i in alive) else np.array([np.nan])
    down = log.load[k][:, alive] > 0.02 * log.load[k].sum(1).mean()
    return dict(
        ok=True,
        speed=float(fwd.mean() * 100),  # cm/s along the body axis
        disp=float(np.hypot(*disp) * 100),
        yaw_rate=float(np.degrees(yaw[-1] - yaw[0]) / dur),
        sync=float(np.mean([s[0] for s in st.values()])) if st else 0.0,  # phase locking of neighbours, 0..1
        slip=float(np.nanmean([slip_rate(t, ph, i, j) for i, j in pairs])),  # cycles/min, neighbours
        ipsi_phase=[st[p][1] for p in pairs if p[1] - p[0] == 1],
        contra_phase=[st[p][1] for p in pairs if p[1] - p[0] == 4],
        period=float(np.nanmean(per)),
        duty=float(1 - (log.swing[k][:, alive] > 0.5).mean()),
        support=float(down.sum(1).mean()),
        support_min=int(down.sum(1).min()),
        bob=float(log.qpos[k, 2].std() * 1000),  # mm
        roll_pitch=float(np.degrees(np.sqrt((2 * q[:, 1]) ** 2 + (2 * q[:, 2]) ** 2).mean())),
        power_mW=float(log.power[k].mean() * 1000),
    )
