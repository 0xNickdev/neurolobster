# Changelog

## [2.0.0] — 2027-01-02

### Added
- `neurolobster` package: pyloric network, generated MuJoCo body with 24 leg joints, walking controller, gait metrics
- Experiments with fixed seeds, raw results and tests
- Website with a landing page, a recorded 3D trial that can be taken apart, and the study; shell sculpted and baked in Blender

### Changed
- Legs are driven by a walking controller. The STG model now stands for the stomach rhythm only.

### Corrected claims from 1.0.0
- "Emergent forward, backward, turn": the body moved 0.00 cm in 10 s, and direction came from a timer
- "Pyloric rhythm": spike counts in 2 s were 253, 4 and 1, not a pyloric rhythm
- "World's first": lobster robots with neural pattern generators were published by 2004

## [1.0.0] — 2026-03-15 — Phase 1 Complete

### Added
- HH STG pyloric circuit (AB/PD, LP, PY neurons)
- Conductance-based inhibitory synapses from Marder Lab data
- MuJoCo 3.6 body — Homarus americanus mesh + PBR textures
- CPG metachronal wave — 8 legs, 4 gaits
- Closed sensorimotor loop — 15ms STG→MuJoCo sync
- 3D brain point cloud visualization
- Real-time activity monitor

### Validated
- Pyloric rhythm: AB ~127Hz, LP ~5Hz, PY ~1Hz ✓
- Emergent behaviors: forward, backward, turn L/R ✓
