"""Sculpts the lobster's shell parts and bakes them to one texture atlas (Blender 4.2+, headless).

  blender -b --factory-startup -P blender/sculpt.py -- [atlas size]

In:  blender/parts.json (base surfaces, dumped from web/lobster.js with ?dump)
Out: web/shell.glb (mid-resolution parts) and web/shell_{color,normal,orm}.jpg
The detail is procedural: tubercles, setal pits, growth relief, thickened margins, pigment.
"""
import json
import sys
from pathlib import Path

import bpy
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SIZE = int(sys.argv[sys.argv.index("--") + 1]) if "--" in sys.argv else 4096
parts = json.loads((ROOT / "blender/parts.json").read_text())
CLAW = {32, 33, 34, 35, 36, 37, 38, 39}
LEG = {40, 41, 42, 43}


def h3(i, s):
    x = np.sin(i[..., 0] * 127.1 + i[..., 1] * 311.7 + i[..., 2] * 74.7 + s * 53.3) * 43758.5453
    return x - np.floor(x)


def vnoise(p, s=0):
    i = np.floor(p); f = p - i; f = f * f * (3 - 2 * f); r = 0
    for c in np.ndindex(2, 2, 2):
        c = np.array(c)
        r = r + h3(i + c, s) * np.prod(np.where(c == 1, f, 1 - f), axis=-1)
    return r * 2 - 1


def fbm(p, o=4, s=0):
    return sum(vnoise(p * 2.03 ** k + 7 * k, s + k) * 0.5 ** k for k in range(o)) / 1.9


def worley(p, s=0):
    """Distance to the nearest jittered cell point and that cell's random number."""
    i = np.floor(p); best = np.full(p.shape[:-1], 9.0); rid = np.zeros(p.shape[:-1])
    for c in np.ndindex(3, 3, 3):
        q = i + np.array(c) - 1
        pt = q + 0.15 + 0.7 * np.stack([h3(q, s), h3(q, s + 1), h3(q, s + 2)], -1)
        d = np.linalg.norm(p - pt, axis=-1); m = d < best
        best = np.where(m, d, best); rid = np.where(m, h3(q, s + 3), rid)
    return best, rid


def resample(P, nu, nv, closed):
    """Cubic (Catmull-Rom) resampling of the parameter grid; wraps around closed parts."""
    def axis(A, n, wrap):
        m = A.shape[0]; f = np.linspace(0, m - 1, n + 1); i = np.minimum(f.astype(int), m - 2); t = (f - i)[:, None, None]
        g = (lambda j: A[np.where(j < 0, j + m - 1, np.where(j > m - 1, j - m + 1, j))]) if wrap else (lambda j: A[np.clip(j, 0, m - 1)])
        a, b, c, d = g(i - 1), g(i), g(i + 1), g(i + 2)
        return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)
    P = axis(P, nu, False)
    return axis(P.transpose(1, 0, 2), nv, closed).transpose(1, 0, 2)


def normals(P, closed):
    du = np.gradient(P, axis=0); dv = np.gradient(P, axis=1)
    if closed:
        e = (P[:, 1] - P[:, -2]) / 2; dv[:, 0] = dv[:, -1] = e
    n = np.cross(dv, du); l = np.linalg.norm(n, axis=-1, keepdims=True)
    n = np.where(l > 1e-9, n / np.maximum(l, 1e-9), np.array([1.0, 0, 0]))
    return n


def srgb(h):
    c = np.array([(h >> 16) & 255, (h >> 8) & 255, h & 255]) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


INK, MAROON, RED, ORANGE, CREAM = map(srgb, (0x2A0F14, 0x7A160C, 0xCF2F14, 0xF0743A, 0xF8D9B4))
mixc = lambda a, b, t: a + (b - a) * np.clip(t, 0, 1)[..., None]
sm = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


def sculpt(k, P, N, fine):
    """Displacement along the normal plus colour and roughness. fine=False keeps only the form."""
    q = P + np.array([k * 3.7, k * 1.3, k * 2.1])
    kind = "claw" if k in CLAW else "leg" if k in LEG else "body"
    nu, nv = P.shape[:2]
    u = np.linspace(0, 1, nu)[:, None] * np.ones((1, nv))
    size = np.linalg.norm(P.reshape(-1, 3).max(0) - P.reshape(-1, 3).min(0))
    a = min(1.0, size / 1.6)
    top = np.clip(N[..., 1] * 0.5 + 0.5, 0, 1)
    end = np.minimum(1, np.minimum(u, 1 - u) / 0.03)
    form = fbm(q * 1.5, 3, 1) * 0.022 * a + fbm(q * 4.2, 3, 5) * 0.009 * a
    s1 = {"claw": 7.0, "body": 8.5, "leg": 14.0}[kind]
    d1, r1 = worley(q * s1, 11)
    big = np.clip(1 - (d1 / (0.22 + 0.24 * r1)) ** 2, 0, 1) ** 1.3 * (r1 > (0.45 if kind == "claw" else 0.62)) * (0.3 + 0.7 * top)
    form = form + big * {"claw": 0.026, "body": 0.017, "leg": 0.006}[kind] * end
    rib = np.zeros_like(u)
    if 9 <= k <= 26 and P.shape[1] and (k - 9) % 3 == 0:  # tergites: raised rear margin and a transverse furrow
        rib = np.exp(-(((u - 0.05) / 0.045) ** 2)) * 0.02 - np.exp(-(((u - 0.52) / 0.03) ** 2)) * 0.018
    if 27 <= k <= 31:  # tail blades: radiating ridges
        rib = 0.007 * np.sin(np.arctan2(P[..., 2], 0.25 - P[..., 0]) * 46) * sm(u, 0.15, 0.5)
    form = form + rib
    d2, r2 = worley(q * 19, 23)
    small = np.clip(1 - (d2 / 0.34) ** 2, 0, 1) * (r2 > 0.4)
    d3, r3 = worley(q * 34, 31)
    pit = np.clip(1 - (d3 / 0.26) ** 2, 0, 1) * (r3 > 0.55)
    grain = fbm(q * 60, 2, 41)
    disp = form
    if fine:
        disp = form + (small * 0.0065 - pit * 0.0070 + grain * 0.0018) * max(a, 0.45)
    mott = fbm(q * 2.3, 4, 51); fine_m = fbm(q * 9, 3, 61)
    c = mixc(ORANGE, RED, sm(top + mott * 0.25, 0.12, 0.42))
    c = mixc(c, MAROON, sm(top + mott * 0.45 + fine_m * 0.2, 0.42, 0.92) * 0.95)
    c = mixc(c, INK, sm(top + mott * 0.6 + fine_m * 0.3, 0.8, 1.35) * 0.8)
    d4, r4 = worley(q * 11 + fine_m[..., None] * 0.5, 71)
    c = mixc(c, INK, np.clip(1 - d4 / 0.42, 0, 1) * (r4 > 0.5) * sm(top + mott * 0.3, 0.35, 0.8) * 0.85)
    c = mixc(c, ORANGE, big * 0.30 + small * 0.10)
    c = mixc(c, INK, pit * 0.45)
    if k in (34, 35, 38, 39):  # claw fingertips
        c = mixc(c, CREAM, sm(u, 0.86, 0.99) * 0.75)
    if kind == "leg":
        c = mixc(c, ORANGE, 0.28)
    rough = np.clip(0.40 + 0.10 * fine_m + 0.16 * pit - 0.12 * big + 0.05 * grain, 0.2, 0.75)
    return disp, c, rough


def to_mesh(name, P, uv, off, cols=None):
    nu, nv = P.shape[0] - 1, P.shape[1] - 1
    i = np.arange((nu + 1) * (nv + 1)).reshape(nu + 1, nv + 1)
    f = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4)
    me = bpy.data.meshes.new(name)
    me.vertices.add(P.shape[0] * P.shape[1]); me.vertices.foreach_set("co", (P + off).astype(np.float32).ravel())
    me.loops.add(f.size); me.loops.foreach_set("vertex_index", f.ravel().astype(np.int32))
    me.polygons.add(len(f)); me.polygons.foreach_set("loop_start", np.arange(0, f.size, 4, dtype=np.int32))
    if uv is not None:
        me.uv_layers.new(name="UV").data.foreach_set("uv", uv.reshape(-1, 2)[f.ravel()].astype(np.float32).ravel())
    if cols is not None:
        for n, c in cols.items():
            at = me.color_attributes.new(n, "FLOAT_COLOR", "POINT")
            at.data.foreach_set("color", np.concatenate([c, np.ones(c.shape[:2] + (1,))], -1).astype(np.float32).ravel())
    me.update(calc_edges=True); me.shade_smooth()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    return o


# shelf-pack one rectangle per part, sized by surface extent
dims = []
for k, p in enumerate(parts):
    P = np.array(p["pos"]).reshape(p["nu"] + 1, p["nv"] + 1, 3)
    lu = np.linalg.norm(np.diff(P, axis=0), axis=-1).sum(0).max(); lv = np.linalg.norm(np.diff(P, axis=1), axis=-1).sum(1).max()
    boost = 1.7 if k in LEG else 1.0
    dims.append((k, P, lu * boost, lv * boost, lu, lv))


def pack(scale, pad=0.004):
    x = y = row = 0; out = {}
    for k, _, lu, lv, *_ in sorted(dims, key=lambda d: -d[2]):
        w, h = lv * scale, lu * scale
        if x + w + pad > 1:
            x, y, row = 0, y + row + pad, 0
        if w + pad > 1 or y + h + pad > 1:
            return None
        out[k] = (x + pad / 2, y + pad / 2, w - pad / 2, h - pad / 2); x += w + pad; row = max(row, h)
    return out


sc = 0.5
while not (rects := pack(sc)):
    sc *= 0.985
print("atlas scale", sc, "texels per unit", sc * SIZE)

bpy.ops.wm.read_factory_settings(use_empty=True)
low, high, offs, tri = [], [], [], 0
for k, P, _, _, lu, lv in dims:
    closed = bool(parts[k].get("closed")); off = np.array([(k % 8) * 8.0, (k // 8) * 6.0, 0])
    x, y, w, h = rects[k]
    def level(step, cap):
        a, b = int(np.clip(lu / step, 6, cap)), int(np.clip(lv / step, 8, cap))
        G = resample(P, a, b, closed); N = normals(G, closed); return G, N
    G, N = level(0.0075, 620); d, c, r = sculpt(k, G, N, True)
    high.append(to_mesh(f"h{k}", G + N * d[..., None], None, off, dict(Col=c, Rgh=np.repeat(r[..., None], 3, -1))))
    G, N = level(0.05 if k not in LEG else 0.042, 90); d, *_ = sculpt(k, G, N, False)
    gu, gv = np.meshgrid(np.linspace(0, 1, G.shape[0]), np.linspace(0, 1, G.shape[1]), indexing="ij")
    low.append(to_mesh(f"p{k}", G + N * d[..., None], np.stack([x + gv * w, y + gu * h], -1), off)); offs.append(off)
    tri += 2 * (G.shape[0] - 1) * (G.shape[1] - 1)
print("low triangles", tri, "high quads", sum(len(o.data.polygons) for o in high))

sce = bpy.context.scene; sce.render.engine = "CYCLES"; sce.cycles.device = "CPU"; sce.render.threads_mode = "FIXED"; sce.render.threads = 5
mh = bpy.data.materials.new("hi"); mh.use_nodes = True; nt = mh.node_tree; nt.nodes.clear()
attr = nt.nodes.new("ShaderNodeAttribute"); em = nt.nodes.new("ShaderNodeEmission"); mo = nt.nodes.new("ShaderNodeOutputMaterial")
nt.links.new(attr.outputs["Color"], em.inputs["Color"]); nt.links.new(em.outputs[0], mo.inputs[0])
ml = bpy.data.materials.new("shell"); ml.use_nodes = True; img = ml.node_tree.nodes.new("ShaderNodeTexImage"); ml.node_tree.nodes.active = img
for o in high: o.data.materials.append(mh)
for o in low: o.data.materials.append(ml)


def join(objs):
    bpy.ops.object.select_all(action="DESELECT")
    dup = []
    for o in objs:
        c = o.copy(); c.data = o.data.copy(); bpy.context.collection.objects.link(c); dup.append(c); c.select_set(True)
    bpy.context.view_layer.objects.active = dup[0]; bpy.ops.object.join(); return bpy.context.view_layer.objects.active


H, L = join(high), join(low)
for o in high: bpy.data.objects.remove(o)
for o in low: o.hide_render = True
bpy.ops.object.select_all(action="DESELECT"); H.select_set(True); L.select_set(True); bpy.context.view_layer.objects.active = L


def bake(kind, size, samples, color=False, name="x"):
    im = bpy.data.images.new(name, size, size, float_buffer=False); im.colorspace_settings.name = "sRGB" if color else "Non-Color"
    img.image = im; sce.cycles.samples = samples
    bpy.ops.object.bake(type=kind, use_selected_to_active=True, cage_extrusion=0.03, max_ray_distance=0.07, margin=8, normal_space="TANGENT")
    a = np.empty(size * size * 4, np.float32); im.pixels.foreach_get(a); print("baked", name, flush=True)
    return im, a.reshape(size, size, 4)


def save(a, name, color, q=88):
    s = a.shape[0]; im = bpy.data.images.new("o" + name, s, s); im.colorspace_settings.name = "sRGB" if color else "Non-Color"
    im.pixels.foreach_set(a.astype(np.float32).ravel()); im.filepath_raw = str(ROOT / f"web/shell_{name}.jpg"); im.file_format = "JPEG"
    sce.render.image_settings.quality = q; im.save(quality=q)


attr.attribute_name = "Col"; _, c = bake("EMIT", SIZE, 1, True, "color"); save(c, "color", True)
_, n = bake("NORMAL", SIZE, 2, False, "normal"); save(n, "normal", False, 92)
attr.attribute_name = "Rgh"; _, r = bake("EMIT", SIZE // 2, 1, False, "rough")
sce.world = bpy.data.worlds.new("w"); sce.world.light_settings.distance = 0.25
_, ao = bake("AO", SIZE // 2, 12, False, "ao")
save(np.stack([ao[..., 0], r[..., 0], np.zeros_like(r[..., 0]), np.ones_like(r[..., 0])], -1), "orm", False)

for o, off in zip(low, offs):
    co = np.empty(len(o.data.vertices) * 3, np.float32); o.data.vertices.foreach_get("co", co)
    o.data.vertices.foreach_set("co", (co.reshape(-1, 3) - off).astype(np.float32).ravel()); o.data.update(); o.data.materials.clear()
bpy.data.objects.remove(H); bpy.data.objects.remove(L)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=str(ROOT / "web/shell.glb"), export_format="GLB", export_yup=False, export_materials="NONE", use_selection=True)
print("DONE")
