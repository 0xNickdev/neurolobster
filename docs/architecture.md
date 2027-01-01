# Architecture

```
stomach:  PyloricNetwork (3 cells, 7 synapses) ──> voltages, burst statistics

walking:  drive, direction, turn ──> 8 half-centres ──> joint targets ──> MuJoCo body
                                       ^      ^                              │
                        neighbours, k_c┘      └── foot load, hip angle, k_fb ┘
```

The two parts do not interact.

| File | Role |
|---|---|
| `neurolobster/stg.py` | Prinz et al. (2004) network, burst detection, 15 published timing features |
| `neurolobster/body.py` | body generated from a table of segment sizes |
| `neurolobster/walker.py` | controller and trial loop |
| `neurolobster/metrics.py` | speed, drift between neighbouring legs, support, power |

With `load_source="self"` each leg receives a signal computed from its own rhythm in place of its foot sensor. This is the control for coordination through the body.

The page never simulates. `experiments/export_web.py` writes `web/data.js` from `results/` and one recorded trial, and `web/lobster.js` plays it back.
