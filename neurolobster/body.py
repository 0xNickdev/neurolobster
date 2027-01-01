"""Lobster body for MuJoCo, generated from a short table. No mesh or texture files are needed.

SI units. x forward, y left, z up. Eight walking legs (pereiopods 2-5), each with
three actuated joints: thoraco-coxal (protraction), coxo-basal (levation) and
mero-carpopodite (extension). 24 actuators in total. Claws and abdomen are passive.
"""
from __future__ import annotations

import math

LEGS = ("L1", "L2", "L3", "L4", "R1", "R2", "R3", "R4")
JOINTS = ("TC", "CB", "MC")
ATTACH_X = (0.030, 0.012, -0.006, -0.024)
SPLAY_DEG = (32.0, 10.0, -12.0, -34.0)  # rest azimuth, positive = forward of lateral
COXA, MERUS, PROPODUS = 0.010, 0.036, 0.046
MERUS_UP, KNEE = 25.0, 100.0  # rest posture, degrees

# Fraction of body weight cancelled by buoyancy. ASSUMPTION: a decapod of about
# 1.17 g/cm^3 in sea water of 1.025 g/cm^3.
BUOYANCY = 0.876


def side(leg: str) -> int:
    return 1 if leg[0] == "L" else -1


def build_xml(friction: float = 0.9, buoyancy: float = BUOYANCY, slope_deg: float = 0.0) -> str:
    gc = f'gravcomp="{buoyancy}"'
    legs, acts, sens = [], [], []
    for leg in LEGS:
        i, s = int(leg[1]) - 1, side(leg)
        az = s * (90.0 - SPLAY_DEG[i])
        legs.append(f"""
      <body name="{leg}_coxa" pos="{ATTACH_X[i]} {s * 0.018} -0.012" euler="0 0 {az}" {gc}>
        <joint name="{leg}_TC" axis="0 0 {-s}" range="-45 45"/>
        <geom class="leg" fromto="0 0 0 {COXA} 0 0" size="0.0042" mass="0.0020"/>
        <body name="{leg}_merus" pos="{COXA} 0 0" euler="0 {-MERUS_UP} 0" {gc}>
          <joint name="{leg}_CB" axis="0 -1 0" range="-50 60"/>
          <geom class="leg" fromto="0 0 0 {MERUS} 0 0" size="0.0034" mass="0.0030"/>
          <body name="{leg}_propodus" pos="{MERUS} 0 0" euler="0 {KNEE} 0" {gc}>
            <joint name="{leg}_MC" axis="0 -1 0" range="-45 60"/>
            <geom class="leg" fromto="0 0 0 {PROPODUS} 0 0" size="0.0022" mass="0.0020"/>
            <geom name="{leg}_foot" class="foot" pos="{PROPODUS} 0 0" size="0.0026" mass="0.0003"/>
            <site name="{leg}_tip" pos="{PROPODUS} 0 0" size="0.0040"/>
          </body>
        </body>
      </body>""")
        for j in JOINTS:
            acts.append(f'<position name="{leg}_{j}" joint="{leg}_{j}" kp="0.35" kv="0.006" forcerange="-0.06 0.06"/>')
        sens.append(f'<touch name="{leg}_load" site="{leg}_tip"/>')

    abdomen, close = "", ""
    for k in range(6):
        x = "-0.052 0 0.002" if k == 0 else "-0.017 0 0"
        w = 0.0165 - 0.0012 * k
        abdomen += f"""
      <body name="abd{k + 1}" pos="{x}" {gc}>
        <joint name="abd{k + 1}" axis="0 1 0" range="-20 45" stiffness="0.8" damping="0.01"/>
        <geom type="ellipsoid" class="shell" size="0.0115 {w} {w * 0.72:.4f}" pos="-0.0085 0 0" mass="{0.030 - 0.003 * k:.4f}"/>"""
        close += "</body>"
    abdomen += """
        <geom type="ellipsoid" class="shell" size="0.020 0.026 0.0025" pos="-0.032 0 0" mass="0.008"/>"""

    claws = ""
    for s, scale in ((1, 1.0), (-1, 0.88)):  # crusher and cutter
        claws += f"""
      <body name="claw_{'L' if s > 0 else 'R'}" pos="0.046 {s * 0.020} -0.002" euler="0 0 {s * 24}" {gc}>
        <geom type="capsule" class="shell" fromto="0 0 0 0.040 0 0.004" size="0.0065" mass="{0.014 * scale:.4f}"/>
        <geom type="ellipsoid" class="shell" size="{0.040 * scale:.4f} {0.017 * scale:.4f} {0.011 * scale:.4f}" pos="0.074 {-s * 0.010} 0.004" mass="{0.048 * scale:.4f}"/>
      </body>"""

    a = math.radians(slope_deg)
    gx, gz = -9.81 * math.sin(a), -9.81 * math.cos(a)
    return f"""<mujoco model="neurolobster_v2">
  <compiler angle="degree" autolimits="true"/>
  <option timestep="0.002" integrator="implicitfast" gravity="{gx:.5f} 0 {gz:.5f}" density="1025" viscosity="0.0011"/>
  <default>
    <joint type="hinge" damping="0.0006" armature="0.00002"/>
    <default class="shell"><geom contype="1" conaffinity="0" rgba="0.72 0.20 0.12 1"/></default>
    <default class="leg"><geom type="capsule" contype="0" conaffinity="0" rgba="0.80 0.30 0.16 1"/></default>
    <default class="foot"><geom type="sphere" contype="1" conaffinity="0" condim="4" friction="{friction} 0.002 0.0001" solref="0.008 1" rgba="0.1 0.1 0.1 1"/></default>
  </default>
  <worldbody>
    <light pos="0 0 1.5" dir="0 0 -1"/>
    <geom name="floor" type="plane" size="20 20 0.1" contype="0" conaffinity="1" friction="{friction} 0.002 0.0001" rgba="0.85 0.93 0.92 1"/>
    <body name="thorax" pos="0 0 0.046" {gc}>
      <freejoint name="root"/>
      <geom name="carapace" type="ellipsoid" class="shell" size="0.056 0.024 0.021" mass="0.260"/>{''.join(legs)}{abdomen}{close}{claws}
    </body>
  </worldbody>
  <actuator>{''.join(acts)}</actuator>
  <sensor>{''.join(sens)}</sensor>
</mujoco>"""
