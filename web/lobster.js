// NeuroLobster NL-2: procedural lobster, driven by a recorded trial. Every pose is a function of the playhead t.
import * as THREE from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import DATA from './data.js';

const D = DATA.hero, DUR = 25, K = 30, $ = id => document.getElementById(id);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const ease = t => t * t * (3 - 2 * t);
const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const RAD = Math.PI / 180;

/* ---------- timeline ---------- */
const TR = {
  dist: [[0,15],[2.6,21],[3.3,21],[4.3,13],[6.1,13],[6.9,13],[8.7,13],[9.6,20],[11.6,18.5],[12.5,7.2],[14,6.6],[14.8,15],[16.4,15],[17.4,27],[21,27],[22.2,21],[25,15]],
  az:   [[0,1.25],[2.6,.72],[3.3,.72],[4.3,.55],[6.1,.35],[6.9,.62],[8.7,.4],[9.6,.5],[11.6,.95],[12.5,1.05],[14,.7],[14.8,-.35],[16.4,-.1],[17.4,.72],[25,1.25]],
  turn: [[17.4,0],[21.6,6.2832]],
  el:   [[0,.16],[2.6,.4],[3.3,.4],[4.3,.62],[6.1,.6],[6.9,.4],[8.7,.36],[9.6,.62],[11.6,.5],[12.5,.5],[14,.42],[14.8,.3],[16.4,.26],[17.4,.36],[21.6,.36],[25,.16]],
  tx:   [[0,1.4],[2.6,.2],[3.3,.2],[4.3,.4],[6.1,.4],[6.9,.55],[8.7,.55],[9.6,-.2],[11.6,0],[12.5,1.25],[14,1.25],[14.8,.5],[16.4,.5],[17.4,.2],[22.2,.2],[25,1.4]],
  ty:   [[0,1],[2.6,.7],[3.3,.7],[4.3,1.3],[6.1,1.3],[6.9,2.5],[8.7,2.5],[9.6,.9],[11.6,.9],[12.5,1.15],[14,1.15],[14.8,.9],[16.4,.9],[17.4,1.5],[21,1.5],[22.2,.7],[25,1]],
  tz:   [[14,0],[14.8,-2],[16.4,-2],[17.2,0]],
  open: [[3.6,0],[4.6,1],[8.7,1],[9.5,0],[17.4,0],[18.4,1],[20.4,1],[21.4,0]],
  stom: [[6.2,0],[7.1,1],[8.3,1],[9.1,0],[17.6,0],[18.6,.8],[20.2,.8],[21.2,0]],
  ghost:[[9,0],[9.8,1],[13.9,1],[14.6,0]],
  leg:  [[14.4,0],[15.2,1],[16.1,1],[16.8,0]],
  claw: [[0,0]],
  expl: [[17.4,0],[18.7,1],[20.2,1],[21.5,0]],
};
const sample = (k, t) => {
  if (t <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) if (t <= k[i][0]) {
    const a = k[i - 1], b = k[i];
    return b[0] === a[0] ? b[1] : mix(a[1], b[1], ease((t - a[0]) / (b[0] - a[0])));
  }
  return k[k.length - 1][1];
};
const SECT = [
  {t:0,    m:'WALKING',        s:'RECORDED TRIAL · CLICK ANY PART',  b:'WHOLE',     iso:'WHOLE BODY'},
  {t:3.4,  m:'CARAPACE OPEN',  s:'THE FOREGUT LIES UNDER THE DORSAL SHELL', b:'CARAPACE', iso:'CARAPACE', lab:'open', sub:0},
  {t:6.2,  m:'STOMACH OUT',    s:'THE STG DRIVES THIS, NOT THE LEGS',  b:'STOMACH',  iso:'FOREGUT + STG', lab:'stom', sub:1},
  {t:9.2,  m:'NERVOUS SYSTEM', s:'CORAL: SWING · TEAL: STANCE · BLUE: LOAD RETURNING', b:'NERVES', iso:'VENTRAL CORD', lab:'cord', sub:2},
  {t:12,   m:'BRAIN',          s:'ANATOMY ONLY · THE STUDY SETS ITS COMMAND BY HAND', b:'BRAIN', iso:'BRAIN + STG', lab:'brain', sub:4},
  {t:14.4, m:'LEG R2 APART',   s:'3 ACTUATED JOINTS · 1 LOAD SENSOR',  b:'LEG',   iso:'LEG R2', lab:'leg', sub:3},
  {t:17,   m:'TEARDOWN',       s:'ALL ASSEMBLIES APART · STILL WALKING', b:'ALL APART', iso:'ALL', lab:'all', det:1, on:['LABELS','EXPLODED','TURNTABLE']},
  {t:21.2, m:'WALKING',        s:'RECORDED TRIAL · CLICK ANY PART',  b:'WHOLE',     iso:'WHOLE BODY'},
];
const tourAt = t => { let s = SECT[0]; for (const x of SECT) if (t >= x.t) s = x; return s; };

/* ---------- renderer ---------- */
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({canvas, antialias:true, alpha:true, powerPreference:'high-performance'});
renderer.setClearColor(0, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.02;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), .04).texture;
scene.environmentIntensity = .62;
const camera = new THREE.PerspectiveCamera(26, 1, .1, 160);
const key = new THREE.DirectionalLight(0xffffff, 2.4);
key.position.set(5, 13, 7); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, {left:-10, right:10, top:10, bottom:-10, near:1, far:40});
key.shadow.bias = -.0005; key.shadow.normalBias = .025; key.shadow.radius = 5;
scene.add(key, key.target);
const fill = new THREE.DirectionalLight(0xbdeee9, .8); fill.position.set(-7, 3, -5); scene.add(fill);

/* ---------- materials ---------- */
const phys = o => new THREE.MeshPhysicalMaterial(o);
const shell = phys({color:0xffffff, vertexColors:true, roughness:.36, clearcoat:.85, clearcoatRoughness:.2, side:THREE.DoubleSide});
const ceramic = phys({color:0xf6f8f7, roughness:.34, clearcoat:.7, clearcoatRoughness:.22, side:THREE.DoubleSide});
const dark = new THREE.MeshStandardMaterial({color:0x10211f, roughness:.36, metalness:.7});
const steel = new THREE.MeshStandardMaterial({color:0x9db3b1, roughness:.3, metalness:.9});
const coral = phys({color:0xff5536, roughness:.32, clearcoat:.5, emissive:0xff3a18, emissiveIntensity:.14});
const aqua = phys({color:0x37cdbf, roughness:.25, clearcoat:.7, emissive:0x17b5a6, emissiveIntensity:.12});
const eyeM = phys({color:0x050e10, roughness:.05, metalness:.3, clearcoat:1, envMapIntensity:2});
const glass = phys({color:0xd6f5f1, roughness:.06, transparent:true, opacity:.2, depthWrite:false, side:THREE.DoubleSide, envMapIntensity:1.5});
glass.onBeforeCompile = s => {
  s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>',
    'float fr=pow(1.-abs(dot(normalize(vViewPosition),normal)),2.2);diffuseColor.a=mix(.12,.72,fr);outgoingLight+=vec3(.25,.75,.72)*fr*.3;\n#include <opaque_fragment>');
};
const shadowed = m => { m.castShadow = true; m.receiveShadow = true; return m; };

/* ---------- loft: stations [x, halfHeight, halfWidth, yOffset, zOffset] along +x ---------- */
const C0 = new THREE.Color(0x8e1a0c), C1 = new THREE.Color(0xd9371b), C2 = new THREE.Color(0xf47a45), cc = new THREE.Color();
function loft(st, {a = [-Math.PI, Math.PI], nu = 28, nv = 28, pow = 1, warp, tone = 0} = {}) {
  const n = st.length, pos = [], col = [], idx = [], uv = [];
  const at = (u, c) => {
    const f = u * (n - 1), i = Math.min(n - 2, Math.floor(f)), t = f - i, g = j => st[clamp(j, 0, n - 1)][c] || 0;
    const p0 = g(i - 1), p1 = g(i), p2 = g(i + 1), p3 = g(i + 2);
    return c === 0 ? mix(p1, p2, t) : .5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
  };
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
    const u = i / nu, ph = mix(a[0], a[1], j / nv), x = at(u, 0);
    let ry = Math.max(.001, at(u, 1)), rz = Math.max(.001, at(u, 2));
    const k = warp ? warp(x, ph, u) : 1;
    const c = Math.cos(ph), s = Math.sin(ph);
    pos.push(x, at(u, 3) + ry * k * Math.sign(c) * Math.abs(c) ** pow, at(u, 4) + rz * k * Math.sign(s) * Math.abs(s) ** pow);
    uv.push(j / nv, u);
    const speck = hash(Math.round(x * 9) * 13 + j * 7) * .16, side = clamp((1 - c) * .62 + tone + speck - .1);
    side < .5 ? cc.lerpColors(C0, C1, side * 2) : cc.lerpColors(C1, C2, side * 2 - 1);
    if (k < .985) cc.multiplyScalar(.72);
    col.push(cc.r, cc.g, cc.b);
  }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const p = i * (nv + 1) + j, q = p + nv + 1; idx.push(p, p + 1, q, p + 1, q + 1, q); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals(); g.userData = {nu, nv, closed: a[1] - a[0] > 6.2};
  return g;
}
const mesh = (g, m, parent, x = 0, y = 0, z = 0) => { const o = shadowed(new THREE.Mesh(g, m)); o.position.set(x, y, z); parent.add(o); return o; };
const grp = (parent, x = 0, y = 0, z = 0) => { const o = new THREE.Group(); o.position.set(x, y, z); parent.add(o); return o; };
const ringX = (r, tube) => new THREE.TorusGeometry(r, tube, 8, 36).rotateY(Math.PI / 2);
const discX = (r, h) => new THREE.CylinderGeometry(r, r, h, 24).rotateZ(Math.PI / 2);
const strip = g => { const x = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(x.attributes)) if (k !== 'position' && k !== 'normal') x.deleteAttribute(k); return x; };
const merge = l => mergeGeometries(l.map(strip));
const spike = (r, h) => new THREE.ConeGeometry(r, h, 10).rotateZ(-Math.PI / 2).translate(h / 2, 0, 0);

const world = new THREE.Group(); scene.add(world);
const body = grp(world);
const anchors = {}, anchor = (n, p, x = 0, y = 0, z = 0) => anchors[n] = grp(p, x, y, z);
const parts = []; // exploded offsets: [object, dx, dy, dz]
const ex = (o, x, y, z) => { parts.push({o, b:o.position.clone(), d:V(x, y, z)}); return o; };

/* ---------- thorax ---------- */
const CAR = [[-1.72,.60,.66,-.02],[-1.45,.70,.77,0],[-.8,.76,.84,.02],[0,.76,.83,.03],[.75,.69,.74,.02],[1.3,.54,.57,-.02],[1.72,.34,.36,-.05]];
const groove = (x, ph) => 1 - .055 * Math.exp(-(((x - .38 + .42 * Math.abs(Math.sin(ph))) / .06) ** 2)) - .03 * Math.exp(-(((x - 1.02) / .05) ** 2)) * (Math.abs(ph) > .7);
const halves = [];
for (const s of [1, -1]) {
  const piv = grp(body, 0, -.28, s * .74), g = grp(piv, 0, .28, -s * .74);
  mesh(loft(CAR, {a: s > 0 ? [.3, 2.05] : [-2.05, -.3], nu:70, nv:30, warp:groove}), shell, g);
  // branchial edge trim and rivets
  mesh(loft(CAR.map(c => [c[0], c[1] * 1.012, c[2] * 1.012, c[3]]), {a: s > 0 ? [1.93, 2.07] : [-2.07, -1.93], nu:50, nv:4}), ceramic, g);
  mesh(loft(CAR.map(c => [c[0], c[1] * 1.014, c[2] * 1.014, c[3]]), {a: s > 0 ? [.28, .35] : [-.35, -.28], nu:50, nv:3}), ceramic, g);
  const dots = []; for (let i = 0; i < 13; i++) { const u = -1.45 + i * .22, w = .8 - .07 * Math.max(0, u) ** 2; dots.push(new THREE.SphereGeometry(.02, 8, 6).translate(u, -.31, s * w * .955)); }
  mesh(merge(dots), dark, g);
  halves.push({piv, s}); ex(piv, 0, .25, s * 1.5);
}
anchor('car', halves[0].piv, -.3, .7, .05);
const dorsal = grp(body);
mesh(loft(CAR, {a:[-.29, .29], nu:40, nv:10}), glass, dorsal).castShadow = false;
for (const x of [-1.6, -.62, .4]) { const r = CAR.reduce((a, c) => Math.abs(c[0] - x) < Math.abs(a[0] - x) ? c : a); mesh(loft([[x - .05, r[1] * 1.012, r[2] * 1.012, r[3]], [x + .05, r[1] * 1.012, r[2] * 1.012, r[3]]], {a:[-.31, .31], nu:2, nv:10}), ceramic, dorsal); }
mesh(loft([[1.35,.16,.19,.36],[1.75,.12,.15,.36],[2.2,.07,.07,.42],[2.62,.004,.004,.52]], {tone:.1}), shell, dorsal);
for (const s of [1, -1]) for (const x of [1.72, 1.98]) { const o = mesh(spike(.035, .2), coral, dorsal, x, .43, s * .1); o.rotation.set(0, -s * .6, .45); }
ex(dorsal, .35, 1.75, 0);

const chassis = grp(body);
{
  mesh(loft([[-1.6,.2,.46,-.4],[-.6,.22,.55,-.42],[.6,.22,.5,-.42],[1.45,.16,.3,-.34]], {pow:.7}), dark, chassis);
  for (const x of [-1.3, -.72, -.18, .36, .9]) mesh(ringX(.52, .02).scale(1, .5, 1), aqua, chassis, x, -.4, 0);
  mesh(loft([[-1.55,.07,.4,-.62],[.2,.08,.36,-.62],[1.35,.05,.2,-.5]], {pow:.6}), ceramic, chassis);
}

/* ---------- foregut and STG ---------- */
const gut = grp(body, .55, .12, 0); ex(gut, 0, 1.3, 0);
const cardiac = mesh(new THREE.SphereGeometry(.4, 40, 28).scale(1.12, .92, 1), glass, gut, .28, 0, 0);
const pylM = phys({color:0xff5536, roughness:.3, clearcoat:.8, emissive:0xff3a18, emissiveIntensity:.2});
const pyl = grp(gut, -.36, -.06, 0);
const pylS = [0, 1, 2].map(i => mesh(new THREE.SphereGeometry(.2 - .03 * i, 28, 20), pylM, pyl, -.2 * i, -.03 * i, 0));
mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(-.75, -.1, 0), V(-1.1, -.16, 0), V(-1.7, -.1, 0), V(-2.1, -.05, 0)]), 30, .055, 12), glass, gut);
mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(.6, -.1, 0), V(.78, -.28, 0), V(.8, -.5, 0)]), 20, .08, 12), dark, gut);
const teeth = [0, 1, 2].map(i => { const a = i / 3 * 6.283 + Math.PI / 2, o = grp(gut, -.02, 0, 0); o.rotation.x = a; mesh(new THREE.ConeGeometry(.055, .2, 12).rotateX(Math.PI).translate(0, .17, 0), steel, o); return o; });
for (const x of [.05, .5]) mesh(ringX(.375, .014), steel, gut, x, 0, 0);
const stg = grp(gut, .05, .5, 0); mesh(new THREE.SphereGeometry(.12, 24, 16).scale(1.5, .55, 1), glass, stg);
const CELLC = [0xff5a3c, 0x0f9d8a, 0x3b5bdb];
const cells = CELLC.map((c, i) => { const m = phys({color:c, roughness:.3, emissive:c, emissiveIntensity:.1}); mesh(new THREE.SphereGeometry(.05, 18, 14), m, stg, .1 - i * .1, .01, i === 1 ? .045 : -.03); return m; });
const nerve = new THREE.MeshStandardMaterial({color:0xe2b33c, roughness:.4, emissive:0xe2a21c, emissiveIntensity:.35});
mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(-.12, .5, 0), V(-.3, .36, 0), V(-.4, .16, 0)]), 16, .012, 6), nerve, gut);
mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(.2, .5, 0), V(.62, .42, 0), V(.95, .12, 0)]), 16, .012, 6), nerve, gut);
anchor('stg', stg, 0, .05, 0); anchor('pyl', pyl, -.2, 0, .12); anchor('card', gut, .45, .15, .3);

/* ---------- nervous system: neuropil (glass) with somata in a rind around it, as in real arthropod ganglia.
   Layout follows gross anatomy; soma counts are illustrative. Only the STG cells and the thoracic half-centres carry simulated activity. */
const cord = grp(body, 0, -.3, 0); ex(cord, 0, -.02, 0);
const neuropil = phys({color:0xffd98a, roughness:.2, transparent:true, opacity:.34, depthWrite:false, emissive:0xe2a21c, emissiveIntensity:.18});
const LEGX = [.9, .36, -.18, -.72], soma = [], POPC = {rest:new THREE.Color(0xd9a441), P:new THREE.Color(0xff4a26), R:new THREE.Color(0x0f9d8a), brain:new THREE.Color(0x8f7fd6), smell:new THREE.Color(0xd07ab0)};
const ganglion = (x, y, z, rx, ry, rz, n, pop, leg = -1) => {
  const o = mesh(new THREE.SphereGeometry(1, 26, 18), neuropil, cord, x, y, z); o.scale.set(rx * .8, ry * .8, rz * .8); o.castShadow = false; o.renderOrder = 4;
  for (let i = 0; i < n; i++) { const k = soma.length, a = hash(k) * 6.283, c = hash(k + .37) * 2 - 1, q = Math.sqrt(1 - c * c), r = .92 + hash(k + .71) * .2; soma.push({x:x + rx * r * q * Math.cos(a), y:y + ry * r * c, z:z + rz * r * q * Math.sin(a), s:.013 + hash(k + .13) ** 3 * .03, pop:typeof pop === 'function' ? pop(k) : pop, leg}); }
};
const wire = (p, r = .02) => mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), 28, r, 7), nerve, cord);
for (const s of [1, -1]) {
  ganglion(1.62, .46, s * .1, .14, .11, .11, 170, 'brain');            // protocerebrum
  ganglion(1.42, .4, s * .19, .13, .13, .1, 190, 'smell');             // deutocerebrum, olfactory lobes
  ganglion(1.27, .3, s * .1, .09, .08, .08, 90, 'brain');              // tritocerebrum
  ganglion(1.02, .34, s * .36, .04, .035, .035, 26, 'rest');           // commissural ganglia
  wire([V(1.62, .46, s * .18), V(1.68, .5, s * .3), V(1.74, .5, s * .4)], .016);
  wire([V(1.45, .38, s * .25), V(1.62, .26, s * .34), V(1.95, .22, s * .42)], .016);
  wire([V(1.27, .28, s * .12), V(1.1, .3, s * .34), V(.98, .2, s * .32), V(1.0, .04, s * .16), V(.9, 0, s * .05)]);
  wire([V(1.02, .36, s * .34), V(1.12, .62, s * .2), V(1.16, .76, 0)], .01);
  wire([V(.9, 0, s * .045), V(-.72, 0, s * .045), V(-1.5, .05, s * .03), V(-4.4, .1, s * .02)]);
  ganglion(1.12, .02, s * .06, .1, .06, .07, 90, 'rest');              // suboesophageal
  LEGX.forEach((x, j) => ganglion(x, .02, s * .09, .13, .075, .09, 150, k => ['P', 'R', 'R', 'P', 'rest'][k % 5], (s > 0 ? 4 : 0) + j));
}
for (let k = 0; k < 6; k++) ganglion(-1.75 - k * .5, .07, 0, k === 5 ? .1 : .07, .045, .06, 44, 'rest');
wire([V(1.16, .76, 0), V(1.0, .92, 0), V(.75, .95, 0), V(.62, .93, 0)], .012); // stomatogastric nerve
const somas = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 9, 7), new THREE.MeshBasicMaterial({color:0xffffff, toneMapped:false}), soma.length); somas.frustumCulled = false; cord.add(somas);
{ const m = new THREE.Matrix4(); soma.forEach((o, i) => { m.makeScale(o.s, o.s, o.s).setPosition(o.x, o.y, o.z); somas.setMatrixAt(i, m); somas.setColorAt(i, POPC[o.pop]); }); }
const PULSE = 8 * 9 + 6, pulses = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 10), new THREE.MeshBasicMaterial({color:0xffffff, toneMapped:false, transparent:true, opacity:.95}), PULSE); pulses.frustumCulled = false; pulses.renderOrder = 7; scene.add(pulses);
const BLUE = new THREE.Color(0x3b5bdb), white = new THREE.Color(0xfff6e0), colT = new THREE.Color();
anchor('brain', cord, 1.62, .55, 0); anchor('olf', cord, 1.42, .4, .3); anchor('cog', cord, 1.02, .36, .36); anchor('tg', cord, .36, .08, .12); anchor('ag', cord, -2.75, .1, 0);

/* ---------- head ---------- */
const head = grp(body, 1.5, -.05, 0); ex(head, 1.0, .1, 0);
const whips = [];
for (const s of [1, -1]) {
  const e = grp(head, .12, .2, s * .25); e.rotation.y = -s * .5;
  mesh(new THREE.CylinderGeometry(.05, .07, .2, 14).rotateZ(-Math.PI / 2).translate(.08, 0, 0), ceramic, e);
  mesh(new THREE.SphereGeometry(.115, 28, 20), eyeM, e, .23, .02, 0); mesh(ringX(.095, .016), aqua, e, .16, .01, 0);
  if (s > 0) anchor('eye', e, .3, .06, 0);
  const b = grp(head, .12, -.1, s * .27); b.rotation.y = -s * .38; b.rotation.z = .12;
  mesh(loft([[0,.11,.11],[.2,.12,.12],[.42,.08,.08]]), shell, b); mesh(ringX(.09, .015), aqua, b, .42, 0, 0); mesh(loft([[.42,.07,.07],[.62,.065,.065],[.78,.04,.04]]), shell, b);
  let p = grp(b, .76, 0, 0); const chain = [];
  for (let i = 0; i < 22; i++) { const r = .035 * (1 - i / 24); const o = mesh(new THREE.CylinderGeometry(r * .93, r, .27, 8).rotateZ(-Math.PI / 2).translate(.13, 0, 0), i % 4 === 3 ? dark : coral, p); o.receiveShadow = false; chain.push(p); p = grp(p, .26, 0, 0); }
  whips.push({chain, s});
  for (const k of [0, 1]) mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(.15, .06, s * .08), V(.6, .14 + k * .12, s * (.14 + k * .06)), V(1.15, .22 + k * .22, s * (.2 + k * .2))]), 20, .016, 6), coral, head);
  const mx = mesh(loft([[0,.09,.07],[.3,.08,.07],[.55,.05,.05],[.75,.01,.01]]), shell, head, 0, -.3, s * .12); mx.rotation.z = -.35;
}

/* ---------- abdomen and tail fan ---------- */
const segs = []; let ap = body;
for (let k = 0; k < 6; k++) {
  const w = .74 - .055 * k, h = .56 - .05 * k;
  const g = grp(ap, k ? -.5 : -1.52, 0, 0), t = grp(g);
  mesh(loft([[-.6,h * 1.03,w * 1.04,-.03],[-.42,h * 1.02,w * 1.03,-.02],[-.2,h * .96,w * .96,0],[.12,h * .9,w * .9,0]], {a:[-1.75, 1.75], nu:16, nv:34, tone:k * .02}), shell, t);
  mesh(loft([[-.63,h * 1.045,w * 1.05,-.03],[-.565,h * 1.05,w * 1.055,-.03]], {a:[-1.76, 1.76], nu:2, nv:34}), ceramic, t);
  mesh(loft([[-.5,.1,w * .7,-h * .5],[.05,.1,w * .7,-h * .5]], {pow:.7, nu:4}), dark, t);
  for (const s of [1, -1]) {
    const pl = mesh(spike(.11, .34), shell, t, -.3, -.12, s * w * .97); pl.rotation.z = -Math.PI / 2 - .35; pl.scale.z = .45;
    pl.geometry = loft([[0,.13,.05],[.16,.1,.045],[.36,.004,.004]], {tone:.35, nu:8, nv:12});
    if (k > 0) { const sw = mesh(loft([[0,.03,.05],[.2,.02,.1],[.42,.008,.03]], {nu:8, nv:12}), ceramic, t, -.2, -h * .62, s * w * .42); sw.userData = {k, s}; sw.rotation.z = -2; segs.sw = segs.sw || []; segs.sw.push(sw); }
  }
  mesh(new THREE.BoxGeometry(.05, .02, .16), k % 2 ? aqua : coral, t, -.42, h * 1.02, 0);
  segs.push({g, k}); ex(g, k ? -.34 : -.75, 0, 0); ap = g;
}
anchor('tail', segs[2].g, -.3, .5, 0);
const fan = grp(ap, -.5, -.02, 0); ex(fan, -.5, 0, 0);
const blades = [0, 1, -1, 2, -2].map(i => {
  const g = grp(fan, 0, -Math.abs(i) * .035, i * .08), L = i ? 1.15 - Math.abs(i) * .06 : 1.12;
  mesh(loft([[0,.06,.1],[-.25 * L,.055,.24],[-.62 * L,.045,.33],[-.88 * L,.03,.29],[-L,.012,.14]], {tone:.16, nu:22}), shell, g);
  mesh(loft([[-.12 * L,.02,.02,.05],[-.8 * L,.012,.012,.035]], {nu:4, nv:8}), dark, g);
  mesh(loft([[-.86 * L,.034,.3],[-.93 * L,.03,.25]], {nu:3}), ceramic, g);
  return {g, i};
});

/* ---------- claws: crusher (left, -z) and cutter (right, +z) ---------- */
const claws = [-1, 1].map(s => {
  const f = s < 0 ? 1.12 : 1, thick = s < 0 ? 1.25 : 1;
  const g = grp(body, 1.18, -.22, s * .5); g.rotation.y = -s * .82; ex(g, .9, .1, s * 1.0);
  mesh(loft([[0,.13,.13],[.35,.17,.15],[.85,.2,.2],[1.05,.13,.15]]), shell, g); mesh(ringX(.15, .025), aqua, g, .06, 0, 0);
  const c = grp(g, 1.1, 0, 0); c.rotation.y = s * .55;
  mesh(new THREE.SphereGeometry(.13, 20, 14), dark, c); mesh(loft([[.02,.14,.15],[.25,.22,.24],[.5,.2,.22],[.6,.13,.14]]), shell, c);
  for (const x of [.2, .4]) mesh(spike(.035, .14), ceramic, c, x, .18, -s * .1).rotation.z = 1.1;
  const p = grp(c, .66, 0, 0); p.rotation.y = s * .5; p.scale.setScalar(f);
  mesh(new THREE.SphereGeometry(.14, 20, 14), dark, p); mesh(ringX(.17, .022), coral, p, .06, 0, 0);
  // palm flows into the fixed (outer) finger
  mesh(loft([[.05,.15,.16],[.3,.24 * thick,.34,0,0],[.75,.29 * thick,.47,0,s * .02],[1.15,.25 * thick,.42,0,s * .06],[1.45,.17 * thick,.24,0,s * .2],[1.95,.12 * thick,.15,0,s * .22],[2.35,.06,.07,0,s * .13],[2.56,.006,.006,0,s * .03]], {nu:54, nv:30, tone:.05, pow:.92}), shell, p);
  mesh(loft([[.62,.3 * thick,.482,0,s * .02],[.7,.302 * thick,.49,0,s * .02]], {nu:3, pow:.92}), ceramic, p);
  const d = grp(p, 1.2, 0, -s * .27);
  mesh(new THREE.CylinderGeometry(.1, .1, .5 * thick, 20), steel, d); mesh(new THREE.CylinderGeometry(.055, .055, .56 * thick, 16), coral, d);
  mesh(loft([[-.06,.13 * thick,.12],[.25,.15 * thick,.14,0,-s * .05],[.7,.11 * thick,.11,0,-s * .06],[1.08,.055,.055,0,s * .03],[1.26,.006,.006,0,s * .12]], {nu:30, tone:.12}), shell, d);
  const tee = [], td = [];
  for (let i = 0; i < (s < 0 ? 6 : 11); i++) { const u = i / (s < 0 ? 5 : 10), r = (s < 0 ? .06 : .034) * (1 - u * .45); tee.push(new THREE.SphereGeometry(r, 10, 8).translate(1.52 + u * .72, 0, s * (.08 - .0 * u + .02 * u))); td.push(new THREE.SphereGeometry(r, 10, 8).translate(.26 + u * .7, 0, s * (.085 - .02 * u))); }
  mesh(merge(tee), ceramic, p); mesh(merge(td), ceramic, d);
  if (s < 0) { anchor('crush', p, .8, .35, 0); } else { anchor('cut', p, .8, .3, 0); anchor('dact', d, .5, .12, 0); }
  return {g, c, p, d, s};
});

/* ---------- walking legs: same kinematic chain as the MuJoCo model ---------- */
const ATT = [.030, .012, -.006, -.024], SPL = [32, 10, -12, -34];
const GEO = {
  coxa: loft([[0,.13,.13],[.15,.16,.16],[.3,.11,.12]], {nu:10}),
  merus: loft([[.04,.09,.09],[.3,.125,.105],[.75,.11,.095],[1.02,.085,.08]], {nu:16, nv:18}),
  carpus: loft([[.04,.08,.08],[.2,.105,.095],[.42,.075,.075]], {nu:10, nv:18, tone:.1}),
  prop: loft([[.46,.066,.066],[.75,.07,.062],[1.06,.045,.045]], {nu:12, nv:18, tone:.2}),
  dact: loft([[1.08,.04,.04],[1.24,.028,.028],[1.38,.004,.004]], {nu:8, nv:12}),
  joint: discX(.085, .16).rotateY(Math.PI / 2), pin: discX(.04, .2).rotateY(Math.PI / 2), ring: ringX(.088, .014), ring2: ringX(.068, .012),
};
const legs = D.legs.map((name, i) => {
  const j = i % 4, s = i < 4 ? 1 : -1, az = s * (90 - SPL[j]) * RAD;
  const root = grp(body, ATT[j] * K, -.36, -s * .54), cx = grp(root);
  const p = {coxa:grp(cx), m0:grp(cx, .3), k0:null};
  mesh(GEO.coxa, shell, p.coxa); mesh(ringX(.14, .018), aqua, p.coxa, .04, 0, 0);
  const merus = p.m0; const mg = grp(merus); mesh(GEO.joint, dark, merus); mesh(GEO.pin, coral, merus); mesh(GEO.merus, shell, mg); mesh(GEO.ring, aqua, mg, .13, 0, 0);
  const knee = grp(merus, 1.08), kg = grp(knee), pg = grp(knee), dg = grp(knee);
  mesh(GEO.joint, dark, knee); mesh(GEO.pin, steel, knee); mesh(GEO.carpus, shell, kg); mesh(GEO.ring2, aqua, pg, .47, 0, 0); mesh(GEO.prop, shell, pg); mesh(GEO.dact, dark, dg);
  const nv = [mesh(new THREE.CylinderGeometry(.01, .01, 1.08, 7).rotateZ(Math.PI / 2).translate(.54, 0, 0), nerve, merus), mesh(new THREE.CylinderGeometry(.004, .01, 1.3, 7).rotateZ(Math.PI / 2).translate(.65, 0, 0), nerve, knee)];
  const out = V(Math.cos(az), 0, -Math.sin(az)); ex(root, out.x * 1.1 + (1.5 - j) * .28, 0, out.z * 1.1);
  return {nv, root, cx, merus, knee, mg, kg, pg, dg, az, s, i};
});
anchor('hip', legs[5].cx, .1, .12, 0); anchor('knee', legs[5].knee, 0, .1, 0); anchor('foot', legs[5].dg, 1.36, 0, 0); anchor('mer', legs[5].mg, .6, .12, 0);

/* ---------- stage: sea floor scrolled by the recorded path, foot-load discs, rings, particles ---------- */
const floorM = new THREE.ShaderMaterial({transparent:true, depthWrite:false, uniforms:{off:{value:new THREE.Vector2()}, o:{value:1}}, vertexShader:'varying vec2 p;void main(){p=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:'varying vec2 p;uniform vec2 off;uniform float o;void main(){vec2 q=p+off;float r=length(p);vec2 g=abs(fract(q/.6)-.5)*.6;float d=smoothstep(.034,.018,length(.3-g));vec2 h=abs(fract(q/3.)-.5)*3.;float w=.012+r*.0006;float l=max(smoothstep(w,0.,1.5-h.x),smoothstep(w,0.,1.5-h.y));float f=smoothstep(12.,3.,r);gl_FragColor=vec4(.35,.56,.56,(d*.5+l*.4)*f*o);\n#include <colorspace_fragment>\n}'});
const floor = new THREE.Mesh(new THREE.PlaneGeometry(26, 26).rotateX(-Math.PI / 2), floorM); scene.add(floor);
const shMat = new THREE.ShadowMaterial({color:0x1d5a5c, opacity:.2}); const sh = new THREE.Mesh(new THREE.PlaneGeometry(26, 26).rotateX(-Math.PI / 2), shMat); sh.position.y = -.004; sh.receiveShadow = true; scene.add(sh);
const discs = legs.map(() => { const o = new THREE.Mesh(new THREE.RingGeometry(.82, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({color:0xff5a3c, transparent:true, opacity:.8, depthWrite:false, toneMapped:false})); scene.add(o); return o; });
const rings = new THREE.Group(); rings.position.y = 1; scene.add(rings);
const ringObjs = [[7.2, .22, .3], [9.6, -.5, .2], [8.2, 1.28, -.2], [11.5, .55, -.5]].map(([r, rx, rz], i) => {
  const pts = []; for (let k = 0; k <= 180; k++) { const a = k / 180 * Math.PI * 2; pts.push(V(Math.cos(a) * r, Math.sin(a) * r, 0)); }
  const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), i % 2 ? new THREE.LineDashedMaterial({color:0x97bcbb, transparent:true, opacity:.4, dashSize:.16, gapSize:.12}) : new THREE.LineBasicMaterial({color:0x97bcbb, transparent:true, opacity:.45}));
  if (i % 2) l.computeLineDistances(); const o = new THREE.Group(); o.rotation.set(rx, 0, rz); o.add(l); rings.add(o); return o;
});
const SNOW = 110, snow = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), phys({color:0xffffff, roughness:.2, transparent:true, opacity:.65}), SNOW); snow.frustumCulled = false; scene.add(snow);

/* ---------- labels ---------- */
const LABELS = {
  open:[['car','CARAPACE','2 HALVES · HINGED',17,-6],['card','CARDIAC SAC','STORES FOOD',-20,-7],['eye','EYE','NOT SIMULATED',18,4]],
  stom:[['stg','STOMATOGASTRIC GANGLION','AB/PD · LP · PY',16,-9],['pyl','PYLORIC CHAMBER','CONTRACTS WITH THE TRACE',-19,3],['card','CARDIAC SAC','GASTRIC MILL INSIDE',17,2]],
  cord:[['tg','THORACIC GANGLIA','SIMULATED · 16 RATE UNITS',17,5],['stg','STG','SIMULATED · 3 CELLS',14,-11],['brain','BRAIN','ANATOMY ONLY',20,-5],['ag','ABDOMINAL GANGLIA','ANATOMY ONLY',-20,-8]],
  brain:[['brain','PROTOCEREBRUM','VISION · ANATOMY ONLY',15,-10],['olf','OLFACTORY LOBE','SMELL · ANATOMY ONLY',17,1],['cog','COMMISSURAL GANGLION','PROJECTS TO THE STG · ANATOMY ONLY',-17,4],['stg','STOMATOGASTRIC GANGLION','SIMULATED · AB/PD · LP · PY',-19,-9]],
  leg:[['hip','THORACO-COXAL JOINT','PROTRACTION · RETRACTION',-19,-9],['mer','COXO-BASAL JOINT','LEVATION · DEPRESSION',16,-10],['knee','MERO-CARPOPODITE JOINT','EXTENSION · FLEXION',18,-2],['foot','FOOT LOAD','TOUCH SENSOR → k_fb',17,7]],
  claw:[['crush','CRUSHER','LEFT · BLUNT TEETH',-20,-8],['cut','CUTTER','RIGHT · FINE TEETH',17,-7],['dact','DACTYL','MOVABLE FINGER',18,4]],
  all:[['stg','STG → STOMACH','PYLORIC RHYTHM',18,-12],['tg','THORACIC CORD → LEGS','WALKING RHYTHM',-21,-10],['foot','8 LEGS','24 ACTUATED JOINTS',20,8],['tail','ABDOMEN','6 SEGMENTS · PASSIVE',-22,6]],
};
const tagEl = []; for (let i = 0; i < 4; i++) {
  const d = document.createElement('div'); d.className = 'tag'; d.style.opacity = 0; d.onclick = () => { const p = TAGPART[d.dataset.a]; if (p && d.style.opacity > 0) open(p); }; $('tags').append(d);
  const l = document.createElementNS('http://www.w3.org/2000/svg', 'line'), c = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); c.setAttribute('r', 2.4); $('leaders').append(l, c); tagEl.push({d, l, c, key:''});
}

/* ---------- static hud ---------- */
for (let i = 0; i < 50; i++) $('loadbar').append(document.createElement('i'));
const armEls = D.legs.map((n, i) => { const d = document.createElement('button'); d.title = 'Open leg ' + n; d.onclick = e => { e.stopPropagation(); open('LEG', i); }; d.className = 'armrow'; d.innerHTML = `<span>${n}</span><u><i></i></u><s></s>`; $('arms').append(d); return {i:d.querySelector('i'), s:d.querySelector('s')}; });
const SUB = [['CARAPACE','PASSIVE SHELL'],['FOREGUT + STG','3 CELLS · 7 SYNAPSES'],['THORACIC CORD','8 HALF-CENTRES'],['WALKING LEGS','24 JOINTS · 8 LOAD SENSORS'],['BRAIN','NOT SIMULATED']];
const subEls = SUB.map((s, i) => { const d = document.createElement('button'); d.onclick = () => open(['CARAPACE', 'STOMACH', 'NERVES', 'LEG', 'BRAIN'][i]); d.className = 'sub'; d.innerHTML = `<span class="n">0${i + 1}</span><span>${s[0]}<i>${s[1]}</i></span><span class="ctag"></span>`; $('subs').append(d); return {d, tag:d.querySelector('.ctag')}; });
const ASM = {WHOLE:0, CARAPACE:0, STOMACH:0, NERVES:0, BRAIN:0, LEG:0, CLAWS:0, TAIL:0, 'ALL APART':0}, asmEls = {}, disEls = {};
for (const k in ASM) { const b = document.createElement('button'); b.textContent = k; b.onclick = () => open(k); $('asm').append(b); asmEls[k] = b; }
const manual = {}; let manSec = null, lastSec = null;
const flag = k => { if (k in manual) return manual[k]; const s = lastSec || SECT[0]; return k === 'LABELS' ? !!s.lab : k === 'FOOT LOAD' ? true : (s.on || []).includes(k); };
for (const k of ['LABELS', 'EXPLODED', 'FOOT LOAD', 'TURNTABLE']) { const b = document.createElement('button'); b.textContent = k; b.onclick = () => { manual[k] = !flag(k); manSec = lastSec; }; $('dis').append(b); disEls[k] = b; }
SECT.slice(1).forEach(s => { const e = document.createElement('em'); e.style.left = s.t / DUR * 100 + '%'; $('rail').append(e); });

/* ---------- recorded data access ---------- */
const lerpRow = (arr, t) => { const f = clamp(t * D.hz, 0, arr.length - 1.001), i = Math.floor(f), u = f - i, a = arr[i], b = arr[i + 1]; return a.map((x, j) => mix(x, b[j], u)); };
const volt = (c, t) => D.v[c][clamp(Math.round(t * D.v_hz), 0, D.v[c].length - 1)];
// chamber activation: low-pass of each cell's depolarisation, computed once so scrubbing works both ways
const act = D.v.map(v => { let a = 0; return v.map(x => a += (clamp((x + 50) / 30) - a) * (1 / D.v_hz / .12)); });
const actAt = (c, t) => act[c][clamp(Math.round(t * D.v_hz), 0, act[c].length - 1)];
const speedAt = t => { const a = lerpRow(D.pos, clamp(t - .5, 0, 24)), b = lerpRow(D.pos, clamp(t - .5, 0, 24) + 1); return Math.hypot(b[0] - a[0], b[1] - a[1]) * 100; };

const chart = $('chart'), cx = chart.getContext('2d');
function drawChart(t) {
  const w = chart.clientWidth, h = chart.clientHeight, dpr = Math.min(devicePixelRatio, 2); if (!w) return;
  if (chart.width !== Math.round(w * dpr)) { chart.width = Math.round(w * dpr); chart.height = Math.round(h * dpr); }
  cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, w, h); const win = 4, row = h / 3;
  ['#ff5a3c', '#0f9d8a', '#3b5bdb'].forEach((c, k) => {
    cx.strokeStyle = '#d3e8e7'; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(0, row * (k + 1) - 2); cx.lineTo(w, row * (k + 1) - 2); cx.stroke();
    cx.strokeStyle = c; cx.lineWidth = 1.1; cx.beginPath(); const n = Math.round(w * 3);
    for (let i = 0; i <= n; i++) { const tt = t - win * (1 - i / n); if (tt < 0) continue; const y = row * (k + 1) - 4 - (volt(k, tt) + 80) / 130 * (row - 6); cx.lineTo(i / n * w, y); } cx.stroke();
  });
}

/* ---------- layout + input ---------- */
let W = 1, H = 1; const hero = $('hero');
function resize() { W = hero.clientWidth; H = hero.clientHeight; renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75)); renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix(); $('leaders').setAttribute('viewBox', `0 0 ${W} ${H}`); dirty = true; }
let playT = 0, playing = !matchMedia('(prefers-reduced-motion: reduce)').matches, ox = 0, oy = 0, oxs = 0, oys = 0, drag = null, scrub = false, dirty = true, visible = true;
if (!playing) playT = 2.6;
const icon = () => { $('pi').setAttribute('d', playing ? 'M2 1h3v10H2zM7 1h3v10H7z' : 'M3 1l8 5-8 5z'); $('play').setAttribute('aria-label', playing ? 'Pause' : 'Play'); };
const seekTo = t => { snap = true; playT = clamp(t, 0, DUR - .001); for (const k in manual) delete manual[k]; };
$('play').onclick = () => { playing = !playing; icon(); }; icon();
addEventListener('resize', resize); resize();
canvas.addEventListener('pointerdown', e => { drag = [e.clientX, e.clientY]; down = [e.clientX, e.clientY]; hover(null); canvas.classList.add('drag'); canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', e => { if (!drag) { if (e.pointerType === 'mouse') moved = e; return; } ox -= (e.clientX - drag[0]) * .006; if (e.pointerType !== 'touch') oy = clamp(oy + (e.clientY - drag[1]) * .004, -.5, .9); drag = [e.clientX, e.clientY]; });
const end = () => { drag = null; canvas.classList.remove('drag'); }; canvas.addEventListener('pointerup', e => { end(); if (Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 6) { const h = pick(e); h ? open(h.part, h.leg, true) : mode === 'explore' && open('WHOLE'); } }); canvas.addEventListener('pointerleave', () => { moved = null; hover(null); }); canvas.addEventListener('pointercancel', end);
const rail = $('rail'), railX = e => { const r = rail.getBoundingClientRect(); playT = clamp((e.clientX - r.left) / r.width, 0, .9999) * DUR; settle = 0; };
rail.addEventListener('pointerdown', e => { scrub = true; rail.setPointerCapture(e.pointerId); railX(e); }); rail.addEventListener('pointermove', e => { if (scrub) railX(e); });
rail.addEventListener('pointerup', () => scrub = false); rail.addEventListener('pointercancel', () => scrub = false);
rail.addEventListener('keydown', e => { const d = {ArrowRight:.5, ArrowLeft:-.5}[e.key]; if (d) { e.preventDefault(); seekTo(playT + d); } });
addEventListener('keydown', e => { if (e.code === 'Space' && visible && !/BUTTON|A|INPUT|SUMMARY/.test(e.target.tagName)) { e.preventDefault(); $('play').click(); } });
new IntersectionObserver(e => { visible = e[0].isIntersecting; }, {threshold:.02}).observe(hero);

const S = {}, E = {}; let shiftV = 0, snap = true, ek = .1, settle = 0;
const tmp = V(0, 0, 0), qB = new THREE.Quaternion(), qY = new THREE.Quaternion(), eu = new THREE.Euler(), m4 = new THREE.Matrix4(), q0 = new THREE.Quaternion(), sc = V(1, 1, 1);
const setTxt = (e, v) => { if (e.textContent !== v) e.textContent = v; };
/* ---------- explore mode: every part opens on click, the recorded walk keeps running ---------- */
let mode = 'tour', legSel = 5, down = [0, 0], moved = null;
const TAGPART = {car:'CARAPACE', card:'STOMACH', pyl:'STOMACH', stg:'STOMACH', eye:'BRAIN', brain:'BRAIN', olf:'BRAIN', cog:'BRAIN', tg:'NERVES', ag:'NERVES', hip:'LEG', mer:'LEG', knee:'LEG', foot:'LEG', crush:'CLAWS', cut:'CLAWS', dact:'CLAWS', tail:'TAIL'};
const at = (t, o = {}) => { const r = {}; for (const k in TR) r[k] = sample(TR[k], t); r.turn = 0; return {...r, ...o}; };
const sect = (i, S, o = {}) => ({...SECT[i], S, ...o});
const VIEW = {
  WHOLE: sect(0, at(2.9), {s:'CLICK ANY PART TO OPEN IT'}), CARAPACE: sect(1, at(5.2)), STOMACH: sect(2, at(7.7)), NERVES: sect(3, at(10.6)), BRAIN: sect(4, at(13.2)),
  CLAWS: sect(0, at(2.9, {dist:12, az:1.0, el:.5, tx:2.7, ty:.7, claw:1}), {m:'CLAWS', s:'POSED · PASSIVE MASS IN THE PHYSICS', b:'CLAWS', iso:'CLAWS', lab:'claw'}),
  TAIL: sect(0, at(2.9, {dist:13, az:-.55, el:.5, tx:-2.4, ty:.8}), {m:'TAIL', s:'6 SEGMENTS ON SPRINGS', b:'TAIL', iso:'ABDOMEN', lab:'tail'}),
  'ALL APART': sect(6, at(19.4), {on:['LABELS', 'EXPLODED']}),
};
LABELS.tail = [['tail', 'ABDOMEN', '6 SEGMENTS · SPRUNG JOINTS', -16, -9]];
const legView = D.legs.map((n, i) => { const S = at(15.6), j = i % 4; S.tx += (ATT[j] - ATT[1]) * K; if (i < 4) { S.az = Math.PI - S.az; S.tz *= -1; } return sect(5, S, {m:`LEG ${n} APART`, iso:'LEG ' + n}); });
let view = VIEW.WHOLE, openKey = 'WHOLE';
const win = $('win'), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
function setMode(m) {
  if (m !== mode) { if (m === 'explore') { ox = oy = 0; } mode = m; settle = 1.4; hover(null); }
  document.documentElement.dataset.mode = m; $('mT').setAttribute('aria-pressed', m === 'tour'); $('mE').setAttribute('aria-pressed', m === 'explore');
  setTxt($('hint'), m === 'tour' ? 'CLICK ANY PART TO STOP AND EXPLORE' : 'CLICK A PART · DRAG TO ORBIT');
  if (m === 'tour') { legSel = 5; legAnchors(); showWin(null); if (!playing) $('play').click(); }
}
function legAnchors() { const l = legs[legSel]; l.cx.add(anchors.hip); l.knee.add(anchors.knee); l.dg.add(anchors.foot); l.mg.add(anchors.mer); }
function open(k, leg = legSel, toggle = false) {
  if (toggle && mode === 'explore' && k === openKey && (k !== 'LEG' || leg === legSel)) k = 'WHOLE';
  for (const m in manual) delete manual[m];
  if (k === 'LEG') { legSel = leg; legAnchors(); }
  view = k === 'LEG' ? legView[leg] : VIEW[k]; openKey = k; ox = oxs = Math.atan2(Math.sin(oxs), Math.cos(oxs)); ox = oy = 0; setMode('explore'); showWin(k === 'WHOLE' ? null : k);
}
// what each window says: [title, tag, text, chart, link]
const INFO = {
  CARAPACE:['Carapace', 'DRAWN', 'Two hinged halves under a clear plate, sculpted in Blender. In the physics the body is a set of simple shapes, so the shell does not affect walking.', null, 'methods'],
  STOMACH:['Stomach and STG', 'SIMULATED', 'Three groups of cells fire in turn. AB/PD opens the pyloric chamber, then LP and PY close it. This circuit moves food and never touches the legs.', 'volt', 'stomach'],
  NERVES:['Nerve cord', 'SIMULATED', 'Each leg has its own small oscillator in the thoracic ganglia. A swinging leg holds its neighbours down through the cord. That link keeps the legs in step.', 'swing', 'control'],
  BRAIN:['Brain', 'DRAWN', 'Shown for anatomy only. The study sets speed and direction by hand, where a real lobster would decide for itself.', null, 'limits'],
  CLAWS:['Claws', 'DRAWN', 'The heavy crusher is on the left and the finer cutter on the right. Their pose is ours, not a simulation result.', null, 'limits'],
  TAIL:['Tail', 'PASSIVE', 'Six segments joined by springs trail behind the body in the physics. The curl and the swimmerets in this view are drawn.', null, 'methods'],
  'ALL APART':['Everything apart', 'RECORDED', 'The same recorded walk with every assembly pulled away from its place. The legs still move as they did in the trial.', 'swing', 'methods'],
  LEG:['Leg', 'SIMULATED', 'Three driven joints and one load sensor. When the foot carries weight, the sensor tells this leg to keep pushing.', 'leg', 'gains'],
  PYLORIC:['Pyloric rhythm', 'SIMULATED', 'Membrane voltage of the three cell groups. One cycle takes 1.75 s in this network. Lobsters in the published recordings average 1.51 s.', 'volt', 'stomach'],
  GAIT:['Gait', 'SIMULATED', 'Bars show when each foot carries load. No gait is written into the controller, so this pattern is a result.', 'swing', 'walking'],
  LOAD:['Foot load', 'SIMULATED', 'Force under each foot. Together the feet carry the weight that buoyancy leaves, about 12% of the total. Open a leg by its row.', 'load', 'buoyancy'],
  BODY:['Body motion', 'SIMULATED', 'Height, pitch and roll of the trunk across the trial.', 'body', 'walking'],
};
const col = (a, j, k = 1) => t => { const f = clamp(t * D.hz, 0, a.length - 1.001), i = Math.floor(f); return mix(a[i][j], a[i + 1][j], f - i) * k; };
const att = D.quat.map(Q => { qB.set(Q[1], Q[3], -Q[2], Q[0]).normalize(); eu.setFromQuaternion(qB, 'YZX'); return [eu.z / RAD, eu.x / RAD]; });
const ROWS = {
  volt: () => ['AB/PD', 'LP', 'PY'].map((n, c) => ({n, c:['#ff5a3c', '#0f9d8a', '#3b5bdb'][c], f:t => volt(c, t), lo:-80, hi:50, dense:1})),
  swing: () => D.legs.map((n, i) => ({n, c:i < 4 ? '#0f9d8a' : '#3b5bdb', f:col(D.load, i), bar:1})),
  load: () => D.legs.map((n, i) => ({n, c:'#ff5a3c', f:col(D.load, i), lo:0, hi:260, fill:1})),
  leg: () => [{n:'LOAD', u:'mN', c:'#ff5a3c', f:col(D.load, legSel), lo:0, hi:260, fill:1}, ...['HIP', 'LIFT', 'KNEE'].map((n, j) => { const v = D.joints.map(r => r[legSel * 3 + j]); return {n, u:'°', c:'#0f9d8a', f:col(D.joints, legSel * 3 + j), lo:Math.min(...v), hi:Math.max(...v)}; })],
  body: () => [{n:'HEIGHT', u:'mm', f:col(D.pos, 2, 1000)}, {n:'PITCH', u:'°', f:col(att, 0)}, {n:'ROLL', u:'°', f:col(att, 1)}].map((r, i) => { const v = D.pos.map((_, k) => r.f(k / D.hz)); return {...r, c:['#ff5a3c', '#0f9d8a', '#3b5bdb'][i], lo:Math.min(...v), hi:Math.max(...v)}; }),
};
let rows = null;
function showWin(k) {
  win.hidden = !k; document.documentElement.classList.toggle('win', !!k); if (!k) { rows = null; return; }
  const [h, tag, text, chart, link] = INFO[k]; setTxt($('wh'), k === 'LEG' ? `Leg ${D.legs[legSel]}` : h); setTxt($('wt'), tag); $('wt').className = 'ctag' + (tag === 'SIMULATED' || tag === 'RECORDED' ? '' : ' idle'); setTxt($('wp'), text); $('wl').href = '#' + link;
  rows = chart ? ROWS[chart]() : null; $('wc').hidden = !rows; if (rows) $('wc').style.height = (W > 820 ? Math.min(26, 6 + rows.length * (rows[0].bar ? 2 : 4.4)) : 13) + 'rem';
}
function drawWin(t) {
  if (!rows) return; const c = $('wc'), g = c.getContext('2d'), w = c.clientWidth, h = c.clientHeight, dpr = Math.min(devicePixelRatio, 2), rem = parseFloat(getComputedStyle(document.documentElement).fontSize); if (!w) return;
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h); const fs = Math.max(10, .8 * rem), L = fs * 4.6, base = h - fs * 1.7, rh = base / rows.length, span = 8, t0 = clamp(t - 5, 0, DUR - span), X = x => L + (x - t0) / span * (w - L);
  g.font = `500 ${fs}px 'JetBrains Mono',monospace`; g.textBaseline = 'middle';
  rows.forEach((r, i) => { const y0 = rh * (i + 1) - rh * .12, hh = rh * .76; g.fillStyle = '#0e3a3d'; g.fillText(r.n, 0, y0 - hh / 2 - (r.u ? fs * .55 : 0)); if (r.u) { g.fillStyle = '#456b6d'; g.fillText(r.f(t).toFixed(r.u === '°' ? 1 : 0) + ' ' + r.u, 0, y0 - hh / 2 + fs * .75); }
    g.fillStyle = g.strokeStyle = r.c; const n = r.dense ? Math.round((w - L) * 2) : 200;
    if (r.bar) { g.fillStyle = '#e4f2f1'; g.fillRect(L, y0 - hh, w - L, hh); g.fillStyle = r.c; let a = null; for (let q = 0; q <= n; q++) { const x = t0 + q / n * span, on = q < n && r.f(x) > 3; if (on && a === null) a = x; if (!on && a !== null) { g.fillRect(X(a), y0 - hh, X(x) - X(a), hh); a = null; } } return; }
    g.beginPath(); for (let q = 0; q <= n; q++) { const x = t0 + q / n * span; g.lineTo(X(x), y0 - clamp((r.f(x) - r.lo) / (r.hi - r.lo)) * hh); }
    g.lineWidth = r.dense ? 1 : 1.6; g.stroke(); if (r.fill) { g.lineTo(w, y0); g.lineTo(L, y0); g.globalAlpha = .16; g.fill(); g.globalAlpha = 1; } });
  g.strokeStyle = '#0e3a3d'; g.lineWidth = 1; g.beginPath(); g.moveTo(X(t), 0); g.lineTo(X(t), base); g.stroke(); g.fillStyle = '#456b6d'; g.textBaseline = 'alphabetic';
  for (let x = Math.ceil(t0 / 2) * 2; x <= t0 + span; x += 2) { const s = x + ' s', m = g.measureText(s).width; g.fillText(s, clamp(X(x) - m / 2, L, w - m), h - 2); }
}
const CARD = {cJet:'PYLORIC', cPow:'GAIT', cArm:'LOAD', cDep:'BODY'};
for (const id in CARD) { const c = $(id), b = document.createElement('button'); b.className = 'xp'; b.setAttribute('aria-label', 'Open ' + INFO[CARD[id]][0]); b.innerHTML = '<svg viewBox="0 0 12 12"><path d="M7 1h4v4M11 1L6.5 5.5M5 11H1V7M1 11l4.5-4.5"/></svg>'; c.querySelector('.ct').append(b); c.classList.add('open'); c.onclick = () => { if (mode === 'tour') open('WHOLE'); showWin(CARD[id]); }; }
$('mT').onclick = () => { playT = 0; setMode('tour'); }; $('mE').onclick = () => open('WHOLE');
$('wx').onclick = () => { if (openKey !== 'WHOLE') open('WHOLE'); else showWin(null); };
addEventListener('keydown', e => { if (e.key === 'Escape' && !win.hidden) $('wx').click(); });
// picking
const own = (o, part, leg) => { o.userData.part = part; o.userData.leg = leg; };
halves.forEach(h => own(h.piv, 'CARAPACE')); own(dorsal, 'CARAPACE'); own(chassis, 'CARAPACE'); own(gut, 'STOMACH'); own(cord, 'NERVES'); own(head, 'BRAIN'); own(segs[0].g, 'TAIL'); claws.forEach(c => own(c.g, 'CLAWS')); legs.forEach((l, i) => own(l.root, 'LEG', i));
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function pick(e) {
  const r = canvas.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); ray.setFromCamera(ndc, camera);
  const list = []; body.traverseVisible(o => { if (o.isMesh && !o.isInstancedMesh && !(S.ghost > .5 && (shellMats.includes(o.material) || o.material === glass || o.material.userData.of))) list.push(o); });
  const h = ray.intersectObjects(list, false)[0]; if (!h) return null;
  let o = h.object; while (o && !o.userData.part) o = o.parent; if (!o) return null;
  let part = o.userData.part; if (part === 'NERVES' && cord.worldToLocal(h.point.clone()).x > 1.2) part = 'BRAIN';
  return {part, leg:o.userData.leg, o};
}
const tip = $('tip'), glow = new Map(); let lit = null, litM = [];
function hover(h, e) {
  if ((h && h.o) !== (lit && lit.o)) { litM.forEach(([o, m]) => { o.material = m; }); litM = []; lit = h;
    if (h) h.o.traverse(o => { if (!o.isMesh || o.isInstancedMesh || o.material.isShaderMaterial) return; let m = glow.get(o.material); if (!m) { m = o.material.clone(); m.userData.of = 1; if (m.emissive) { m.emissive.set(0xff5a3c); m.emissiveIntensity = .32; m.emissiveMap = null; } glow.set(o.material, m); } m.opacity = o.material.opacity; m.transparent = o.material.transparent; litM.push([o, o.material]); o.material = m; }); }
  canvas.style.cursor = h ? 'pointer' : ''; tip.hidden = !h; if (h) { setTxt(tip, h.part === 'LEG' ? 'Leg ' + D.legs[h.leg] : INFO[h.part][0]); tip.style.transform = `translate(${e.clientX + 14}px,${e.clientY - canvas.getBoundingClientRect().top + 14}px)`; }
}

/* ---------- frame ---------- */
let row = null;
function apply(t, wall) {
  const sec = mode === 'tour' ? tourAt(t) : view;
  for (const k in TR) { const goal = mode === 'tour' ? sample(TR[k], t) : view.S[k], full = Math.PI * 2;
    if (E[k] === undefined || snap) E[k] = goal; else if (k === 'turn' && mode !== 'tour') E[k] = 0; else { if (k === 'az') E[k] += Math.round((goal - E[k]) / full) * full; E[k] += (goal - E[k]) * (mode === 'tour' && settle <= 0 ? 1 : ek); } S[k] = E[k]; }
  snap = false;
  if (sec !== lastSec) { lastSec = sec; if (manSec && manSec !== sec) { for (const k in manual) delete manual[k]; manSec = null; } }
  if ('EXPLODED' in manual) { S.expl = manual.EXPLODED ? 1 : 0; if (manual.EXPLODED) { S.open = 1; S.stom = .8; } else if (sec.det) { S.open = S.stom = 0; } }
  const P = lerpRow(D.pos, t), Q = lerpRow(D.quat, t), J = lerpRow(D.joints, t), L = lerpRow(D.load, t), SW = lerpRow(D.swing, t);
  row = {P, Q, L, SW, eu};
  qB.set(Q[1], Q[3], -Q[2], Q[0]).normalize(); eu.setFromQuaternion(qB, 'YZX'); row.yaw = eu.y; row.pitch = eu.z / RAD; row.roll = eu.x / RAD;
  qY.setFromAxisAngle(V(0, 1, 0), -eu.y);
  body.quaternion.copy(qB).premultiply(qY); const lift = S.expl * 1.1 + S.stom * 0; body.position.set(0, P[2] * K + lift, 0);
  const cy = Math.cos(eu.y), sy = Math.sin(eu.y), wx = P[0] * K, wz = -P[1] * K; // heading-fixed camera frame
  floorM.uniforms.off.value.set((wx * cy - wz * sy) % 3, (wx * sy + wz * cy) % 3);
  for (const p of parts) p.o.position.copy(p.b).addScaledVector(p.d, S.expl);
  // shell
  halves.forEach(h => { h.piv.rotation.x = h.s * S.open * 1.15; });
  dorsal.position.y += S.open * (1 - S.expl) * 1.5; dorsal.position.x -= S.open * (1 - S.expl) * .55; dorsal.rotation.z = S.open * (1 - S.expl) * .5;
  dorsal.visible = S.stom < .35 || S.expl > .3;
  // foregut follows the voltage traces
  gut.position.y += S.stom * (1 - S.expl) * 1.5;
  const a = [0, 1, 2].map(c => actAt(c, t)); // PD dilates, LP and PY constrict
  const dil = 1 + .5 * a[0] - .28 * a[1] - .3 * a[2]; pylS.forEach((o, i) => o.scale.setScalar(clamp(i ? 1 + (dil - 1) * (1 - i * .25) : dil, .6, 1.4)));
  pylM.emissiveIntensity = .15 + .5 * Math.max(a[1], a[2]);
  cells.forEach((m, c) => { m.emissiveIntensity = .1 + 3 * clamp((volt(c, t) + 45) / 60); });
  // somata: colour = population, brightness = recorded swing/stance state of that leg
  if (S.ghost > .01 || S.open > .01 || S.expl > .01) { soma.forEach((o, i) => { let v = 0; if (o.leg >= 0 && o.pop !== 'rest') v = (o.pop === 'P' ? SW[o.leg] : 1 - SW[o.leg]) * (.55 + .45 * Math.sin(t * 9 + i * 1.7)); const base = POPC[o.pop]; if (o.leg >= 0 && o.pop !== 'rest') colT.copy(base).multiplyScalar(.35 + .75 * v).lerp(white, v * .3); else colT.copy(base).multiplyScalar(.8); somas.setColorAt(i, colT); }); somas.instanceColor.needsUpdate = true; }
  const op = 1 - S.ghost * .945, tr = op < .995; for (const m of shellMats) { if (m.transparent !== tr) { m.transparent = tr; m.needsUpdate = true; } m.opacity = op; m.depthWrite = op > .5; }
  // legs
  legs.forEach(l => {
    const tc = J[l.i * 3] * RAD, cb = J[l.i * 3 + 1] * RAD, mc = J[l.i * 3 + 2] * RAD;
    l.cx.rotation.y = l.az - l.s * tc; l.merus.rotation.z = 25 * RAD + cb; l.knee.rotation.z = -100 * RAD + mc;
    const e = Math.max(S.expl * .55, l.i === legSel ? S.leg : 0);
    if (l.i === legSel) { l.root.position.y += S.leg * .9; l.root.position.z -= l.s * S.leg * .5; }
    l.nv.forEach(o => { o.visible = S.ghost > .3; });
    l.merus.position.x = .3 + e * .4; l.mg.position.x = e * .28; l.knee.position.x = 1.08 + e * .62; l.kg.position.x = e * .24; l.pg.position.x = e * .5; l.dg.position.x = e * .8;
  });
  // posed, not simulated: antennae, tail curl, swimmerets, claw opening
  whips.forEach(w => w.chain.forEach((p, i) => { p.rotation.y = w.s * (i < 6 ? -.055 : .012) * -1 + .012 * Math.sin(t * 1.1 - i * .25 + w.s); p.rotation.z = (i < 5 ? .05 : -.008) + .014 * Math.sin(t * 1.4 - i * .3 + w.s * 2); }));
  segs.forEach(s => { s.g.rotation.z = (s.k ? .045 : .02) + .012 * Math.sin(t * .9 - s.k * .5); });
  segs.sw.forEach(o => { o.rotation.z = -2 + .4 * Math.sin(t * 5 + o.userData.k * .8); });
  blades.forEach(b => { b.g.rotation.y = -b.i * (.3 + S.expl * .06); b.g.position.x = b.i ? -S.expl * .25 : 0; });
  claws.forEach(c => { c.g.rotation.z = .1 + .02 * Math.sin(t * .8 + c.s) + S.claw * .06; c.d.rotation.y = c.s * (.16 + S.claw * .55 + .04 * Math.sin(t * .7 + c.s)); c.d.position.x = 1.2 + S.expl * .35; c.p.position.x = .66 + S.expl * .5; c.c.position.x = 1.1 + S.expl * .4; });
  body.updateMatrixWorld(true);
  // impulses on the leg nerves: outward = motor command, inward = foot load. Sizes come from the record.
  { const g = S.ghost, pt = [V(0,0,0), V(0,0,0), V(0,0,0), V(0,0,0), V(0,0,0)], seg = V(0,0,0); let n = 0;
    legs.forEach((l, i) => { pt[0].set(LEGX[i % 4], -.28, i < 4 ? -.09 : .09).applyMatrix4(body.matrixWorld); l.cx.getWorldPosition(pt[1]); l.merus.getWorldPosition(pt[2]); l.knee.getWorldPosition(pt[3]); pt[4].set(1.34, 0, 0).applyMatrix4(l.knee.matrixWorld);
      for (let k = 0; k < 9; k++) { const mot = k < 5, u = ((t * (mot ? 1.1 : 1.3) + k / (mot ? 5 : 4) + i * .13) % 1), f = (mot ? u : 1 - u) * 3.999, j = Math.floor(f), sw = SW[i], w = mot ? .75 : clamp(L[i] / 180);
        seg.lerpVectors(pt[j], pt[j + 1], f - j); if (!mot) seg.y += .05; m4.compose(seg, q0, sc.setScalar(Math.max(1e-5, g * w * .05 * clamp(S.dist / 19, .3, 1)))); pulses.setMatrixAt(n, m4); pulses.setColorAt(n++, mot ? (sw > .5 ? POPC.P : POPC.R) : BLUE); } });
    for (let k = 0; k < 6; k++) { const u = (t * .8 + k / 6) % 1; seg.set(mix(1.16, .62, u), .5 + .18 * Math.sin(u * 2.4), 0).applyMatrix4(body.matrixWorld); m4.compose(seg, q0, sc.setScalar(Math.max(1e-5, g * .025 * clamp(S.dist / 14, .4, 1)))); pulses.setMatrixAt(n, m4); pulses.setColorAt(n++, POPC.rest); }
    pulses.instanceMatrix.needsUpdate = true; pulses.instanceColor.needsUpdate = true; pulses.visible = g > .01; }
  // stage
  legs.forEach((l, i) => { tmp.set(1.38, 0, 0).applyMatrix4(l.knee.matrixWorld); const f = L[i], o = discs[i]; o.visible = flag('FOOT LOAD') && f > 3 && S.expl < .02 && S.dist > 9.5 && !(i === legSel && S.leg > .02); o.position.set(tmp.x, .012, tmp.z); o.scale.setScalar(.1 + Math.sqrt(f) * .032); });
  floorM.uniforms.o.value = 1 - S.expl * .5; shMat.opacity = .2 - S.ghost * .1;
  ringObjs.forEach((o, i) => { o.rotation.y = t * .03 * (i % 2 ? 1 : -1) + i; }); rings.scale.setScalar(1 + S.expl * .15);
  for (let i = 0; i < SNOW; i++) { const h1 = hash(i + 3), h2 = hash(i * 2 + 9), h3 = hash(i * 5 + 1), x = ((h1 * 24 - wx * (.7 + h3 * .3)) % 24 + 24) % 24 - 12; tmp.set(x, .3 + h2 * 6 + .2 * Math.sin(t * .5 + i), (h3 - .5) * 14); m4.compose(tmp, q0, sc.setScalar(.012 + h2 * .022)); snow.setMatrixAt(i, m4); } snow.instanceMatrix.needsUpdate = true;
  // camera
  oxs += (ox - oxs) * .12; oys += (oy - oys) * .12;
  const turn = 'TURNTABLE' in manual ? (manual.TURNTABLE ? wall * .5 : 0) : S.turn, az = S.az + turn + oxs, el = clamp(S.el + oys, .03, 1.45);
  const d = S.dist * clamp(1.4 / camera.aspect, 1, 3);
  tmp.set(S.tx, S.ty, S.tz); camera.position.set(tmp.x + Math.sin(az) * Math.cos(el) * d, tmp.y + Math.sin(el) * d, tmp.z + Math.cos(az) * Math.cos(el) * d); camera.lookAt(tmp);
  // an open window covers the left side, so the model moves right to stay in view
  const wide = W > 820, goal = win.hidden ? 0 : wide ? .05 * W : .2 * H; shiftV += (goal - shiftV) * (snap || still ? 1 : ek); camera.setViewOffset(W, H, wide ? -shiftV : 0, wide ? 0 : shiftV, W, H);
}
const sg = (v, n = 2) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(n);
function hud(t) {
  const sec = lastSec, {P, L, SW} = row, tot = L.reduce((a, b) => a + b, 0) / 1000 / D.weight_N;
  drawChart(t); drawWin(t);
  setTxt($('per'), D.net.features.period.toFixed(2)); setTxt($('spd'), speedAt(t).toFixed(1)); setTxt($('down'), String(L.filter(x => x > 3).length));
  setTxt($('loadv'), Math.round(tot * 100) + '%'); [...$('loadbar').children].forEach((b, i) => { b.style.background = i / 50 < tot / 1.5 ? (i > 38 ? 'var(--coral)' : i > 16 ? 'var(--teal)' : 'var(--ink)') : ''; });
  armEls.forEach((a, i) => { a.i.style.width = clamp(L[i] / 250) * 100 + '%'; a.i.style.background = SW[i] > .5 ? 'var(--faint)' : 'var(--coral)'; setTxt(a.s, SW[i] > .5 && L[i] < 3 ? 'SWING' : Math.round(L[i]) + ' mN'); });
  setTxt($('rt'), t.toFixed(2) + ' S'); $('st').innerHTML = `<span class="dot${sec.lab ? ' hot' : ''}"></span>${mode === 'tour' ? 'TOUR' : 'EXPLORE'}`;
  setTxt($('mm'), sec.m); setTxt($('ms'), sec.s); setTxt($('msg'), 'VIEW · ' + sec.iso); setTxt($('iso'), 'ISOLATE · ' + sec.iso);
  const pct = t / DUR * 100 + '%'; $('fill').style.width = pct; $('knob').style.left = pct; rail.setAttribute('aria-valuenow', t.toFixed(1)); setTxt($('tc'), `${t.toFixed(1).padStart(4, '0')} / 25.0 S`);
  setTxt($('dd'), (P[2] * 1000).toFixed(1) + ' MM'); setTxt($('dv'), (Math.hypot(P[0], P[1]) * 100).toFixed(1) + ' CM'); setTxt($('dp'), sg(row.pitch) + '°'); setTxt($('dr'), sg(row.roll) + '°'); setTxt($('hold'), sg(row.yaw / RAD, 1) + '°');
  $('hg').setAttribute('transform', `rotate(${(row.roll * 4).toFixed(2)}) translate(0 ${(row.pitch * 4).toFixed(2)})`);
  const PY = ['AB/PD', 'LP', 'PY'], va = [0, 1, 2].map(c => actAt(c, t)), top = va.indexOf(Math.max(...va)); const st = ['CLOSED', PY[top] + ' ACTIVE', SW.filter(x => x > .5).length + ' IN SWING', 'RECORDED', 'INPUT ONLY'];
  subEls.forEach((s, i) => { const hot = sec.sub === i || sec.det; s.d.classList.toggle('on', sec.sub === i); setTxt(s.tag, sec.det ? 'APART' : i === 0 && S.open > .1 ? 'OPEN' : st[i]); s.tag.className = 'ctag' + (hot ? ' hot' : i === 0 || i === 4 ? ' idle' : ''); });
  for (const k in asmEls) asmEls[k].classList.toggle('on', sec.b === k); for (const k in disEls) { disEls[k].classList.toggle('on', flag(k)); disEls[k].setAttribute('aria-pressed', flag(k)); }
  const want = flag('LABELS') && W > 820 ? (LABELS[sec.lab] || LABELS.all) : [], rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
  tagEl.forEach((e, i) => {
    const l = want[i]; if (!l) { e.d.style.opacity = 0; e.d.style.pointerEvents = 'none'; e.l.setAttribute('opacity', 0); e.c.setAttribute('opacity', 0); return; }
    if (e.key !== l[1]) { e.key = l[1]; e.d.dataset.a = l[0]; e.d.innerHTML = `<b></b>${l[1]}<i>${l[2]}</i>`; }
    tmp.setFromMatrixPosition(anchors[l[0]].matrixWorld).project(camera);
    const x = (tmp.x + 1) / 2 * W, y = (1 - tmp.y) / 2 * H, left = l[3] < 0, w = e.d.offsetWidth;
    const lx = left ? clamp(W / 2 + l[3] * rem * .92, (win.hidden ? 27 : 35) * rem + w, W) : clamp(W / 2 + l[3] * rem * .92, 0, W - 27 * rem - w), ly = clamp(H / 2 + l[4] * rem * 1.25, 12 * rem, H - 21 * rem);
    e.d.style.transform = `translate(${lx - (left ? w : 0)}px,${ly - .5 * rem}px)`; e.d.style.opacity = 1; e.d.style.pointerEvents = 'auto';
    e.l.setAttribute('x1', x); e.l.setAttribute('y1', y); e.l.setAttribute('x2', left ? lx + .4 * rem : lx - .4 * rem); e.l.setAttribute('y2', ly); e.l.setAttribute('opacity', .8); e.c.setAttribute('cx', x); e.c.setAttribute('cy', y); e.c.setAttribute('opacity', 1);
  });
}
let last = performance.now();
function draw(t, wall = 0) { apply(t, wall); renderer.render(scene, camera); hud(t); }
function loop(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  if (visible) { ek = still ? 1 : 1 - Math.exp(-dt * 4.2); settle -= dt; if (moved && !drag) { hover(pick(moved), moved); moved = null; } if (playing && !scrub) playT = (playT + Math.max(0, dt)) % DUR; draw(playT, now / 1000); }
  requestAnimationFrame(loop);

}
// Every shell part gets a stable id (creation order); blender/sculpt.py sculpts and bakes the same parts.
const shellParts = []; body.traverse(o => { if (o.isMesh && o.material === shell) shellParts.push(o); });
const uniq = [...new Set(shellParts.map(o => o.geometry))];
const shellB = phys({roughness:1, metalness:0, clearcoat:.55, clearcoatRoughness:.28, side:THREE.DoubleSide, normalScale:new THREE.Vector2(1, 1)});
const shellMats = [shell, ceramic, aqua, coral, steel, dark];
async function loadSculpt() {
  const {GLTFLoader} = await import('three/addons/loaders/GLTFLoader.js'), tl = new THREE.TextureLoader();
  const tex = async (n, srgb) => { const x = await tl.loadAsync(`web/shell_${n}.jpg`); x.flipY = false; x.anisotropy = 8; if (srgb) x.colorSpace = THREE.SRGBColorSpace; return x; };
  const [g, c, nm, orm] = await Promise.all([new GLTFLoader().loadAsync('web/shell.glb'), tex('color', 1), tex('normal'), tex('orm')]);
  const by = {}; g.scene.traverse(o => { if (o.isMesh) by[o.name] = o.geometry; });
  if (uniq.some((_, i) => !by['p' + i])) throw new Error('shell.glb does not match the model: re-run blender/sculpt.py');
  Object.assign(shellB, {map:c, normalMap:nm, roughnessMap:orm, aoMap:orm}); shellB.needsUpdate = true;
  shellParts.forEach(o => { o.geometry = by['p' + uniq.indexOf(o.geometry)]; o.material = shellB; }); shellMats.push(shellB);
}
if (!location.search.includes('dump')) loadSculpt().then(() => { document.documentElement.dataset.sculpt = 'ready'; if (!playing) draw(playT); }).catch(e => console.error('sculpt:', e.message));
window.NL = {dump:() => uniq.map((g, i) => ({id:'p' + i, ...g.userData, pos:Array.from(g.attributes.position.array, x => +x.toFixed(4))})), state:() => ({mode, openKey, leg:D.legs[legSel], win:!win.hidden, playT}), at:n => { const v = new THREE.Vector3().setFromMatrixPosition(anchors[n].matrixWorld).project(camera); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H]; }, seek:t => { snap = true; playT = t; playing = false; icon(); oxs = ox; oys = oy; draw(t); }, info:() => renderer.info.render, legs, body};
requestAnimationFrame(loop);
// links: ?mode=explore, ?part=stomach, ?part=leg&leg=L1; ?t=8 pauses at 8 s; ?clean hides the panels
const Q = new URLSearchParams(location.search), wantPart = {whole:'WHOLE', carapace:'CARAPACE', stomach:'STOMACH', nerves:'NERVES', brain:'BRAIN', claws:'CLAWS', tail:'TAIL', apart:'ALL APART', leg:'LEG'}[Q.get('part')];
document.documentElement.classList.toggle('clean', Q.has('clean')); setMode('tour');
if (wantPart || Q.get('mode') === 'explore') { const l = D.legs.indexOf(Q.get('leg')); open(wantPart || 'WHOLE', l < 0 ? 5 : l); settle = 0; snap = true; }
if (Q.has('t')) window.NL.seek(clamp(+Q.get('t') || 0, 0, 24.99));
if (new URLSearchParams(location.search).has('dump')) { const p = document.createElement('pre'); p.id = 'dump'; p.textContent = JSON.stringify(window.NL.dump()); document.body.replaceChildren(p); }
