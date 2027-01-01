// Die Insel als Pixelbild (Spiel, nur in der Beta): schräg von oben, jedes Feld 32 x 16 Bildpunkte. Regeln: js/spiel.js.
//
// <spiel-insel>                 zum Anschauen (Woche)
// <spiel-insel plan="<Art>">    gerade wird gepflanzt: freie Felder sind umrandet, Pflanzen durchscheinend
//
// Bewegt wird ruhig und mit acht Bildern in der Sekunde, nur solange die Insel zu sehen ist. Wer am Gerät weniger
// Bewegung eingestellt hat, sieht ein stehendes Bild.

import { N, board, ground, awake } from './spiel.js';
import { animal } from './tiere.js';
import { FLOWERS, TREES, MINIS, GRASSES } from './garden.js';
import { BUD, SAPLING } from '../flowers/flowers.js';
import { position, sunAlt } from './astro.js';
import { getState } from './store.js';
import { weather } from './weather.js';
import { fmtDateShort } from './time.js';

const W = 336, TOP = 44, SOIL = 18, H = TOP + N * 16 + SOIL + 2, OX = W / 2;
const STEP = 125; // ms je Bild

/** Mitte eines Feldes auf dem Bild, auch für Zwischenwerte */
const mid = (c, r) => [OX + (c - r) * 16, TOP + (c + r) * 8 + 8];
const rnd = (a, b, s = 0) => { const x = Math.sin(a * 127.1 + b * 311.7 + s * 74.7) * 43758.5453; return x - Math.floor(x); };

// ---------- Pflanzenbilder ----------
const pics = new Map();
let ready = false;
const loading = globalThis.Image && Promise.all([...FLOWERS, ...TREES, ...MINIS, ...GRASSES, BUD, SAPLING].map(async (f) => {
  const img = new Image();
  img.src = `flowers/${f.id}.png`;
  try { await img.decode(); pics.set(f.id, img); } catch { /* fehlt: Feld bleibt ohne Bild */ }
})).then(() => { ready = true; });

const masks = new Map();
/** Ist das Pflanzenbild an dieser Stelle gefüllt? */
function solid(id, x, y) {
  const img = pics.get(id);
  if (!img || x < 0 || y < 0 || x >= img.width || y >= img.height) return false;
  if (!masks.has(id)) {
    const g = new OffscreenCanvas(img.width, img.height).getContext('2d');
    g.drawImage(img, 0, 0);
    masks.set(id, g.getImageData(0, 0, img.width, img.height).data);
  }
  return masks.get(id)[(y * img.width + x) * 4 + 3] > 40;
}

// ---------- Boden ----------
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const LAND = [
  { base: ['#B79E7A', '#AF9571', '#A58B67'], dark: '#8F7655', light: '#C6AF8C' },
  { base: ['#72B35C', '#69A954', '#5F9E4D'], dark: '#4E8A42', light: '#8FCB72' },
  { base: ['#4F9150', '#478748', '#3F7C42'], dark: '#33683A', light: '#6DA85A' },
].map((l) => ({ base: l.base.map(rgb), dark: rgb(l.dark), light: rgb(l.light) }));
const SIDE = [['#806549', '#68503A'], ['#6A523A', '#553F2D']].map((s) => s.map(rgb));
const STONE = ['#B9B3A8', '#9A948A', '#7A756C'].map(rgb);

let land = { key: null, pic: null };
/** Insel ohne Pflanzen. Wird nur neu gemalt, wenn sich der Boden ändert. */
function landPic(g, taken) {
  const key = g.flat().join('') + [...taken].join('|');
  if (land.key === key) return land.pic;
  const c = new OffscreenCanvas(W, H), ctx = c.getContext('2d'), im = ctx.createImageData(W, H);
  const put = (x, y, [r, gr, b]) => { if (x < 0 || y < 0 || x >= W || y >= H) return; const i = (y * W + x) * 4; im.data[i] = r; im.data[i + 1] = gr; im.data[i + 2] = b; im.data[i + 3] = 255; };
  const level = (u, v) => g[Math.min(N - 1, Math.max(0, Math.floor(v)))][Math.min(N - 1, Math.max(0, Math.floor(u)))];
  for (let y = 0; y < N * 16; y++) {
    const half = (y < N * 8 ? y + 1 : N * 16 - y) * 2;
    for (let x = -half; x < half; x++) {
      const u = (x / 16 + y / 8) / 2, v = (y / 8 - x / 16) / 2, a = x >> 1, b = y;
      // Ausgefranste Übergänge: Am Rand eines Feldes entscheidet der Zufall, zu wem ein Bildpunkt gehört
      const l = LAND[level(u + (rnd(a, b, 1) - 0.5) * 0.34, v + (rnd(a, b, 2) - 0.5) * 0.34)];
      const patch = rnd(x >> 4, y >> 3, 3) * 0.55 + rnd(x >> 2, y >> 1, 4) * 0.45, speck = rnd(x, y, 5);
      put(OX + x, TOP + y, speck < 0.045 ? l.dark : speck > 0.965 ? l.light : l.base[patch < 0.38 ? 0 : patch < 0.66 ? 1 : 2]);
    }
  }
  // Erdkante: links die vordere Reihe, rechts die letzte Spalte
  for (let i = 0; i < N * 16; i++) for (const [s, x] of [[0, OX - N * 16 + i], [1, OX + N * 16 - 1 - i]]) {
    const y0 = TOP + N * 8 + (i >> 1), f = Math.floor(i / 16), lv = s ? g[f][N - 1] : g[N - 1][f], fringe = lv ? 2 + Math.floor(rnd(i >> 1, s, 6) * 3) : 0;
    for (let d = 0; d < SOIL - (rnd(i >> 2, s, 7) < 0.3 ? 1 : 0); d++) put(x, y0 + d, d < fringe ? LAND[lv].dark : SIDE[s][rnd(i >> 1, d >> 1, 8 + s) < 0.16 ? 1 : 0]);
  }
  // Steine auf kargen, Halme auf grünen Feldern
  for (let r = 0; r < N; r++) for (let q = 0; q < N; q++) {
    if (taken.has(`${q},${r}`)) continue;
    const [x, y] = mid(q, r), ox = Math.round((rnd(q, r, 9) - 0.5) * 12), lv = g[r][q];
    if (!lv && rnd(q, r, 10) < 0.13) {
      for (let j = 0; j < 5; j++) for (let i = 0; i < 9; i++) if (!((j === 0 || j === 4) && (i < 2 || i > 6))) put(x + ox - 4 + i, y - 2 + j, STONE[j < 2 ? 0 : j < 4 ? 1 : 2]);
    } else if (lv && rnd(q, r, 11) < 0.6) {
      for (const [i, j] of [[0, 0], [0, -1], [-2, 0], [-3, -1], [2, 0], [3, -1], [0, -2]]) put(x + ox + i, y + j, j < -1 ? LAND[lv].light : LAND[lv].dark);
    }
  }
  ctx.putImageData(im, 0, 0);
  land = { key, pic: c };
  return c;
}

// ---------- Tiere ----------
// speed = Bildpunkte je Sekunde, rest = Pause in Sekunden (von, bis), fly = Flughöhe, home = woran es sich hält
const MOVES = {
  marienkaefer: { speed: 5, rest: [3, 9] },
  grashuepfer: { speed: 26, rest: [4, 12], hop: 7 },
  biene: { speed: 22, rest: [2, 5], fly: 24, home: 'flower' },
  schmetterling: { speed: 14, rest: [1, 4], fly: 26, home: 'flower' },
  meise: { speed: 46, rest: [6, 16], fly: 40, home: 'tree', perch: true },
  igel: { speed: 7, rest: [4, 12] },
  eichhoernchen: { speed: 30, rest: [4, 11], hop: 2, home: 'tree' },
  reh: { speed: 9, rest: [7, 18] },
};
const where = new Map(); // wo jedes Tier gerade ist, bleibt beim Neuzeichnen erhalten
const between = ([a, b]) => a + Math.random() * (b - a);

/** Nächstes Ziel in der Nähe: Bienen suchen Blumen, die Meise Bäume, wer läuft, ein grünes Feld ohne Pflanze */
function goal(id, b, g, from) {
  const m = MOVES[id], plants = [...b.placed.values()], free = [];
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (!b.placed.has(`${c},${r}`)) free.push({ c, r, lv: g[r][c] });
  let list = m.fly ? plants.filter((x) => x.kind === m.home) : free.filter((f) => f.lv);
  if (id === 'eichhoernchen' || id === 'reh') { const wood = list.filter((f) => f.lv === 2); if (wood.length > 1) list = wood; }
  if (!list.length) list = m.fly && plants.length ? plants : free;
  if (!list.length) list = plants;
  const near = from ? list.filter((f) => { const d = Math.hypot(f.c - from.c, f.r - from.r); return d > 0.6 && d < 4.5; }) : list;
  const t = (near.length ? near : list)[Math.floor(Math.random() * (near.length || list.length))];
  return m.fly ? { c: t.c, r: t.r } : { c: t.c + (Math.random() - 0.5) * 0.4, r: t.r + (Math.random() - 0.5) * 0.4 };
}

function walk(id, b, g, dt, now) {
  let w = where.get(id);
  if (!w) where.set(id, w = { ...goal(id, b, g), to: null, wait: between(MOVES[id].rest), flip: Math.random() < 0.5 });
  if (w.to) {
    const [x, y] = mid(w.c, w.r), [tx, ty] = mid(w.to.c, w.to.r), d = Math.hypot(tx - x, ty - y), go = MOVES[id].speed * dt;
    if (Math.abs(tx - x) > 1) w.flip = tx < x;
    if (d <= go) { Object.assign(w, w.to, { to: null, wait: between(MOVES[id].rest) }); } else { w.c += (w.to.c - w.c) * go / d; w.r += (w.to.r - w.r) * go / d; }
  } else if ((w.wait -= dt) <= 0) w.to = goal(id, b, g, w);
  const m = MOVES[id], moving = !!w.to, beat = Math.floor(now / 180) % 2;
  const lift = m.fly ? m.fly + (m.perch && !moving ? 0 : Math.round(Math.sin(now / 420) * 2)) : m.hop && moving ? Math.round(Math.abs(Math.sin(now / 170)) * m.hop) : 0;
  return { c: w.c, r: w.r, lift, flip: w.flip, frame: m.fly && !m.perch ? beat : moving ? (id === 'grashuepfer' ? +(lift > 1) : beat) : 0 };
}

/** Uhrzeit, Sonnenstand und Regen: danach richten sich Licht und Tiere */
function scene() {
  const d = new Date(), wet = ['rain', 'storm', 'snow'].includes(weather()?.kind);
  return { hour: d.getHours() + d.getMinutes() / 60, sun: sunAlt(d.getTime(), position(getState().settings.place)), wet };
}
const tint = (sun) => (sun < -6 ? 'rgba(22,32,82,.38)' : sun < 0 ? 'rgba(92,62,112,.2)' : sun < 6 ? 'rgba(255,164,84,.1)' : null);

// ---------- Frisch gepflanzt ----------
let born = null;
export function sprout(key) { born = { key, t: performance.now() }; }
const GROW = 640;

let cursor = { c: 4, r: 4 }; // Feld für die Bedienung mit der Tastatur

class SpielInsel extends HTMLElement {
  connectedCallback() {
    this.board = board();
    this.ground = ground(this.board.placed);
    this.plan = this.getAttribute('plan');
    this.scene = scene();
    this.label();
    const cv = this.cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    // Jeder Bildpunkt wird auf ganze Gerätepixel vergrößert, nur so bleibt alles scharf
    const dpr = devicePixelRatio || 1, room = this.parentElement.clientWidth * dpr, high = innerHeight * dpr * 0.66;
    cv.style.width = `${(W * Math.max(1, Math.floor(Math.min(room / W, high / H)))) / dpr}px`;
    this.replaceChildren(cv);
    this.live = new AbortController();
    const opt = { signal: this.live.signal };
    if (this.plan) {
      this.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') this.aim(this.fieldAt(e)); }, opt);
      this.addEventListener('pointerleave', () => this.aim(null), opt);
    }
    this.addEventListener('keydown', (e) => this.key(e), opt);
    this.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.seen = true;
    this.eye = new IntersectionObserver(([x]) => { this.seen = x.isIntersecting; if (this.seen) this.loop(); });
    this.eye.observe(this);
    if (ready) this.draw(performance.now(), 0);
    else loading.then(() => { if (this.isConnected) { this.draw(performance.now(), 0); this.loop(); } });
    this.loop();
  }

  disconnectedCallback() { this.live.abort(); this.eye.disconnect(); cancelAnimationFrame(this.raf); this.raf = null; }

  label() {
    const n = this.board.placed.size, a = this.board.animals.map((x) => x.name);
    this.setAttribute('aria-label', `Insel: ${n ? `${n} ${n === 1 ? 'Pflanze' : 'Pflanzen'}` : 'noch karg'}${a.length ? `, ${a.join(', ')}` : ''}`);
  }

  loop() {
    if (this.raf || !this.isConnected || !this.seen) return;
    let last = performance.now();
    const tick = (now) => {
      this.raf = null;
      if (!this.isConnected || !this.seen) return;
      const growing = born && now - born.t < GROW + STEP;
      if (this.still && !growing) return;
      if (now - last >= STEP || (growing && now - last >= 50)) { this.draw(now, Math.min(0.3, (now - last) / 1000)); last = now; }
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  /** Alles, was auf dem Boden steht oder fliegt, von hinten nach vorn */
  things(now, dt) {
    const out = [...this.board.placed.values()].map((p) => ({ z: p.c + p.r, p }));
    const today = Object.values(this.board.since).sort().at(-1);
    for (const a of this.board.animals) {
      // Wer heute erst gekommen ist, zeigt sich den ganzen Tag
      if (!awake(a, this.scene) && !(this.board.since[a.id] === today && today === this.day())) continue;
      const w = walk(a.id, this.board, this.ground, this.still ? 0 : dt, now), pic = animal(a.id, this.still ? 0 : w.frame, w.flip), [x, y] = mid(w.c, w.r);
      out.push({ z: w.c + w.r + 0.08, a, pic, x: Math.round(x - pic.width / 2), y: Math.round(y + 4 - pic.height - w.lift), foot: [Math.round(x), Math.round(y)], w: pic.width, lift: w.lift });
    }
    return out.sort((i, j) => i.z - j.z);
  }

  day() { const d = new Date(Date.now() - 4 * 3_600_000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

  draw(now, dt) {
    const g = this.cv.getContext('2d'), { placed } = this.board;
    g.clearRect(0, 0, W, H);
    g.drawImage(landPic(this.ground, new Set(placed.keys())), 0, 0);
    if (this.plan) this.fields(g, placed);
    this.drawn = this.things(now, dt);
    for (const t of this.drawn) {
      if (t.p) this.plant(g, t.p, now);
      else {
        g.fillStyle = 'rgba(24,44,28,.25)';
        const s = Math.max(2, (t.w >> 1) - (t.lift > 8 ? 2 : 1));
        g.fillRect(t.foot[0] - s, t.foot[1] + 3, s * 2, 2);
        g.globalAlpha = this.plan ? 0.5 : 1;
        g.drawImage(t.pic, t.x, t.y);
        g.globalAlpha = 1;
      }
    }
    const f = this.plan && this.aimed, img = f && !placed.has(`${f.c},${f.r}`) && pics.get(this.plan);
    if (img) { const [x, y] = mid(f.c, f.r); g.globalAlpha = 0.8; g.drawImage(img, x - img.width / 2, y + 3 - img.height); g.globalAlpha = 1; }
    const light = !this.plan && tint(this.scene.sun);
    if (light) { g.globalCompositeOperation = 'source-atop'; g.fillStyle = light; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over'; }
  }

  plant(g, p, now) {
    const img = pics.get(p.plant.id), [x, y] = mid(p.c, p.r);
    if (!img) return;
    const s = p.kind === 'tree' ? 12 : 5, f = born?.key === p.key ? Math.min(1, (now - born.t) / GROW) : 1;
    g.fillStyle = 'rgba(24,44,28,.25)';
    for (let r = -2; r < 3; r++) { const n = s - Math.abs(r) * 2; if (n > 0) g.fillRect(x - n, y + 1 + r, n * 2, 1); }
    const h = this.still ? img.height : Math.ceil((img.height * Math.ceil(f * 8)) / 8);
    g.globalAlpha = this.plan && f === 1 ? 0.5 : 1;
    g.drawImage(img, 0, 0, img.width, h, x - img.width / 2, y + 3 - h, img.width, h);
    g.globalAlpha = 1;
  }

  /** Freie Felder umranden, das angezielte füllen */
  fields(g, placed) {
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      if (placed.has(`${c},${r}`)) continue;
      const [x, y] = mid(c, r), on = this.aimed?.c === c && this.aimed?.r === r;
      for (let i = 0; i < 8; i++) {
        const w = i * 2 + 2;
        if (on) { g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(x - w, y - 8 + i, w * 2, 1); g.fillRect(x - w, y + 7 - i, w * 2, 1); }
        g.fillStyle = 'rgba(255,255,255,.42)';
        for (const yy of [y - 8 + i, y + 7 - i]) { g.fillRect(x - w, yy, 2, 1); g.fillRect(x + w - 2, yy, 2, 1); }
      }
    }
  }

  aim(f) {
    if (f?.c === this.aimed?.c && f?.r === this.aimed?.r) return;
    this.aimed = f;
    if (ready) this.draw(performance.now(), 0);
  }

  spot(e) { const b = this.cv.getBoundingClientRect(); return [Math.floor((e.clientX - b.left) * W / b.width), Math.floor((e.clientY - b.top) * H / b.height)]; }

  fieldAt(e) {
    const [px, py] = this.spot(e), x = px - OX, y = py - TOP, c = Math.floor((x / 16 + y / 8) / 2), r = Math.floor((y / 8 - x / 16) / 2);
    return c >= 0 && r >= 0 && c < N && r < N ? { c, r } : null;
  }

  /**
   * Was wurde angetippt? Beim Pflanzen zählt nur der Boden, damit auch Felder hinter einem Baum erreichbar sind. Sonst zählt,
   * was man sieht: { animal } oder { c, r, plant }.
   */
  pick(e) {
    const on = (f) => f && { ...f, plant: this.board.placed.get(`${f.c},${f.r}`) };
    if (e.detail === 0) return on(cursor); // Tastatur
    if (!this.plan) {
      const [x, y] = this.spot(e);
      for (const t of [...(this.drawn || [])].reverse()) {
        if (t.a && x >= t.x - 2 && x < t.x + t.w + 2 && y >= t.y - 2 && y < t.y + t.pic.height + 2) return { animal: t.a };
        if (t.p) { const img = pics.get(t.p.plant.id), [mx, my] = mid(t.p.c, t.p.r); if (img && solid(t.p.plant.id, x - (mx - img.width / 2), y - (my + 3 - img.height))) return { c: t.p.c, r: t.p.r, plant: t.p }; }
      }
    }
    return on(this.fieldAt(e));
  }

  key(e) {
    const d = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
    if (!d || !this.hasAttribute('tabindex')) return;
    e.preventDefault();
    cursor = { c: Math.min(N - 1, Math.max(0, cursor.c + d[0])), r: Math.min(N - 1, Math.max(0, cursor.r + d[1])) };
    this.aim(cursor);
    const p = this.board.placed.get(`${cursor.c},${cursor.r}`);
    this.setAttribute('aria-label', `Feld ${cursor.c + 1}, ${cursor.r + 1}: ${p ? `${p.plant.name}, ${p.title}${p.date ? `, ${fmtDateShort(p.date)}` : ''}` : 'frei'}`);
  }
}
if (globalThis.customElements) customElements.define('spiel-insel', SpielInsel);
