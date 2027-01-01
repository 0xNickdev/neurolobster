"""E0. Audit of version 1: replays the v1 control loop and the v1 STG equations.

The body loop is copied from src/simulation/neurolobster_full.py (viewer and
behaviour timer removed; every gait is held for 10 s). Needs brian2 for the STG part.
"""
import json
import re
from pathlib import Path

import mujoco
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
PH = {
    "forward": [0, .25, .5, .75, .5, .75, 0, .25],
    "backward": [.75, .5, .25, 0, .25, 0, .75, .5],
    "turn_left": [0, .25, .5, .75, 0, .25, .5, .75],
    "turn_right": [.5, .75, 0, .25, .5, .75, 0, .25],
}
LEGS = ["L1", "L2", "L3", "L4", "R1", "R2", "R3", "R4"]


def load(path, mesh):
    """v1 XML with the texture removed; the mesh is replaced by a box when it is not available."""
    s = Path(path).read_text()
    s = re.sub(r"<texture[^>]*tex_lobster[^>]*/>", "", s)
    s = re.sub(r'<material name="mat_lobster"[^>]*/>', '<material name="mat_lobster" rgba="1 0 0 1"/>', s)
    s = re.sub(r"<compiler[^>]*/>", f'<compiler angle="radian" meshdir="{ROOT}"/>', s)
    if not mesh:
        s = re.sub(r"<mesh [^>]*/>", "", s)
        s = re.sub(r'type="mesh" mesh="lobster_body"', 'type="box" size="0.02 0.05 0.01"', s)
    return mujoco.MjModel.from_xml_string(s)


def replay(m, gait, seconds=10.0, freq=3.0, amp=0.7):
    d = mujoco.MjData(m)
    act = lambda n: mujoco.mj_name2id(m, mujoco.mjtObj.mjOBJ_ACTUATOR, n)
    hip, knee = [act(f"a_{l}_hip") for l in LEGS], [act(f"a_{l}_knee") for l in LEGS]
    ph = np.array(PH[gait]) * 2 * np.pi
    mujoco.mj_forward(m, d)
    while d.time < 1.0:  # settle
        mujoco.mj_step(m, d)
    p0, t0 = d.qpos[:2].copy(), d.time
    while d.time < t0 + seconds:
        for i in range(8):
            a = amp * (1.6 if (gait == "turn_left" and i >= 4) or (gait == "turn_right" and i < 4) else 1)
            phi = 2 * np.pi * freq * d.time + ph[i]
            d.ctrl[hip[i]] = a * np.sin(phi)
            d.ctrl[knee[i]] = -a * 0.4 * np.sin(phi + 0.3)  # id is -1 when the knee motor is missing
        mujoco.mj_step(m, d)
    return float(np.hypot(*(d.qpos[:2] - p0)) * 100)


def stg(sign, seconds=2):
    import brian2 as b

    b.prefs.codegen.target = "numpy"
    b.start_scope()
    ms, mV = b.ms, b.mV
    a, c = ("-V+40*mV", "-V+55*mV") if sign == "v1" else ("-V-40*mV", "-V-55*mV")
    eqs = f"""
    dV/dt=(gNa*m**3*h*(50*mV-V)+gK*n**4*(-77*mV-V)+gL*(-54*mV-V)+I_app-g_inh*(V+80*mV))/Cm : volt
    dm/dt=(0.1/mV)*10*mV/exprel(({a})/(10*mV))/ms*(1-m)-4*exp((-V-65*mV)/(18*mV))/ms*m : 1
    dh/dt=0.07*exp((-V-65*mV)/(20*mV))/ms*(1-h)-1/(exp((-V-35*mV)/(10*mV))+1)/ms*h : 1
    dn/dt=(0.01/mV)*10*mV/exprel(({c})/(10*mV))/ms*(1-n)-0.125*exp((-V-65*mV)/(80*mV))/ms*n : 1
    dg_inh/dt=-g_inh/(80*ms) : siemens*meter**-2
    gNa : siemens*meter**-2
    gK : siemens*meter**-2
    gL : siemens*meter**-2
    I_app : amp*meter**-2
    Cm : farad*meter**-2"""
    mS, uA = b.msiemens * b.cm**-2, b.uamp * b.cm**-2
    G = b.NeuronGroup(3, eqs, method="exponential_euler", threshold="V>-21*mV",
                      reset="V=-65*mV; m=0.05; h=0.6; n=0.32", refractory=3 * ms)
    G.Cm = 1 * b.ufarad * b.cm**-2
    G.gNa, G.gK, G.gL = 120 * mS, 36 * mS, 0.3 * mS
    G.V, G.m, G.h, G.n = [-65, -62, -59] * mV, [.05, .08, .11], [.60, .55, .50], [.32, .35, .38]
    G.I_app = [14.0, 15.5, 15.2] * uA
    S = b.Synapses(G, G, model="w : siemens*meter**-2", on_pre="g_inh_post += w")
    S.connect(i=[0, 0, 1, 1, 2], j=[1, 2, 2, 0, 0])
    S.w = [0.04, 0.032, 0.032, 0.02, 0.01] * mS
    mon = b.SpikeMonitor(G)
    b.Network(G, S, mon).run(seconds * b.second)
    return [int(x) for x in mon.count]


if __name__ == "__main__":
    out = dict(displacement_cm={}, joints={}, stg_spikes_2s={})
    variants = {"repository XML, box body": (ROOT / "src/simulation/lobster.xml", False)}
    if (ROOT / "lobster.obj").exists():
        variants["repository XML, original mesh"] = (ROOT / "src/simulation/lobster.xml", True)
        variants["untracked local XML, original mesh"] = (ROOT / "lobster.xml", True)
    for name, (p, mesh) in variants.items():
        m = load(p, mesh)
        out["joints"][name] = [m.njnt, m.nu]
        out["displacement_cm"][name] = {g: round(replay(m, g), 3) for g in PH}
    for sign in ("v1", "corrected"):
        out["stg_spikes_2s"][sign] = stg(sign)
    (ROOT / "results").mkdir(exist_ok=True)
    (ROOT / "results/e0_v1_audit.json").write_text(json.dumps(out, indent=1))
    print(json.dumps(out, indent=1))
