// Two hands as an LED halftone in the site's coral. Drawn from a photo sheet of four hands.
const SRC_URL = 'https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261030_025250_100df7b8-31fd-4614-aa4a-c1b7d5b6b273.png&w=1600&q=85';
const SRC = {LA:[0, .06, .47, .40], RA:[.53, .06, .47, .40], LB:[0, .55, .47, .40], RB:[.53, .55, .47, .40]}, LOOP = 20, LEVELS = [0, .26, .52, .78, 1];
const cv = document.getElementById('dots'), g = cv.getContext('2d'), fr = x => x - Math.floor(x), hash = (a, b) => fr(Math.sin(a * 127.1 + b * 311.7) * 43758.5453);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }, mixAt = (t, on, off, d) => smooth(on, on + d, t) * (1 - smooth(off, off + d, t));
const field = () => { const c = document.createElement('canvas'); return {c, x:c.getContext('2d', {willReadFrequently:true})}; }, fA = field(), fB = field(), tiles = {};
let W, H, DPR, step, rowStep, cols, rows, R, seed, ready = false;
function resize() {
  W = cv.clientWidth; H = cv.clientHeight; DPR = Math.min(2, devicePixelRatio || 1); cv.width = W * DPR; cv.height = H * DPR;
  step = Math.max(5, W / 205); rowStep = step * 2.05; cols = Math.ceil(W / step); rows = Math.ceil(H / rowStep); R = step * .46;
  for (const f of [fA, fB]) { f.c.width = cols; f.c.height = rows; }
  seed = new Float32Array(cols * rows); for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) seed[j * cols + i] = .55 * hash(i, j) + .45 * hash(j * 3.1, 7.7);
}
function hand(f, tile, left, t) {
  const port = H > W, a = 2 * Math.PI * t / LOOP, ph = left ? 0 : Math.PI, hw = W * (port ? .66 : .53), hh = hw * (.40 * 1520) / (.47 * 2688), cy = H * (port ? .66 : .54);
  const reach = (.035 * Math.sin(a + ph) + .012 * Math.sin(2 * a + 1.3 + ph)) * W, x = left ? reach - W * .045 : W - hw + W * .045 - reach, sc = 1 + .07 * Math.sin(a + .9 + ph), rot = (left ? 1 : -1) * .045 * Math.sin(a + 2.1 + ph), px = left ? 0 : W, c = f.x;
  c.setTransform(cols / W, 0, 0, rows / H, 0, 0); c.translate(px, cy); c.rotate(rot); c.scale(sc, sc); c.translate(-px, -cy); c.drawImage(tile, x, cy - hh / 2, hw, hh);
}
function render(time) {
  if (!ready) return; const t = ((time % LOOP) + LOOP) % LOOP, port = H > W;
  for (const [f, l, r] of [[fA, 'LA', 'RA'], [fB, 'LB', 'RB']]) { f.x.setTransform(1, 0, 0, 1, 0, 0); f.x.fillStyle = '#fff'; f.x.fillRect(0, 0, cols, rows); f.x.globalCompositeOperation = 'multiply'; hand(f, tiles[l], true, t); hand(f, tiles[r], false, t); f.x.globalCompositeOperation = 'source-over'; }
  const A = fA.x.getImageData(0, 0, cols, rows).data, B = fB.x.getImageData(0, 0, cols, rows).data, mL = mixAt(t, 6.2, 14.6, 1.6), mR = mixAt(t, 2.4, 10.4, 1.6), tick = Math.floor(t * 7);
  g.setTransform(DPR, 0, 0, DPR, 0, 0); g.clearRect(0, 0, W, H); g.fillStyle = '#ff5a3c'; g.beginPath();
  for (let j = 0; j < rows; j++) {
    const shift = hash(j, tick) > .965 ? Math.round((hash(tick, j) - .5) * 8) : 0, y = (j + .5) * rowStep, ey = (y / H - (port ? .33 : .385)) / .085;
    for (let i = 0; i < cols; i++) {
      const s = seed[j * cols + i], m = i < cols / 2 ? mL : mR, k = (j * cols + clamp(i - shift, 0, cols - 1)) * 4;
      let v = clamp((1 - (s < m ? B : A)[k] / 255 - .16) / .42); if (v <= 0) continue;
      if (m > .001 && m < .999) { const d = Math.abs(s - m); if (d < .12) v *= d / .12 * (hash(i + tick, j) <= .4 ? .3 : 1); }
      const cx = Math.abs((i + .5) / cols - .5); v *= (.86 + .14 * Math.sin(t * 3.2 + s * 40)) * smooth(.035, .11, cx) * smooth(.85, 1.25, Math.hypot(cx / (port ? .44 : .2), ey));
      let q = 0; for (let n = 4; n > 0; n--) if (v >= LEVELS[n] - .13) { q = n; break; } if (!q) continue;
      const x = (i + .5) * step, r = q === 1 ? R * .38 : R * LEVELS[q]; g.moveTo(x + r, y); g.arc(x, y, r, 0, 6.2832);
    }
  }
  g.fill();
}
window.__render = render; addEventListener('resize', () => { resize(); if (still) render(0); }); resize();
const still = matchMedia('(prefers-reduced-motion: reduce)').matches; let seen = true, t0 = null; new IntersectionObserver(e => seen = e[0].isIntersecting).observe(cv);
const im = new Image(); im.crossOrigin = 'anonymous';
im.onload = () => { for (const k in SRC) { const [x, y, w, h] = SRC[k], c = document.createElement('canvas'), sw = w * im.width, sh = h * im.height; c.width = 420; c.height = Math.round(420 * sh / sw); const q = c.getContext('2d'); q.imageSmoothingQuality = 'high'; q.drawImage(im, x * im.width, y * im.height, sw, sh, 0, 0, c.width, c.height); tiles[k] = c; }
  ready = true; if (still) return render(0); const loop = n => { t0 ??= n; if (seen) render((n - t0) / 1000); requestAnimationFrame(loop); }; requestAnimationFrame(loop); };
im.src = SRC_URL;
// the part list swaps the picture beside it
const pic = document.querySelector('#pic img'), items = [...document.querySelectorAll('#partlist a')];
const show = a => { items.forEach(x => x.classList.toggle('on', x === a)); pic.src = `web/shots/${a.dataset.s}.webp`; };
items.forEach(a => { a.addEventListener('pointerenter', () => show(a)); a.addEventListener('focus', () => show(a)); });
new IntersectionObserver((e, o) => { if (e[0].isIntersecting) { items.forEach(a => { new Image().src = `web/shots/${a.dataset.s}.webp`; }); o.disconnect(); } }, {rootMargin:'600px'}).observe(pic);
