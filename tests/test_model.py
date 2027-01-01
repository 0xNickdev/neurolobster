import mujoco
import numpy as np
import pytest

from neurolobster.body import build_xml
from neurolobster.metrics import summarise
from neurolobster.stg import MEMBRANE, PyloricNetwork, analyse
from neurolobster.walker import Params, Walker

PYLORIC = PyloricNetwork(("AB/PD 4", "LP 2", "PY 6"), (100, 3, 30, 1, 0, 1, 10))


def test_body_has_the_advertised_joints():
    m = mujoco.MjModel.from_xml_string(build_xml())
    assert m.nu == 24 and m.nsensor == 8
    assert m.njnt == 1 + 24 + 6


def test_legs_carry_the_submerged_weight():
    w = Walker(Params(), seed=0)
    log = w.run(4)
    assert log.load[200:].sum(1).mean() == pytest.approx(w.weight, rel=0.05)


def test_pyloric_order_and_period():
    st = analyse(*PYLORIC.run(12))
    assert st.pyloric_like
    assert 0.95 < st.features["period"] < 2.07  # experimental mean +/- 2 s.d.


def test_pyloric_converges_with_time_step():
    a = analyse(*PYLORIC.run(12, dt=0.05)).features["period"]
    b = analyse(*PYLORIC.run(12, dt=0.025)).features["period"]
    assert a == pytest.approx(b, rel=0.03)


def test_conductance_table_is_complete():
    assert len(MEMBRANE) == 16 and all(len(v) == 8 for v in MEMBRANE.values())


@pytest.mark.parametrize("direction", [1.0, -1.0])
def test_walks_in_the_commanded_direction(direction):
    s = summarise(Walker(Params(direction=direction), seed=1).run(9), 4)
    assert s["ok"] and s["speed"] * direction > 2.0  # cm/s


def test_no_drive_no_walking():
    s = summarise(Walker(Params(drive=0.0, k_fb=0.0, sigma_noise=0.0), seed=1).run(8), 4)
    assert abs(s["speed"]) < 0.3


def test_same_seed_same_trial():
    a, b = (Walker(Params(), seed=5).run(2).qpos for _ in range(2))
    assert np.array_equal(a, b)


def test_fixed_sensor_equals_adaptive_sensor_at_reference_buoyancy():
    unit = Walker(Params()).weight / 8
    a, b = (Walker(Params(load_unit=u), seed=2).run(2).qpos for u in (0.0, unit))
    assert np.array_equal(a, b)
