import numpy as np
import pytest

from neurolobster.metrics import slip_rate


def test_slip_is_zero_for_a_fixed_phase_offset():
    t = np.linspace(0, 50, 1000)
    ph = np.stack([t / 1.2, t / 1.2 + 0.4], 1)
    assert slip_rate(t, ph, 0, 1) == pytest.approx(0, abs=1e-6)


def test_slip_is_the_frequency_gap():
    t = np.linspace(0, 50, 1000)
    ph = np.stack([t * 0.80, t * 0.85], 1)  # Hz
    assert slip_rate(t, ph, 0, 1) == pytest.approx(3.0)  # 0.05 Hz = 3 cycles/min
