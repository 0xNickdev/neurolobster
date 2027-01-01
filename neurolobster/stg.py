"""Three-cell pyloric network of the stomatogastric ganglion (STG).

Re-implementation of the conductance-based model of Prinz, Bucher & Marder
(2004, Nat. Neurosci. 7:1345). Equations and constants were checked against the
MIT-licensed reference code github.com/mackelab/pyloric (Goncalves et al. 2020).

Cells: 0 = AB/PD (pacemaker), 1 = LP, 2 = PY.
Units: mV, ms, mS/cm^2, uF/cm^2, uM.
"""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
from numba import njit

CELLS = ("AB/PD", "LP", "PY")
CHANNELS = ("Na", "CaT", "CaS", "A", "KCa", "Kd", "H", "leak")

# Maximal conductances (mS/cm^2), Prinz et al. 2004, table 2.
MEMBRANE = {
    "AB/PD 1": (400, 2.5, 6, 50, 10, 100, 0.01, 0.00),
    "AB/PD 2": (100, 2.5, 6, 50, 5, 100, 0.01, 0.00),
    "AB/PD 3": (200, 2.5, 4, 50, 5, 50, 0.01, 0.00),
    "AB/PD 4": (200, 5.0, 4, 40, 5, 125, 0.01, 0.00),
    "AB/PD 5": (300, 2.5, 2, 10, 5, 125, 0.01, 0.00),
    "LP 1": (100, 0.0, 8, 40, 5, 75, 0.05, 0.02),
    "LP 2": (100, 0.0, 6, 30, 5, 50, 0.05, 0.02),
    "LP 3": (100, 0.0, 10, 50, 5, 100, 0.00, 0.03),
    "LP 4": (100, 0.0, 4, 20, 0, 25, 0.05, 0.03),
    "LP 5": (100, 0.0, 6, 30, 0, 50, 0.03, 0.02),
    "PY 1": (100, 2.5, 2, 50, 0, 125, 0.05, 0.01),
    "PY 2": (200, 7.5, 0, 50, 0, 75, 0.05, 0.00),
    "PY 3": (200, 10.0, 0, 50, 0, 100, 0.03, 0.00),
    "PY 4": (400, 2.5, 2, 50, 0, 75, 0.05, 0.00),
    "PY 5": (500, 2.5, 2, 40, 0, 125, 0.01, 0.03),
    "PY 6": (500, 2.5, 2, 40, 0, 125, 0.00, 0.02),
}

# (post, pre, E_syn mV, k_minus ms)
SYNAPSES = (
    ("AB>LP", 1, 0, -70.0, 40.0),
    ("PD>LP", 1, 0, -80.0, 100.0),
    ("AB>PY", 2, 0, -70.0, 40.0),
    ("PD>PY", 2, 0, -80.0, 100.0),
    ("LP>AB/PD", 0, 1, -70.0, 40.0),
    ("LP>PY", 2, 1, -70.0, 40.0),
    ("PY>LP", 1, 2, -70.0, 40.0),
)
_POST = np.array([s[1] for s in SYNAPSES], dtype=np.int64)
_PRE = np.array([s[2] for s in SYNAPSES], dtype=np.int64)
_ESYN = np.array([s[3] for s in SYNAPSES])
_KMINUS = np.array([s[4] for s in SYNAPSES])

AREA_CM2 = 0.628e-3  # membrane area, converts nS per cell to mS/cm^2


@njit(cache=True, fastmath=True)
def _sig(v, half, slope):
    return 1.0 / (1.0 + np.exp((v + half) / slope))


@njit(cache=True, fastmath=True, nogil=True)
def _run(g, gs, n, dt, noise, seed, dec, post, pre, esyn, kminus):
    np.random.seed(seed)
    nc = g.shape[0]
    ns = gs.shape[0]
    V = np.full(nc, -50.0)
    Ca = np.full(nc, 0.05)
    x = np.zeros((nc, 11))  # mNa mCaT mCaS mA mKCa mKd mH hNa hCaT hCaS hA
    s = np.zeros(ns)
    out = np.zeros((nc, n // dec))
    r2f = 8.31451e3 * 283.0 / (2 * 96485.3415)
    inf = np.zeros(11)
    tau = np.zeros(11)
    Vn = np.zeros(nc)
    for i in range(n):
        for c in range(nc):
            v = V[c]
            cna = g[c, 0] * x[c, 0] ** 3 * x[c, 7]
            ccat = g[c, 1] * x[c, 1] ** 3 * x[c, 8]
            ccas = g[c, 2] * x[c, 2] ** 3 * x[c, 9]
            ca = g[c, 3] * x[c, 3] ** 3 * x[c, 10]
            ckca = g[c, 4] * x[c, 4] ** 4
            ckd = g[c, 5] * x[c, 5] ** 4
            ch = g[c, 6] * x[c, 6]
            cl = g[c, 7]
            eca = r2f * np.log(3000.0 / Ca[c])
            ica = (ccat + ccas) * (v - eca)  # uA/cm^2
            cainf = 0.05 - 14961.0 * AREA_CM2 * ica
            G = cna + ccat + ccas + ca + ckca + ckd + ch + cl
            I = cna * 50.0 + (ccat + ccas) * eca + (ca + ckca + ckd) * -80.0 + ch * -20.0 + cl * -50.0
            I += noise * np.random.normal()
            for k in range(ns):
                if post[k] == c:
                    G += gs[k] * s[k]
                    I += gs[k] * s[k] * esyn[k]
            if G < 1e-9:
                Vn[c] = v + dt * I
            else:
                vinf = I / G
                Vn[c] = vinf + (v - vinf) * np.exp(-dt * G)  # C = 1 uF/cm^2
            inf[0] = _sig(v, 25.5, -5.29); tau[0] = 2.64 - 2.52 * _sig(v, 120.0, -25.0)
            inf[1] = _sig(v, 27.1, -7.2); tau[1] = 43.4 - 42.6 * _sig(v, 68.1, -20.5)
            inf[2] = _sig(v, 33.0, -8.1); tau[2] = 2.8 + 14.0 / (np.exp((v + 27.0) / 10.0) + np.exp((v + 70.0) / -13.0))
            inf[3] = _sig(v, 27.2, -8.7); tau[3] = 23.2 - 20.8 * _sig(v, 32.9, -15.2)
            inf[4] = Ca[c] / (Ca[c] + 3.0) * _sig(v, 28.3, -12.6); tau[4] = 180.6 - 150.2 * _sig(v, 46.0, -22.7)
            inf[5] = _sig(v, 12.3, -11.8); tau[5] = 14.4 - 12.8 * _sig(v, 28.3, -19.2)
            inf[6] = _sig(v, 75.0, 5.5); tau[6] = 2.0 / (np.exp(-14.59 - 0.086 * v) + np.exp(-1.87 + 0.0701 * v))
            inf[7] = _sig(v, 48.9, 5.18); tau[7] = 1.34 * _sig(v, 62.9, -10.0) * (1.5 + _sig(v, 34.9, 3.6))
            inf[8] = _sig(v, 32.1, 5.5); tau[8] = 210.0 - 179.6 * _sig(v, 55.0, -16.9)
            inf[9] = _sig(v, 60.0, 6.2); tau[9] = 120.0 + 300.0 / (np.exp((v + 55.0) / 9.0) + np.exp((v + 65.0) / -16.0))
            inf[10] = _sig(v, 56.9, 4.9); tau[10] = 77.2 - 58.4 * _sig(v, 38.9, -26.5)
            for q in range(11):
                x[c, q] = inf[q] + (x[c, q] - inf[q]) * np.exp(-dt / tau[q])
            Ca[c] = cainf + (Ca[c] - cainf) * np.exp(-dt / 200.0)
        for k in range(ns):
            sinf = 1.0 / (1.0 + np.exp((-35.0 - V[pre[k]]) / 5.0))
            ts = (1.0 - sinf) * kminus[k]
            if ts < 1e-9:
                s[k] = sinf
            else:
                s[k] = sinf + (s[k] - sinf) * np.exp(-dt / ts)
        for c in range(nc):
            V[c] = Vn[c]
        if i % dec == 0 and i // dec < out.shape[1]:
            for c in range(nc):
                out[c, i // dec] = V[c]
    return out


@dataclass
class PyloricNetwork:
    """cells: names from MEMBRANE; syn_nS: seven synaptic conductances in SYNAPSES order."""

    cells: tuple[str, str, str] = ("AB/PD 2", "LP 4", "PY 1")
    syn_nS: tuple[float, ...] = (10, 100, 10, 3, 30, 1, 3)
    noise: float = 0.0

    def run(self, seconds: float = 10.0, dt: float = 0.05, seed: int = 0, sample_ms: float = 0.5):
        """Return (t in s, V[3, n] in mV)."""
        g = np.array([MEMBRANE[c] for c in self.cells], dtype=float)
        gs = np.asarray(self.syn_nS, dtype=float) * 1e-6 / AREA_CM2
        dec = max(1, int(round(sample_ms / dt)))
        n = int(round(seconds * 1000 / dt))
        v = _run(g, gs, n, dt, self.noise, seed, dec, _POST, _PRE, _ESYN, _KMINUS)
        return np.arange(v.shape[1]) * dec * dt / 1000.0, v


def spikes(t: np.ndarray, v: np.ndarray, thr: float = -10.0) -> np.ndarray:
    """Spike times: upward crossings of thr."""
    return t[1:][(v[1:] >= thr) & (v[:-1] < thr)]


def bursts(sp: np.ndarray, gap: float = 0.17) -> np.ndarray:
    """Group spikes into bursts (rows: start, end). A silent gap longer than `gap` s ends a burst."""
    if len(sp) < 2:
        return np.zeros((0, 2))
    cut = np.where(np.diff(sp) > gap)[0]
    a = np.r_[sp[0], sp[cut + 1]]
    b = np.r_[sp[cut], sp[-1]]
    return np.c_[a, b]


# Mean and s.d. of 15 rhythm features in 99 Homarus americanus preparations
# (Prinz et al. 2004, table 1). The experimental range is mean +/- 2 s.d.
EXPERIMENT = {
    "period": (1.509, 0.279),
    "pd_dur": (0.582, 0.133), "lp_dur": (0.399, 0.113), "py_dur": (0.530, 0.150),
    "gap_pd_lp": (0.221, 0.109), "gap_lp_py": (-0.061, 0.060),
    "delay_lp": (0.803, 0.169), "delay_py": (1.141, 0.216),
    "pd_duty": (0.385, 0.040), "lp_duty": (0.264, 0.059), "py_duty": (0.348, 0.054),
    "phgap_pd_lp": (0.148, 0.065), "phgap_lp_py": (-0.040, 0.034),
    "lp_phase": (0.533, 0.054), "py_phase": (0.758, 0.060),
}


@dataclass
class PyloricStats:
    pyloric_like: bool = False  # ordering criteria hold in every cycle
    pyloric: bool = False  # pyloric-like and all 15 features inside the experimental range
    n_cycles: int = 0
    period_cv: float = float("nan")
    features: dict = field(default_factory=dict)

    @property
    def in_range(self) -> dict:
        return {k: abs(self.features[k] - m) <= 2 * sd for k, (m, sd) in EXPERIMENT.items() if k in self.features}


def analyse(t: np.ndarray, v: np.ndarray, burn_s: float = 3.0) -> PyloricStats:
    """Classify a run with the criteria of Prinz et al. (2004).

    A cycle runs from one AB/PD burst onset to the next. The run is pyloric-like
    when, in every cycle, LP and PY burst once, LP starts before PY starts, LP
    ends before PY ends, and AB/PD ends before LP starts.
    """
    keep = t >= burn_s
    bu = [bursts(spikes(t[keep], v[c][keep])) for c in range(3)]
    if min(len(b) for b in bu) < 4:
        return PyloricStats()
    ab = bu[0][1:-1]  # the first and last burst may be cut by the window
    if len(ab) < 3:
        return PyloricStats()
    ok, rows, per = [], [], []
    for (a0, a1), (n0, _) in zip(ab[:-1], ab[1:]):
        P = n0 - a0
        per.append(P)
        lp = bu[1][(bu[1][:, 0] >= a0) & (bu[1][:, 0] < n0)]
        py = bu[2][(bu[2][:, 0] >= a0) & (bu[2][:, 0] < n0)]
        if len(lp) != 1 or len(py) != 1:
            ok.append(False)
            continue
        (l0, l1), (p0, p1) = lp[0], py[0]
        ok.append(bool(l0 <= p0 and l1 <= p1 and a1 <= l0))
        rows.append((P, a1 - a0, l1 - l0, p1 - p0, l0 - a1, p0 - l1, l0 - a0, p0 - a0,
                     (a1 - a0) / P, (l1 - l0) / P, (p1 - p0) / P,
                     (l0 - a1) / P, (p0 - l1) / P, (l0 - a0) / P, (p0 - a0) / P))
    per = np.array(per)
    st = PyloricStats(n_cycles=len(per), period_cv=float(per.std() / per.mean()))
    if rows:
        st.features = dict(zip(EXPERIMENT, (float(x) for x in np.mean(rows, axis=0))))
    st.pyloric_like = bool(all(ok))
    st.pyloric = st.pyloric_like and all(st.in_range.values())
    return st
