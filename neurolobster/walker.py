"""Walking controller: eight half-centre oscillators, one per leg, closed through the body.

Each leg has two mutually inhibiting, adapting rate neurons (Matsuoka 1985): P
drives protraction (swing) and R drives retraction (stance). Two pathways can
coordinate the legs, and each has a single gain that can be set to zero:

  k_fb  local sensory feedback. Foot load excites R and inhibits P; a leg near its
        posterior extreme excites P, a leg near its anterior extreme excites R.
  k_c   central coupling. P of a leg is inhibited by P of its direct neighbours
        (same side, one segment away; and the opposite leg of the same segment).

There is no gait table and no phase offset. Drive, heading and speed are explicit
descending commands, given by the experimenter: they do not emerge.
"""
from __future__ import annotations

from dataclasses import dataclass, field

import mujoco
import numpy as np
from numba import njit

from .body import LEGS, build_xml

N = len(LEGS)
SIDE = np.array([1] * 4 + [-1] * 4)
ADJ = np.zeros((N, N))
for _i in range(N):
    for _j in range(N):
        same_side = _i // 4 == _j // 4 and abs(_i % 4 - _j % 4) == 1
        opposite = _i % 4 == _j % 4 and _i != _j
        ADJ[_i, _j] = same_side or opposite
ADJ /= ADJ.sum(1, keepdims=True)


@njit(cache=True)
def _step(xP, xR, aP, aR, theta, load, pos, noise, u, alive, adj, side, c, yP, yR, sw, ctrl):
    """One 2 ms control step, in place. c packs the scalar parameters (see Walker.run)."""
    dt, tau, tau_a, w, b, bias, k_fb, k_c, amp, vst, vsw, lift, turn, direction, unit, own = c
    n = len(xP)
    for i in range(n):
        yP[i] = max(xP[i], 0.0)
        yR[i] = max(xR[i], 0.0)
    for i in range(n):
        num = den = 0.0
        for j in range(n):
            if alive[j]:
                num += adj[i, j] * yP[j]
                den += adj[i, j]
        couple = num / den if den > 0 else 0.0
        if not alive[i]:
            L = 0.0
        elif own > 0:
            L = 1.0 - sw[i]
        else:
            L = min(max(load[i] / unit, 0.0), 2.0)
        fb = k_fb * (L + pos[i])
        inP = u[i] - w * yR[i] - b * aP[i] - fb - 2.0 * k_c * couple
        inR = u[i] * (1 + bias) - w * yP[i] - b * aR[i] + 0.5 * fb
        xP[i] += dt / tau * (inP - xP[i]) + noise[0, i]
        xR[i] += dt / tau * (inR - xR[i]) + noise[1, i]
        aP[i] += dt / tau_a * (yP[i] - aP[i])
        aR[i] += dt / tau_a * (yR[i] - aR[i])
    for i in range(n):
        sw[i] = 1.0 / (1.0 + np.exp(-(yP[i] - yR[i]) / 0.05))
        g = 1.0 - max(turn * side[i], 0.0)
        theta[i] = min(max(theta[i] + dt * (vsw * sw[i] - vst * g * (1 - sw[i])), -amp), amp)
        q = direction * theta[i]
        ctrl[3 * i] = q
        ctrl[3 * i + 1] = lift * sw[i] if alive[i] else 0.9
        ctrl[3 * i + 2] = 0.35 * (1 / np.cos(q) - 1)


@dataclass
class Params:
    k_fb: float = 0.6
    k_c: float = 0.6
    drive: float = 1.0
    direction: float = 1.0  # +1 forward, -1 backward
    turn: float = 0.0  # +1 = left legs stop retracting, -1 = right legs stop
    tau: float = 0.10  # s, membrane
    tau_a: float = 0.50  # s, adaptation
    w: float = 2.2  # mutual inhibition
    b: float = 2.5  # adaptation strength
    stance_bias: float = 0.35  # extra tonic drive to R
    amp: float = 0.38  # rad, protraction half-range
    v_stance: float = 1.0  # rad/s
    v_swing: float = 2.6  # rad/s
    lift: float = 0.55  # rad
    sigma_drive: float = 0.05  # leg-to-leg spread of drive (s.d.)
    sigma_noise: float = 0.05  # membrane noise
    lesion: tuple = ()  # leg names removed (no contact, no feedback, no coupling)
    lesion_at: float = 0.0
    # "body": load measured at the foot. "self": control condition, each leg gets the
    # load it would feel if it carried a constant share alone (1 in stance, 0 in swing).
    # The feedback gain is unchanged, but it carries no news about the other legs.
    load_source: str = "body"
    # Load that counts as 1.0 at the sensor, in N. 0 = rescale to the current submerged
    # weight (perfect sensory adaptation). A fixed value means a sensor with fixed calibration.
    load_unit: float = 0.0


@dataclass
class Log:
    t: np.ndarray
    qpos: np.ndarray
    theta: np.ndarray  # measured protraction angle, forward positive
    swing: np.ndarray  # 0..1 commanded swing state
    load: np.ndarray  # N
    yP: np.ndarray
    yR: np.ndarray
    power: np.ndarray  # W, positive mechanical actuator power
    params: Params
    ok: bool = True
    extra: dict = field(default_factory=dict)


class Walker:
    CTRL_DT = 0.002

    def __init__(self, p: Params, seed: int = 0, **body):
        self.p = p
        self.m = mujoco.MjModel.from_xml_string(build_xml(**body))
        self.d = mujoco.MjData(self.m)
        self.rng = np.random.default_rng(seed)
        jid = [[mujoco.mj_name2id(self.m, mujoco.mjtObj.mjOBJ_JOINT, f"{l}_{j}") for j in ("TC", "CB", "MC")] for l in LEGS]
        self.qadr = self.m.jnt_qposadr[np.array(jid)]
        self.foot = [mujoco.mj_name2id(self.m, mujoco.mjtObj.mjOBJ_GEOM, f"{l}_foot") for l in LEGS]
        g = np.linalg.norm(self.m.opt.gravity)
        self.weight = float(sum(self.m.body_mass * (1 - self.m.body_gravcomp)) * g)
        self.xP = self.rng.uniform(0, 1, N)
        self.xR = self.rng.uniform(0, 1, N)
        self.aP = self.rng.uniform(0, 0.4, N)
        self.aR = self.rng.uniform(0, 0.4, N)
        self.gain = 1 + p.sigma_drive * self.rng.standard_normal(N)
        self.theta = self.rng.uniform(-p.amp, p.amp, N)
        self.alive = np.ones(N, bool)

    def run(self, seconds: float = 15.0, log_hz: int = 100) -> Log:
        p, m, d = self.p, self.m, self.d
        sub = int(round(self.CTRL_DT / m.opt.timestep))
        n = int(round(seconds / self.CTRL_DT))
        every = int(round(1 / log_hz / self.CTRL_DT))
        rec = {k: [] for k in ("t", "qpos", "theta", "swing", "load", "yP", "yR", "power")}
        for l in range(N):
            d.qpos[self.qadr[l, 0]] = p.direction * self.theta[l]
        load_f = np.zeros(N)
        yP, yR, sw, ctrl = np.zeros(N), np.zeros(N), np.zeros(N), np.zeros(3 * N)
        c = (self.CTRL_DT, p.tau, p.tau_a, p.w, p.b, p.stance_bias, p.k_fb, p.k_c, p.amp, p.v_stance, p.v_swing,
             p.lift, p.turn, p.direction, p.load_unit or self.weight / N, 1.0 if p.load_source == "self" else 0.0)
        u = p.drive * self.gain
        sd = p.sigma_noise * np.sqrt(self.CTRL_DT / p.tau)
        noise = sd * self.rng.standard_normal((n, 2, N))
        tc = self.qadr[:, 0]
        ok = True
        lesion = [LEGS.index(x) for x in p.lesion]
        for i in range(n):
            if lesion and self.alive[lesion[0]] and i * self.CTRL_DT >= p.lesion_at:
                for l in lesion:
                    self.alive[l] = False
                    m.geom_contype[self.foot[l]] = 0
            load = d.sensordata[:N]
            load_f += self.CTRL_DT / 0.02 * (load - load_f)
            _step(self.xP, self.xR, self.aP, self.aR, self.theta, load_f, p.direction * d.qpos[tc] / p.amp,
                  noise[i], u, self.alive, ADJ, SIDE, c, yP, yR, sw, ctrl)
            d.ctrl[:] = ctrl
            mujoco.mj_step(m, d, sub)
            if i % every == 0:
                rec["t"].append(i * self.CTRL_DT)
                rec["qpos"].append(d.qpos.copy())
                rec["theta"].append(p.direction * d.qpos[tc])
                rec["swing"].append(sw.copy())
                rec["load"].append(load_f.copy())
                rec["yP"].append(yP.copy())
                rec["yR"].append(yR.copy())
                rec["power"].append(np.maximum(d.actuator_force * d.actuator_velocity, 0).sum())
                up = 1 - 2 * (d.qpos[4] ** 2 + d.qpos[5] ** 2)
                if not np.isfinite(d.qpos).all() or up < 0.3:
                    ok = False
                    break
        return Log(**{k: np.array(v) for k, v in rec.items()}, params=p, ok=ok, extra=dict(dead=lesion))
