// Der Himmel auf „Heute“ als Pixelbild (nur in der Beta), im Stil der Insel. Rechnen, Beschriftung, Zeitraffer und Pause
// kommen unverändert aus js/sky.js, hier wird nur anders gezeichnet. Bausteine und Regeln: js/pixel.js.
//
// Ein Bildpunkt ist so groß wie einer der Blumen, und alles liegt im selben Raster, auch die Pflanzen und ihre Spiegelbilder.
// Ebenen von hinten nach vorn: Himmel mit Sonne oder Mond, Sternschnuppen, Wolken, Blitz, Hügel mit der Bahn, Pfützen,
// Pflanzen, Regen. Neu gemalt wird eine Ebene nur, wenn sich an ihr etwas geändert hat.
import { RISE_ALT, moonAlt, sunAlt } from './astro.js';
import { BETA } from './env.js';
import { bed, planted, spriteSize } from './garden.js';
import { GREEN, tone } from './kulisse.js';
import { meteorNight, nightDate } from './meteors.js';
import { BEAT, canvas, clamp, clouds, discDots, dither, drawStars, fall, frac, meteors, mood, pack, rnd, sheet, skyPic, starsOf, sunColor, tintClouds } from './pixel.js';
import { puddlesAt, wetness } from './puddles.js';
import { SkyView, mix, motion, paused, put, still } from './sky.js';
import { today } from './time.js';
import { weather } from './weather.js';

const SCALE = () => (matchMedia('(min-width: 1560px)').matches ? 2 : 1.5);
const GROW = 4000; // so lange bilden sich Pfützen, wenn es zu regnen beginnt
const num = (c) => pack(...c);

/** Höhe einer Linie aus Bézierkurven für jede Spalte. `p` = [Start, dann je Kurve zwei Griffe und ein Ende] */
function heights(p, n, P) {
  const out = new Float32Array(n);
  for (let k = 0; k + 3 < p.length; k += 3) for (let i = 0; i <= n * 2; i++) {
    const t = i / (n * 2), u = 1 - t, at = (a) => u * u * u * p[k][a] + 3 * u * u * t * p[k + 1][a] + 3 * u * t * t * p[k + 2][a] + t * t * t * p[k + 3][a];
    const c = Math.floor(at(0) / P);
    if (c >= 0 && c < n) out[c] = at(1);
  }
  for (let c = 1; c < n; c++) out[c] ||= out[c - 1];
  return out;
}

export class PixelSky extends SkyView {
  art() {
    return `<div class="p-sky" role="img"><canvas class="p-air"></canvas><div class="p-layer p-mets"></div><div class="p-layer p-clouds"></div><i class="p-flash"></i><canvas class="p-bolt"></canvas><canvas class="p-land"></canvas><canvas class="p-pools"></canvas></div>
      ${bed(planted([today()]), SCALE())}<div class="p-sky p-front" aria-hidden="true"></div>`;
  }

  wire() {
    this.views = ['.p-air', '.p-bolt', '.p-land', '.p-pools'].map((c) => this.el(c));
    this.addEventListener('click', () => this.pulse()); // nach Pause oder Weiter
    for (const img of this.querySelectorAll('.fl img')) if (!img.complete) img.addEventListener('load', () => { this.pools = null; this.drawPools(); }, { once: true });
    this.eye = new IntersectionObserver(([x]) => { this.near = x.isIntersecting; this.pulse(); });
  }

  connectedCallback() { super.connectedCallback(); this.eye.observe(this); }
  disconnectedCallback() { super.disconnectedCallback(); this.eye.disconnect(); this.near = false; clearTimeout(this.beatT); this.beatT = null; }

  layout() {
    const W = this.clientWidth, H = this.clientHeight;
    if (!W || !H) return;
    const P = spriteSize(SCALE(), 26) / 26, cols = Math.ceil(W / P), rows = Math.ceil(H / P), off = rows * P - H, ground = clamp(H * 0.28, 52, 84), yH = H - ground;
    Object.assign(this, { W, H, yH, r: clamp(H * 0.075, 12, 20), pad: 26, P, cols, rows, off, hor: this.row(yH + 8, off, P), airKey: null, landKey: null, poolKey: null });
    for (const e of [this.svg, this.el('.p-front')]) put(e, { $width: `${cols * P}px`, $height: `${rows * P}px` });
    for (const c of this.views) { c.width = cols; c.height = rows; put(c, { $width: `${cols * P}px`, $height: `${rows * P}px` }); }
    this.stars = starsOf(cols, this.row(yH, off, P));

    // Zwei Hügel, im Gras ein paar hellere und dunklere Halme. Gespeichert wird nur die Art jedes Punkts, die Farbe folgt dem Licht.
    const back = heights([[0, yH + 3], [W * 0.2, yH - 9], [W * 0.34, yH + 7], [W * 0.52, yH + 1], [W * 0.7, yH - 5], [W * 0.84, yH - 8], [W, yH + 3]], cols, P);
    const front = heights([[0, yH + ground * 0.42], [W * 0.25, yH + ground * 0.14], [W * 0.45, yH + ground * 0.5], [W * 0.66, yH + ground * 0.32], [W * 0.87, yH + ground * 0.14], [W * 0.9, yH + ground * 0.2], [W, yH + ground * 0.3]], cols, P);
    this.soil = new Uint8Array(cols * rows);
    const set = (x, y, v) => { if (x >= 0 && x < cols && y >= 0 && y < rows) this.soil[y * cols + x] = v; };
    for (let x = 0; x < cols; x++) {
      const b = this.row(back[x]), f = this.row(front[x]);
      for (let y = Math.max(0, b); y < rows; y++) set(x, y, y < f ? (y === b ? 1 : (y - b) / 12 + dither(x, y) * 0.5 > 0.9 ? 3 : 2) : y === f ? 4 : rnd(x, y, 5) < 0.035 ? 7 : rnd(x, y, 5) > 0.975 ? 8 : rnd(x >> 4, y >> 3, 3) * 0.55 + rnd(x >> 2, y >> 1, 4) * 0.45 < 0.45 ? 6 : 5);
      if (rnd(x, 3, 11) < 0.05) { const y = f + 3 + Math.floor(rnd(x, 4, 11) * (rows - f - 5)); for (const [i, j] of [[0, 0], [0, -1], [-2, 0], [-3, -1], [2, 0], [3, -1], [0, -2]]) set(x + i, y + j, j < -1 ? 8 : 7); }
    }
    // Pflanzen ins Raster rücken, am Rand etwas höher, damit die Uhrzeiten frei bleiben
    const wide = this.getBoundingClientRect().width; // oft krumm, die Blumen stehen nach diesem Maß
    this.plants = [...this.querySelectorAll('.fl')].map((f) => {
      const v = (name) => parseFloat(f.style.getPropertyValue(name)), size = v('--s'), x = v('--x') * W, lo = x < 88 || x > W - 88 ? 25 : 5, hi = Math.round(ground * 0.56);
      const left = v('--x') * (wide - size * 0.8) - size * 0.1, low = lo + v('--y') * (hi - lo), col = Math.round(left / P), up = Math.round(low / P);
      put(f, { '$--lo': `${lo}px`, '$--hi': `${hi}px`, $translate: `${(col * P - left).toFixed(3)}px ${(low - up * P).toFixed(3)}px` });
      return { col, foot: rows - up, n: Math.round(size / P), img: f.querySelector('img') };
    });
    this.drawBolt();
    this.update();
  }

  /** Zeile im Raster zu einer Höhe in CSS-Pixeln */
  row(y, off = this.off, P = this.P) { return Math.round((y + off) / P); }

  buildWeather() {
    const w = this.wx = weather(), kind = w?.kind || 'none', rain = kind === 'rain' || kind === 'storm', now = motion(), { cols: W, rows: H, P, hor } = this;
    put(this, { 'data-wx': kind });
    this.over = mood(0, w).over;
    clouds(this.el('.p-clouds'), { W, hor, P, n: w ? Math.round(w.cover * clamp(W / (22 - 8 * this.over), 7, 20)) : 2, big: this.over > 0.5 ? 1.25 : 1, now });
    fall(this.el('.p-front'), { W, H, P, kind, level: w?.level || 0, now });
    // Pfützen: Nur wenn es eben noch trocken war, entstehen sie vor deinen Augen
    const before = this.wet, wet = this.wet = wetness(rain, w?.level || 1);
    if (wet && before === 0 && !still() && !paused()) this.born = now;
    if (!wet) this.born = null;
    this.drops = rain ? Math.max(1, w.level) : 0;
    this.puddles = wet ? puddlesAt(this, wet) : [];
  }

  marks(s) {
    const m = meteorNight(nightDate(s.ts, this.pos), this.pos);
    meteors(this.el('.p-mets'), { W: this.cols, hor: this.hor, P: this.P, n: m ? clamp(Math.round(m.rate / 10), 4, 9) : 0, now: motion() });
  }

  paint(ts) {
    const { s, P, cols, rows, yH, hor } = this, t = (ts - s.start) / (s.end - s.start), sa = sunAlt(ts, this.pos), o = mood(sa, this.wx);
    const alt = (s.day ? sunAlt : moonAlt)(ts, this.pos), up = s.day || alt >= RISE_ALT, deep = s.day ? clamp(1 - (alt - RISE_ALT) / 9, 0, 1) : 0; // tief stehend ist die Sonne größer und rot
    const x = Math.round(this.x(t) / P), gx = s.day ? this.x(t) : ts - s.start < s.end - ts ? this.x(0) : this.x(1);
    const disc = this.disc = up ? { x, y: this.row(Math.min(this.discY(alt), this.H + 40)), r: Math.round((this.r / P) * (1 + 0.25 * deep)), day: s.day, deep, p: s.phase.p, south: this.pos.lat < 0 } : null;
    const dusk = { x: Math.round(gx / P), a: +(0.85 * clamp(1 - Math.abs(sa + 1) / 8, 0, 1) * (1 - 0.75 * o.over)).toFixed(2) };
    const air = JSON.stringify([o.top, o.mid, o.low, disc, dusk]);
    this.dark = o.dark;
    if (air !== this.airKey) { this.airKey = air; this.base = skyPic(cols, rows, hor, { ...o, disc, dusk }); this.drawAir(); }
    tintClouds(this.el('.p-clouds'), o.cloud, o.shade);
    put(this.el('.p-mets'), { $opacity: o.dark.toFixed(2), $display: o.dark ? '' : 'none' });
    put(this.el('.p-front'), { $opacity: (0.6 + 0.4 * o.light).toFixed(2) });
    put(this.el('.bed'), { $filter: o.dark ? `brightness(${(1 - 0.22 * o.dark).toFixed(2)})` : '' }); // nachts etwas gedämpft

    const far = o.grey(mix(tone(GREEN, o.light, 0.35), o.low, 0.2), o.over * 0.5), near = o.grey(mix(tone(GREEN, o.light, 0.9), o.low, 0.06), o.over * 0.5), land = JSON.stringify([far, near, x, disc?.y, s.start]);
    if (land !== this.landKey) { this.landKey = land; this.drawLand(far, near, o, t); }
    this.tint = { near, light: o.light, low: o.low, top: o.top, dark: o.dark };
    this.drawPools();
    put(this.svg, { 'data-body': s.day ? 'sun' : up ? 'moon' : 'hidden' });
    this.pulse();
  }

  drawAir() {
    const g = this.el('.p-air').getContext('2d');
    g.drawImage(this.base, 0, 0);
    if (this.dark) drawStars(g, this.stars, this.disc, this.dark, still() ? 0 : motion());
  }

  /** Die Bahn und davor die Hügel */
  drawLand(far, near, o, t) {
    const { cols, rows, P, W, pad, s, disc } = this, g = this.el('.p-land').getContext('2d'), n = s.pts.length - 1;
    const pic = sheet(cols, rows), white = [255, 255, 255], night = [14, 22, 44];
    const ink = [0, num(mix(far, white, 0.05 + 0.1 * o.light)), num(far), num(mix(far, near, 0.5)), num(mix(near, white, 0.05 + 0.13 * o.light)), num(near), num(mix(near, night, 0.07)), num(mix(near, night, 0.22)), num(mix(near, [190, 235, 130], 0.12 + 0.14 * o.light))];
    this.soil.forEach((v, i) => { pic.px[i] = ink[v]; });
    g.clearRect(0, 0, cols, rows);
    const from = Math.round(pad / P), to = Math.round((W - pad) / P);
    for (let x = from, old = null; x <= to; x++) {
      const k = clamp((x * P - pad) / (W - 2 * pad), 0, 1), i = Math.min(n - 1, Math.floor(k * n)), y = this.row(Math.min(this.y(s.pts[i] + (s.pts[i + 1] - s.pts[i]) * (k * n - i)), this.H + 20)), done = k <= t;
      const y0 = done && old !== null ? Math.min(y, old + Math.sign(y - old)) : y, y1 = done && old !== null ? Math.max(y, old + Math.sign(y - old)) : y;
      old = y;
      if ((!done && x % 4) || (disc && Math.hypot(x - disc.x, y - disc.y) < disc.r + 3)) continue;
      g.fillStyle = `rgba(255,255,255,${done ? 0.6 : 0.5})`;
      g.fillRect(x, y0, 1, y1 - y0 + 1);
    }
    g.drawImage(pic.done(), 0, 0);
  }

  drawBolt() {
    const g = this.el('.p-bolt').getContext('2d'), h = this.hor;
    let x = Math.round(this.cols * 0.7), y = Math.round(h * 0.28);
    g.clearRect(0, 0, this.cols, this.rows);
    g.fillStyle = '#FFE9A0';
    for (const [dx, dy] of [[-0.5, 0.3], [0.35, 0], [-0.5, 0.35], [0.3, 0], [-0.2, 0.25]]) {
      const len = Math.max(1, Math.round(dy * h * 0.75)) || 1, side = Math.round(dx * h * 0.28);
      if (!dy) { g.fillRect(Math.min(x, x + side), y, Math.abs(side) + 2, 2); x += side; continue; }
      for (let j = 0; j < len; j++) g.fillRect(x + Math.round((side * j) / len), y + j, j > len * 0.8 ? 2 : 3, 1);
      x += side; y += len;
    }
  }

  // ---------- Pfützen ----------
  /** Umriss einer Pfütze im Raster. `f` = wie weit sie schon gewachsen ist. Arten: 1 Schlamm, 2 Kante, 3 Wasser, 4 Glanz */
  pool(p, f) {
    const { P, off } = this, x0 = Math.floor((p.x - p.rx * 1.36) / P), y0 = Math.floor((p.y + off - p.ry * 1.2) / P) - 1, w = Math.ceil((p.rx * 2.72) / P) + 2, h = Math.ceil((p.ry * 2.4) / P) + 4;
    const path = new Path2D(p.d), g = this.el('.p-pools').getContext('2d'), wet = new Uint8Array(w * h), kind = new Uint8Array(w * h), at = (x, y) => x >= 0 && y >= 0 && x < w && y < h && wet[y * w + x];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) wet[y * w + x] = g.isPointInPath(path, p.x + ((x0 + x + 0.5) * P - p.x) / f, p.y + ((y0 + y + 0.5) * P - off - p.y) / f) ? 1 : 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) kind[y * w + x] = at(x, y) ? (at(x, y - 1) ? 3 : 2) : at(x, y - 1) || at(x, y + 1) || at(x - 1, y) || at(x + 1, y) ? 1 : 0;
    // Glanz: oben links ein langer Strich, unten rechts ein kurzer
    for (let x = 0; x < w; x++) {
      const u = ((x0 + x) * P - p.x) / (p.rx * f), col = Array.from({ length: h }, (_, y) => y).filter((y) => kind[y * w + x] === 3);
      if (col.length > 5 && u > -0.72 && u < -0.2) kind[(col[0] + 1) * w + x] = 4;
      if (col.length > 6 && u > 0.34 && u < 0.58) kind[(col.at(-1) - 1) * w + x] = 4;
    }
    const mask = sheet(w, h);
    kind.forEach((v, i) => { if (v > 2) mask.px[i] = 0xffffffff; });
    // Alles, was hinter der Pfütze steht, auf den Kopf gestellt: gleich groß und unverzerrt
    const mirror = new OffscreenCanvas(w + 4, h), m = mirror.getContext('2d');
    for (const a of [...this.plants].sort((i, j) => i.foot - j.foot)) {
      if (!a.img.complete || !a.img.naturalWidth || a.col > x0 + w || a.col + a.n < x0 || a.foot > y0 + h || a.foot + a.n < y0) continue;
      m.setTransform(1, 0, 0, -1, 0, 2 * (a.foot - y0));
      m.drawImage(a.img, a.col - x0 + 2, a.foot - y0 - a.n, a.n, a.n);
    }
    return { p, x0, y0, w, h, kind, mask: mask.done(), mirror };
  }

  /** Farben, Spiegelbilder und Kreise. Das Wasser schwankt zeilenweise um einen Bildpunkt. */
  drawPools() {
    const g = this.el('.p-pools').getContext('2d'), { tint, disc } = this;
    if (!this.wet || !tint) { if (this.poolKey !== '') { this.poolKey = ''; this.pools = null; g.clearRect(0, 0, this.cols, this.rows); } return; }
    const now = still() ? 0 : motion(), grown = this.born === null || this.born === undefined ? 1 : clamp((now - this.born) / GROW, 0.05, 1);
    if (grown === 1) this.born = null;
    const key = JSON.stringify([this.puddles.map((p) => p.d), grown, this.W]);
    if (key !== this.poolKey || !this.pools) { this.poolKey = key; this.pools = this.puddles.map((p) => this.pool(p, 1 - (1 - grown) ** 2)); this.waterKey = null; }
    const water = (night, noon, air) => mix(mix(night, noon, tint.light), air, 0.4), colors = JSON.stringify(tint);
    if (colors !== this.waterKey) {
      this.waterKey = colors;
      const a = water([62, 82, 134], [176, 222, 242], tint.low), b = water([36, 50, 96], [92, 168, 214], tint.top), lip = mix(b, mix([14, 22, 52], [38, 92, 132], tint.light), 0.55), mud = mix(tint.near, [24, 24, 22], 0.34);
      for (const q of this.pools) {
        const s = sheet(q.w, q.h);
        q.kind.forEach((v, i) => { if (!v) return; const y = Math.floor(i / q.w); s.px[i] = num(v === 1 ? mud : v === 2 ? lip : mix(a, b, Math.min(4, Math.floor((y / q.h) * 4 + dither(i % q.w, y))) / 4)); });
        q.water = s.done();
      }
    }
    g.clearRect(0, 0, this.cols, this.rows);
    const sway = Math.floor(now / 260);
    for (const [k, q] of this.pools.entries()) {
      const { p, x0, y0, w, h } = q, top = q.top ??= new OffscreenCanvas(w, h), m = top.getContext('2d'), rx = p.rx / this.P, px = p.x / this.P, py = (p.y + this.off) / this.P;
      g.drawImage(q.water, x0, y0);
      m.globalCompositeOperation = 'source-over';
      m.clearRect(0, 0, w, h);
      // Sonne und Mond erscheinen in der Pfütze, über der sie gerade stehen
      const near = disc ? clamp(1 - (Math.abs(px - disc.x) - rx) / (this.cols * 0.06), 0, 1) : 0;
      if (near) {
        const r = clamp(Math.round((p.ry * 0.62) / this.P), 2, disc.r), c = disc.day ? sunColor(disc.deep) : [243, 241, 226];
        m.fillStyle = `rgba(${c.join()},${(0.3 * near).toFixed(2)})`; discDots({ day: true }, r + 2, (i, j) => m.fillRect(disc.x - x0 + i, Math.round(py) - y0 + j, 1, 1));
        m.fillStyle = `rgba(${c.join()},${near.toFixed(2)})`; discDots(disc, r, (i, j, lit) => { if (lit) m.fillRect(disc.x - x0 + i, Math.round(py) - y0 + j, 1, 1); });
      }
      m.globalAlpha = 0.66 - 0.12 * tint.dark;
      for (let j = 0; j < h; j++) { const d = Math.round(0.8 * Math.sin(sway * 0.8 + (y0 + j) * 1.15)); m.drawImage(q.mirror, 2, j, w, 1, d, j, w, 1); }
      m.globalAlpha = 1;
      m.globalCompositeOperation = 'destination-in';
      m.drawImage(q.mask, 0, 0);
      g.drawImage(top, x0, y0);
      const dot = (x, y, l = 1) => { for (let i = x; i < x + l; i++) { const v = i >= x0 && y >= y0 && i < x0 + w && y < y0 + h && q.kind[(y - y0) * w + i - x0]; if (v > 2) g.fillRect(i, y, 1, 1); } };
      g.fillStyle = `rgba(255,255,255,${(0.4 + 0.35 * tint.light).toFixed(2)})`;
      q.kind.forEach((v, i) => { if (v === 4) g.fillRect(x0 + (i % w), y0 + Math.floor(i / w), 1, 1); });
      // Zwei kurze Wellen, die kommen und gehen
      g.fillStyle = `rgba(255,255,255,${(0.16 + 0.2 * tint.light).toFixed(2)})`;
      for (let i = 0; i < 3; i++) if (Math.sin(now / 900 + i * 2.2 + k) > 0) dot(Math.round(px + rx * (-0.5 + 0.42 * i)), Math.round(py + (p.ry / this.P) * (i % 2 ? -0.15 : 0.35)), Math.round(rx * 0.24));
      // Tropfen ziehen Kreise, solange es regnet
      for (let i = 0; i < this.drops; i++) {
        const long = 1.3 + 0.9 * frac(i * 0.38 + k * 0.27), a = frac(now / 1000 / long + i * 0.53 + k * 0.31), turn = Math.floor(now / 1000 / long + i * 0.53 + k * 0.31);
        if (a > 0.6) continue;
        const x = Math.round(px + rx * 1.2 * (rnd(turn, i + k * 5, 61) - 0.5)), y = Math.round(py + (p.ry / this.P) * (rnd(turn, i + k * 5, 62) - 0.5)), r = 1 + Math.floor(a * 7);
        g.fillStyle = `rgba(234,244,255,${(0.85 - a).toFixed(2)})`;
        if (r === 1) { dot(x, y); continue; }
        dot(x - r, y); dot(x + r, y);
        const e = r > 2 ? Math.round(r * 0.45) : 1;
        dot(x - r + 1, y - e, r * 2 - 1); dot(x - r + 1, y + e, r * 2 - 1);
      }
    }
  }

  /** Sterne und Wasser wechseln `BEAT` Mal je Sekunde, aber nur, solange es etwas zu sehen gibt */
  pulse() {
    const on = this.near && !this.playing && (this.dark || this.wet) && !still() && !paused() && document.visibilityState === 'visible';
    if (!on) { clearTimeout(this.beatT); this.beatT = null; return; }
    this.beatT ??= setTimeout(() => { this.beatT = null; if (this.dark) this.drawAir(); if (this.wet) this.drawPools(); this.pulse(); }, this.born ? 50 : 1000 / BEAT);
  }
}

/** Hinweis auf viele Sternschnuppen: derselbe Himmel als Hintergrund der Karte */
class PixelMeteors extends HTMLElement {
  connectedCallback() {
    const P = spriteSize(SCALE(), 26) / 26, W = Math.ceil(this.clientWidth / P), H = Math.ceil(this.clientHeight / P), c = canvas(W, H), box = document.createElement('div');
    if (!W || !H) return;
    c.style.cssText = `width:${W * P}px;height:${H * P}px`;
    drawStars(c.getContext('2d'), starsOf(W, H), null, 0.6, 0);
    meteors(box, { W, hor: H, P, n: 6, now: motion() });
    this.ariaHidden = 'true';
    this.classList.add('p-sky'); this.classList.toggle('paused', paused());
    this.replaceChildren(c, box);
  }
}
if (BETA) { customElements.define('sky-view', PixelSky); customElements.define('px-meteors', PixelMeteors); }
