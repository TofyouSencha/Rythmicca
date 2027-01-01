// Die Insel als Pixelbild (Spiel, nur in der Beta): schräg von oben, jedes Feld 32 x 16 Bildpunkte. Regeln: js/spiel.js.
//
// <spiel-insel>                 zum Anschauen (Woche)
// <spiel-insel plan="<Art>">    gerade wird gepflanzt: freie Felder sind umrandet, Pflanzen durchscheinend
// <spiel-insel grow>            gerade wird Land ausgesucht: Die möglichen Stellen sind umrandet
//
// Die Insel besteht aus Landstücken und hat deshalb keine feste Form. Ist sie breiter als der Platz, lässt sie sich
// seitlich ziehen. Dahinter liegt ein Himmel mit wählbarer Landschaft (js/kulisse.js).
//
// Grob gezeichnet, flüssig bewegt (js/pixel.js). Dafür liegt alles auf eigenen Ebenen, von hinten nach vorn:
// - Himmel, Wolken, Landschaft (js/kulisse.js): gemalt wird höchstens acht Mal in der Sekunde, ziehen lässt sie CSS.
// - Insel mit Pflanzen (`cv`): neu gemalt wird nur, wenn sich etwas ändert.
// - Tiere (`zoo`): in Gerätepixeln, damit sie gleiten. Je Bild wird nur die Fläche um die Tiere angefasst, und gar nichts,
//   solange sich keines rührt. Flügel und Beine wechseln weiter nur zwischen zwei Bildern.
// - Regen und Schnee.
// Alles ruht, wenn die Insel nicht zu sehen ist. Wer am Gerät weniger Bewegung eingestellt hat, sieht ein stehendes Bild.

import { PLOT, board, ground, awake, fieldsOf, owns, scenery, spots } from './spiel.js';
import { Backdrop } from './kulisse.js';
import { BEAT, canvas, rnd } from './pixel.js';
import { animal } from './tiere.js';
import { FLOWERS, TREES, MINIS, GRASSES } from './garden.js';
import { BUD, SAPLING } from '../flowers/flowers.js';
import { position, sunAlt } from './astro.js';
import { getState } from './store.js';
import { refreshWeather, weather } from './weather.js';
import { fmtDateShort } from './time.js';

const SOIL = 18, TOP = 78, FOOT = 12; // Tiefe der Erde, Himmel über und Platz unter der Insel
const STEP = 1000 / BEAT; // ms je Bild für alles, was nicht gleitet
const GLIDE = 12; // mindestens so viele ms zwischen zwei Bildern der Tiere: 60 bis 80 je Sekunde, auch an schnelleren Bildschirmen

/** Mitte eines Feldes, gemessen von der Ecke, an der Feld 0,0 beginnt. Auch für Zwischenwerte. */
const iso = (c, r) => [(c - r) * 16, (c + r) * 8 + 8];
/** Rahmen um Landstücke. Jedes ist eine Raute von 160 x 80 Bildpunkten. */
function frame(plots) {
  const half = PLOT * 16, xs = plots.map(([x, y]) => x - y), ys = plots.map(([x, y]) => x + y);
  return { x0: (Math.min(...xs) - 1) * half, x1: (Math.max(...xs) + 1) * half, y0: (Math.min(...ys) * half) / 2, y1: ((Math.max(...ys) + 2) * half) / 2 };
}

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

const lands = new Map();
/** Insel ohne Pflanzen: { pic, x0, y0, rim }. Wird nur neu gemalt, wenn sich der Boden ändert. `rim` = unterste Punkte der Erde. */
function landPic(plots, g, taken) {
  const key = `${plots.join('|')}#${[...g.values()].join('')}#${[...taken].join('|')}`;
  if (lands.has(key)) return lands.get(key);
  const { x0, x1, y0, y1 } = frame(plots), W = x1 - x0, H = y1 - y0 + SOIL;
  const c = new OffscreenCanvas(W, H), ctx = c.getContext('2d'), im = ctx.createImageData(W, H);
  const put = (x, y, [r, gr, b]) => { x -= x0; y -= y0; if (x < 0 || y < 0 || x >= W || y >= H) return; const i = (y * W + x) * 4; im.data[i] = r; im.data[i + 1] = gr; im.data[i + 2] = b; im.data[i + 3] = 255; };
  const fields = fieldsOf(plots), low = [], lv = (q, r) => g.get(`${q},${r}`) ?? 0;
  // Zuerst die Erdkanten nach vorn links und vorn rechts, dann die Oberseiten: Was weiter vorn liegt, verdeckt sie
  for (const [q, r] of fields) for (const s of [0, 1]) {
    if (owns(plots, s ? q + 1 : q, s ? r : r + 1)) continue;
    for (let j = 0; j < 16; j++) {
      const i = (s ? r : q) * 16 + j, x = s ? (q - r + 1) * 16 - 1 - j : (q - r - 1) * 16 + j, y = (q + r + 1) * 8 + (j >> 1);
      const fringe = lv(q, r) ? 2 + Math.floor(rnd(i >> 1, s, 6) * 3) : 0, deep = SOIL - (rnd(i >> 2, s, 7) < 0.3 ? 1 : 0);
      for (let d = 0; d < deep; d++) put(x, y + d, d < fringe ? LAND[lv(q, r)].dark : SIDE[s][rnd(i >> 1, d >> 1, 8 + s) < 0.16 ? 1 : 0]);
      low.push([x, y + deep]);
    }
  }
  for (const [q, r] of fields) for (let j = 0; j < 16; j++) {
    const half = (j < 8 ? j + 1 : 16 - j) * 2, y = (q + r) * 8 + j;
    for (let i = -half; i < half; i++) {
      const x = (q - r) * 16 + i, u = (x / 16 + y / 8) / 2, v = (y / 8 - x / 16) / 2, a = x >> 1, b = y;
      // Ausgefranste Übergänge: Am Rand eines Feldes entscheidet der Zufall, zu wem ein Bildpunkt gehört
      const l = LAND[g.get(`${Math.floor(u + (rnd(a, b, 1) - 0.5) * 0.34)},${Math.floor(v + (rnd(a, b, 2) - 0.5) * 0.34)}`) ?? lv(q, r)];
      const patch = rnd(x >> 4, y >> 3, 3) * 0.55 + rnd(x >> 2, y >> 1, 4) * 0.45, speck = rnd(x, y, 5);
      put(x, y, speck < 0.045 ? l.dark : speck > 0.965 ? l.light : l.base[patch < 0.38 ? 0 : patch < 0.66 ? 1 : 2]);
    }
  }
  // Steine auf kargen, Halme auf grünen Feldern
  for (const [q, r] of fields) {
    if (taken.has(`${q},${r}`)) continue;
    const [x, y] = iso(q, r), ox = Math.round((rnd(q, r, 9) - 0.5) * 12), v = lv(q, r);
    if (!v && rnd(q, r, 10) < 0.13) {
      for (let j = 0; j < 5; j++) for (let i = 0; i < 9; i++) if (!((j === 0 || j === 4) && (i < 2 || i > 6))) put(x + ox - 4 + i, y - 2 + j, STONE[j < 2 ? 0 : j < 4 ? 1 : 2]);
    } else if (v && rnd(q, r, 11) < 0.6) {
      for (const [i, j] of [[0, 0], [0, -1], [-2, 0], [-3, -1], [2, 0], [3, -1], [0, -2]]) put(x + ox + i, y + j, j < -1 ? LAND[v].light : LAND[v].dark);
    }
  }
  ctx.putImageData(im, 0, 0);
  const rim = low.filter(([x, y]) => { const i = ((y - y0) * W + x - x0) * 4; return y - y0 >= H || !im.data[i + 3]; });
  const out = { pic: c, x0, y0, rim };
  if (lands.size > 3) lands.delete(lands.keys().next().value);
  lands.set(key, out);
  return out;
}

// ---------- Tiere ----------
// speed = Bildpunkte je Sekunde, rest = Pause in Sekunden (von, bis), fly = Flughöhe, home = woran es sich hält
const MOVES = {
  marienkaefer: { speed: 5, rest: [3, 9] },
  grashuepfer: { speed: 26, rest: [4, 12], hop: 7 },
  biene: { speed: 22, rest: [2, 5], fly: 18, home: 'flower' },
  schmetterling: { speed: 14, rest: [1, 4], fly: 21, home: 'flower' },
  meise: { speed: 46, rest: [6, 16], fly: 54, home: 'tree', perch: true },
  igel: { speed: 7, rest: [4, 12] },
  eichhoernchen: { speed: 30, rest: [4, 11], hop: 2, home: 'tree' },
  reh: { speed: 9, rest: [7, 18] },
};
const where = new Map(); // wo jedes Tier gerade ist, bleibt beim Neuzeichnen erhalten
const between = ([a, b]) => a + Math.random() * (b - a);

/** Nächstes Ziel in der Nähe: Bienen suchen Blumen, die Meise Bäume, wer läuft, ein grünes Feld ohne Pflanze */
function goal(id, b, g, from) {
  const m = MOVES[id], plants = [...b.placed.values()], free = fieldsOf(b.land).map(([c, r]) => ({ c, r, lv: g.get(`${c},${r}`) })).filter((f) => !b.placed.has(`${f.c},${f.r}`));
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
  if (w && !owns(b.land, Math.round(w.c), Math.round(w.r))) w = null; // Land wieder weg
  if (!w) where.set(id, w = { ...goal(id, b, g), to: null, wait: between(MOVES[id].rest), flip: Math.random() < 0.5 });
  if (w.to) {
    const [x, y] = iso(w.c, w.r), [tx, ty] = iso(w.to.c, w.to.r), d = Math.hypot(tx - x, ty - y), go = MOVES[id].speed * dt;
    if (Math.abs(tx - x) > 1) w.flip = tx < x;
    if (d <= go) { Object.assign(w, w.to, { to: null, wait: between(MOVES[id].rest) }); } else { w.c += (w.to.c - w.c) * go / d; w.r += (w.to.r - w.r) * go / d; }
  } else if ((w.wait -= dt) <= 0) w.to = goal(id, b, g, w);
  const m = MOVES[id], moving = !!w.to, beat = Math.floor(now / 180) % 2;
  const lift = m.fly ? m.fly + (m.perch && !moving ? 0 : Math.sin(now / 420) * 2) : m.hop && moving ? Math.abs(Math.sin(now / 170)) * m.hop : 0;
  return { c: w.c, r: w.r, lift, flip: w.flip, frame: m.fly && !m.perch ? beat : moving ? (id === 'grashuepfer' ? +(lift > 1) : beat) : 0 };
}

/** Uhrzeit, Sonnenstand und Regen: danach richten sich Licht und Tiere */
function scene() {
  const d = new Date(), wet = ['rain', 'storm', 'snow'].includes(weather()?.kind);
  return { hour: d.getHours() + d.getMinutes() / 60, sun: sunAlt(d.getTime(), position(getState().settings.place)), wet };
}
const tint = (sun) => (sun < -6 ? 'rgba(22,32,82,.38)' : sun < 0 ? 'rgba(92,62,112,.2)' : sun < 6 ? 'rgba(255,164,84,.1)' : null);

// ---------- Was gerade passiert ist ----------
let born = null;
export function sprout(key) { born = { key, t: performance.now() }; }
const GROW = 640;
let risen = null; // neues Landstück, blendet sich ein
export function rise(plot) { risen = { plot: String(plot), t: performance.now() }; }
const RISE = 1100;
let spark = null; // gerade entdecktes Tier
export function sparkle(id) { spark = { id, t: performance.now() }; }
const SPARK = 900;

let cursor = { c: 4, r: 4 }, nth = 0; // Feld und Landstück für die Bedienung mit der Tastatur
let cam = 0; // so weit ist die Insel zur Seite gezogen
let nr = 0; // Nummern der Tierbilder, um Änderungen zu erkennen

class SpielInsel extends HTMLElement {
  connectedCallback() {
    this.board = board();
    this.ground = ground(this.board.placed, this.board.land);
    this.plan = this.getAttribute('plan');
    this.open = this.hasAttribute('grow') ? spots(this.board.land) : null;
    this.scene = scene();
    this.back = scenery();
    this.label();
    const stack = document.createElement('div'), back = document.createElement('div'), front = document.createElement('div');
    stack.className = 'p-stack'; back.className = front.className = 'p-layer';
    this.cv = canvas(1, 1); this.zoo = canvas(1, 1);
    stack.append(back, this.cv, this.zoo, front);
    this.stack = stack;
    this.view = new Backdrop(back, front);
    this.style.setProperty('--ph', `${-(performance.now() / 1000).toFixed(2)}s`); // nach dem Neuzeichnen ziehen die Wolken an derselben Stelle weiter
    this.replaceChildren(stack);
    this.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.size();
    this.live = new AbortController();
    const opt = { signal: this.live.signal };
    this.drag(opt);
    if (this.plan || this.open) {
      this.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && !this.held?.far) this.aim(this.open ? this.plotAt(e) : this.fieldAt(e)); }, opt);
      this.addEventListener('pointerleave', () => this.aim(null), opt);
    }
    this.addEventListener('keydown', (e) => this.key(e), opt);
    addEventListener('rhythmus:weather', () => { this.scene = scene(); if (this.stood) this.paint(); }, opt);
    refreshWeather();
    this.seen = true;
    this.eye = new IntersectionObserver(([x]) => { this.seen = x.isIntersecting; if (this.seen) this.loop(); });
    this.eye.observe(this);
    this.ro = new ResizeObserver(() => { if (this.parentElement.clientWidth !== this.room) { this.size(); this.paint(); } });
    this.ro.observe(this.parentElement);
    if (ready) this.paint();
    else loading.then(() => { if (this.isConnected) { this.paint(); this.loop(); } });
    this.loop();
  }

  disconnectedCallback() { this.live.abort(); this.eye.disconnect(); this.ro.disconnect(); this.rest(); }
  rest() { cancelAnimationFrame(this.raf); clearTimeout(this.nap); this.raf = this.nap = null; }

  /** Jeder Bildpunkt wird auf ganze Gerätepixel vergrößert, nur so bleibt alles scharf. Kleiner als doppelt wird es nie. */
  size() {
    const f = frame([...this.board.land, ...(this.open || [])]), w = f.x1 - f.x0 + 8, dpr = devicePixelRatio || 1;
    this.room = this.parentElement.clientWidth;
    this.H = TOP + f.y1 - f.y0 + SOIL + FOOT;
    const s = this.zoom = Math.max(2, Math.floor(Math.min((this.room * dpr) / w, (innerHeight * dpr * 0.76) / this.H)));
    this.W = Math.floor((this.room * dpr) / s);
    this.slack = Math.max(0, Math.ceil((w - this.W) / 2)); // so weit lässt sie sich zu jeder Seite ziehen
    cam = Math.max(-this.slack, Math.min(this.slack, cam));
    this.mx = Math.round(this.W / 2 - (f.x0 + f.x1) / 2);
    this.oy = TOP - f.y0;
    const w1 = `${(this.W * s) / dpr}px`, h1 = `${(this.H * s) / dpr}px`;
    Object.assign(this.cv, { width: this.W, height: this.H });
    Object.assign(this.zoo, { width: this.W * s, height: this.H * s });
    for (const e of [this.cv, this.zoo, this.stack]) Object.assign(e.style, { width: w1, height: h1 });
    this.view.size(this.W, this.H, TOP, s / dpr, this.back);
    this.classList.toggle('wide', this.slack > 0);
  }

  /** Mitte eines Feldes im Bild */
  mid(c, r) { const [x, y] = iso(c, r); return [x + this.mx + cam, y + this.oy]; }
  /** Dieselbe Stelle auf dem Bildschirm */
  client(c, r) { const b = this.cv.getBoundingClientRect(), [x, y] = this.mid(c, r); return [b.left + (x * b.width) / this.W, b.top + (y * b.height) / this.H]; }

  /** Seitlich ziehen, wenn nicht alles Platz hat. Danach zählt das Loslassen nicht als Antippen. */
  drag(opt) {
    this.addEventListener('pointerdown', (e) => { this.held = this.slack && e.button === 0 ? { x: e.clientX, cam, far: false } : null; }, opt);
    this.addEventListener('pointermove', (e) => {
      const h = this.held;
      if (!h || !e.buttons) return;
      if (!h.far && Math.abs(e.clientX - h.x) < 7) return;
      if (!h.far) { h.far = true; this.setPointerCapture(e.pointerId); }
      const to = Math.max(-this.slack, Math.min(this.slack, h.cam + Math.round(((e.clientX - h.x) * this.W) / this.cv.clientWidth)));
      if (to !== cam) { cam = to; this.paint(); }
    }, opt);
    this.addEventListener('click', (e) => { if (this.held?.far && e.detail) { e.preventDefault(); e.stopImmediatePropagation(); } this.held = null; }, { ...opt, capture: true });
  }

  label() {
    const n = this.board.placed.size, a = this.board.animals.map((x) => (this.board.found[x.id] ? x.name : 'ein unbekanntes Tier'));
    this.setAttribute('aria-label', `Insel: ${n ? `${n} ${n === 1 ? 'Pflanze' : 'Pflanzen'}` : 'noch karg'}${a.length ? `, ${a.join(', ')}` : ''}`);
  }

  busy(now) { return (born && now - born.t < GROW + STEP) || (risen && now - risen.t < RISE + STEP) || (spark && now - spark.t < SPARK + STEP); }

  loop() {
    if (this.raf || this.nap || !this.isConnected || !this.seen || !ready) return;
    let last = performance.now(), beat = -1, calm = 0;
    const tick = (now) => {
      this.raf = null;
      if (!this.isConnected || !this.seen) return;
      const busy = this.busy(now);
      if (this.still && !busy) return;
      const b = Math.floor(now / (busy ? 50 : STEP));
      if (b !== beat) { beat = b; if (this.view.beat(now, this.rim(now))) { this.scene = scene(); this.disc = this.view.disc; this.land(now); } else if (busy || this.was) this.land(now); this.was = busy; }
      if (now - last >= GLIDE) { calm = this.animals(now, Math.min(0.1, (now - last) / 1000)) ? 0 : calm + 1; last = now; }
      // Rührt sich gerade keines, genügt es, etwas seltener nachzusehen. Ganz ohne Tiere reicht der Takt des Glitzerns.
      if (busy || calm < 2) this.raf = requestAnimationFrame(tick);
      else this.nap = setTimeout(() => { this.nap = null; this.raf = requestAnimationFrame(tick); }, this.fauna.length ? 25 : STEP * 0.8);
    };
    this.raf = requestAnimationFrame(tick);
  }

  /** Alles sofort neu malen, ohne dass sich etwas weiterbewegt */
  paint() {
    if (!ready) return;
    const now = performance.now();
    this.land(now);
    this.view.beat(this.still ? 0 : now, this.rim(this.still ? 0 : now, true));
    this.disc = this.view.disc;
    this.last = null;
    this.animals(now, 0);
  }

  /** Wer gerade unterwegs ist und wo, auf Gerätepixel gerundet */
  awake(now, dt) {
    const out = [], today = this.day();
    for (const a of this.board.animals) {
      // Wer heute erst gekommen ist, zeigt sich den ganzen Tag
      if (!awake(a, this.scene) && this.board.since[a.id] !== today) continue;
      const w = walk(a.id, this.board, this.ground, this.still ? 0 : dt, now), pic = animal(a.id, this.still ? 0 : w.frame, w.flip), [x, y] = this.mid(w.c, w.r), grid = (v) => Math.round(v * this.zoom) / this.zoom;
      out.push({ z: w.c + w.r + 0.08, a, c: w.c, r: w.r, pic, x: grid(x - pic.width / 2), y: grid(y + 4 - pic.height - w.lift), foot: [grid(x), grid(y)], w: pic.width, lift: w.lift });
    }
    return out;
  }

  day() { const d = new Date(Date.now() - 4 * 3_600_000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

  /** Die Insel mit allem, was darauf wächst */
  land(now) {
    const g = this.cv.getContext('2d'), { W, H } = this, { placed, land } = this.board, taken = new Set(placed.keys()), dx = this.mx + cam;
    g.clearRect(0, 0, W, H);
    const pic = this.soil = landPic(land, this.ground, taken), set = (l, a = 1) => { g.globalAlpha = a; g.drawImage(l.pic, l.x0 + dx, l.y0 + this.oy); g.globalAlpha = 1; };
    const f = risen && !this.still ? (now - risen.t) / RISE : 1;
    if (f < 1) { const old = land.filter((p) => String(p) !== risen.plot); set(landPic(old, ground(placed, old), taken)); set(pic, Math.ceil(f * 8) / 8); } else set(pic);
    if (this.plan) this.fields(g, placed);
    this.stood = [...placed.values()].map((p) => ({ z: p.c + p.r, p })).sort((i, j) => i.z - j.z);
    for (const t of this.stood) this.plant(g, t.p, now);
    const aim = this.plan && this.aimed, img = aim && !placed.has(`${aim.c},${aim.r}`) && pics.get(this.plan);
    if (img) { const [x, y] = this.mid(aim.c, aim.r); g.globalAlpha = 0.8; g.drawImage(img, x - img.width / 2, y + 3 - img.height); g.globalAlpha = 1; }
    const light = this.light = !this.plan && !this.open && tint(this.scene.sun);
    if (light) { g.globalCompositeOperation = 'source-atop'; g.fillStyle = light; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over'; }
    if (this.open) this.places(g);
  }

  /** Was am Rand der Insel auf die Landschaft fällt: im Meer kleine Wellen, auf Wiesen ein Schatten */
  rim(now, fresh = false) {
    return { fresh, draw: (g) => {
      const { rim } = this.soil, dx = this.mx + cam;
      if (this.back === 'meer') {
        g.fillStyle = 'rgba(255,255,255,.55)';
        const beat = Math.floor(now / 700);
        for (const [x, y] of rim) { const k = rnd((x + 999) >> 2, beat, 12); if (k < 0.7) g.fillRect(x + dx, y + this.oy + (k < 0.3 ? 1 : 0), 1, 1); }
      } else { g.fillStyle = 'rgba(8,20,24,.2)'; for (const [x, y] of rim) g.fillRect(x + dx, y + this.oy, 1, 4); }
    } };
  }

  /** Die Tiere auf ihrer eigenen Ebene. Was vor ihnen steht, wird dort noch einmal darübergemalt und verdeckt sie so. */
  animals(now, dt) {
    const fauna = this.fauna = this.awake(now, dt), faint = this.plan || this.open;
    const blink = Math.floor(now / 420) % 3, flash = spark && now - spark.t < SPARK ? now : 0;
    const look = fauna.map((t) => [t.a.id, t.x, t.y, ...t.foot, pics.size].join()).join('|') + [fauna.map((t) => (t.pic.key ??= ++nr)), blink, flash, this.light, cam];
    if (look === this.last) return false; // nichts hat sich gerührt
    this.last = look;
    const list = this.drawn = [...this.stood, ...fauna].sort((i, j) => i.z - j.z); // von hinten nach vorn
    fauna.sort((i, j) => i.z - j.z);
    const g = this.zoo.getContext('2d'), s = this.zoom;
    g.setTransform(s, 0, 0, s, 0, 0);
    g.imageSmoothingEnabled = false;
    for (const [x, y, w, h] of this.dirty || []) g.clearRect(x, y, w, h);
    const areas = fauna.map((t) => { const y = Math.min(t.y, t.foot[1]), h = Math.max(t.y + t.pic.height, t.foot[1] + 5) - y; return [Math.floor(t.x) - 1, Math.floor(y) - 1, t.w + 3, Math.ceil(h) + 3]; });
    this.dirty = areas.map(([x, y, w, h]) => [x - 20, y - 20, w + 40, h + 40]); // ringsum Platz fürs Funkeln
    fauna.forEach((t, i) => {
      const [ax, ay, aw, ah] = areas[i], n = Math.max(2, (t.w >> 1) - (t.lift > 8 ? 2 : 1));
      g.fillStyle = 'rgba(24,44,28,.25)';
      g.fillRect(t.foot[0] - n, t.foot[1] + 3, n * 2, 2);
      g.globalAlpha = faint ? 0.5 : 1;
      g.drawImage(t.pic, t.x, t.y);
      g.globalAlpha = 1;
      if (faint) return;
      for (let k = list.indexOf(t) + 1; k < list.length; k++) {
        const p = list[k].p, img = p && pics.get(p.plant.id);
        if (!img || p.key === born?.key) continue;
        const [mx, my] = this.mid(p.c, p.r), px = mx - img.width / 2, py = my + 3 - img.height;
        const x0 = Math.max(ax, px), y0 = Math.max(ay, py), x1 = Math.min(ax + aw, px + img.width), y1 = Math.min(ay + ah, py + img.height);
        if (x1 > x0 && y1 > y0) g.drawImage(img, x0 - px, y0 - py, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0);
      }
    });
    if (this.light && areas.length) { g.beginPath(); for (const a of areas) g.rect(...a); g.globalCompositeOperation = 'source-atop'; g.fillStyle = this.light; g.fill(); g.globalCompositeOperation = 'source-over'; }
    if (!faint) for (const t of fauna) this.hint(g, t, now);
    return true;
  }

  /** Noch nicht entdeckt: ein kleines Funkeln über dem Tier. Gerade entdeckt: Funken ringsum. */
  hint(g, t, now) {
    const x = t.foot[0], y = t.y;
    if (spark?.id === t.a.id && now - spark.t < SPARK) {
      const f = (now - spark.t) / SPARK, cy = y + (t.pic.height >> 1);
      g.fillStyle = `rgba(255,236,150,${(1 - f).toFixed(2)})`;
      for (let i = 0; i < 10; i++) { const a = i * 0.628, d = 5 + f * 15; g.fillRect(Math.round(x + Math.cos(a) * d), Math.round(cy + Math.sin(a) * d * 0.8), 2, 2); }
    } else if (!this.board.found[t.a.id] && this.hasAttribute('tabindex')) {
      const big = this.still || Math.floor(now / 420) % 3, top = y - 5;
      g.fillStyle = '#FFF0A8';
      g.fillRect(x, top, 1, 1);
      if (big) { g.fillRect(x - 1, top, 3, 1); g.fillRect(x, top - 1, 1, 3); }
      if (big === 2 || big === true) { g.fillRect(x - 3, top, 7, 1); g.fillRect(x, top - 3, 1, 7); }
    }
  }

  plant(g, p, now) {
    const img = pics.get(p.plant.id), [x, y] = this.mid(p.c, p.r);
    if (!img || x < -40 || x > this.W + 40) return;
    const s = { tree: 14, flower: 5 }[p.kind] || 4, f = born?.key === p.key ? Math.min(1, (now - born.t) / GROW) : 1;
    g.fillStyle = 'rgba(24,44,28,.25)';
    for (let r = -2; r < 3; r++) { const n = s - Math.abs(r) * 2; if (n > 0) g.fillRect(x - n, y + 1 + r, n * 2, 1); }
    const h = this.still ? img.height : Math.ceil((img.height * Math.ceil(f * 8)) / 8);
    g.globalAlpha = (this.plan || this.open) && f === 1 ? 0.5 : 1;
    g.drawImage(img, 0, 0, img.width, h, x - img.width / 2, y + 3 - h, img.width, h);
    g.globalAlpha = 1;
  }

  /** Raute mit der Mitte x, y und `n` Zeilen je Hälfte: umrandet und auf Wunsch gefüllt */
  rhomb(g, x, y, n, line, fill) {
    for (let i = 0; i < n; i++) {
      const w = i * 2 + 2;
      if (fill) { g.fillStyle = fill; g.fillRect(x - w, y - n + i, w * 2, 1); g.fillRect(x - w, y + n - 1 - i, w * 2, 1); }
      g.fillStyle = line;
      for (const yy of [y - n + i, y + n - 1 - i]) { g.fillRect(x - w, yy, 2, 1); g.fillRect(x + w - 2, yy, 2, 1); }
    }
  }

  /** Freie Felder umranden, das angezielte füllen */
  fields(g, placed) {
    for (const [c, r] of fieldsOf(this.board.land)) {
      if (placed.has(`${c},${r}`)) continue;
      const on = this.aimed?.c === c && this.aimed?.r === r;
      this.rhomb(g, ...this.mid(c, r), 8, 'rgba(255,255,255,.42)', on && 'rgba(255,255,255,.5)');
    }
  }

  /** Stellen für neues Land, mit einem Plus in der Mitte */
  places(g) {
    for (const [px, py] of this.open) {
      const [x, y] = this.mid(px * PLOT + 2, py * PLOT + 2), on = this.aimed?.plot && String(this.aimed.plot) === String([px, py]), plain = this.back === 'schlicht';
      this.rhomb(g, x, y, PLOT * 8, plain ? '#8DBF9F' : 'rgba(255,255,255,.9)', plain ? `rgba(141,191,159,${on ? 0.6 : 0.25})` : `rgba(255,255,255,${on ? 0.5 : 0.22})`);
      g.fillStyle = plain ? '#5E9A76' : '#fff';
      g.fillRect(x - 7, y - 1, 14, 2); g.fillRect(x - 1, y - 7, 2, 14);
    }
  }

  aim(f) {
    if (String(f?.plot) === String(this.aimed?.plot) && f?.c === this.aimed?.c && f?.r === this.aimed?.r) return;
    this.aimed = f;
    this.paint();
  }

  spot(e) { const b = this.cv.getBoundingClientRect(); return [Math.floor((e.clientX - b.left) * this.W / b.width), Math.floor((e.clientY - b.top) * this.H / b.height)]; }
  under(e) { const [px, py] = this.spot(e), x = px - this.mx - cam, y = py - this.oy; return [Math.floor((x / 16 + y / 8) / 2), Math.floor((y / 8 - x / 16) / 2)]; }
  fieldAt(e) { const [c, r] = this.under(e); return owns(this.board.land, c, r) ? { c, r } : null; }
  plotAt(e) { const q = this.under(e).map((v) => Math.floor(v / PLOT)); return this.open.some((p) => String(p) === String(q)) ? { plot: q } : null; }

  /**
   * Was wurde angetippt? Beim Pflanzen zählt nur der Boden, damit auch Felder hinter einem Baum erreichbar sind. Sonst zählt,
   * was man sieht: { plot }, { animal }, { c, r, plant } oder { sky }.
   */
  pick(e) {
    const on = (f) => f && { ...f, plant: this.board.placed.get(`${f.c},${f.r}`) };
    if (this.open) return e.detail === 0 ? { plot: this.open[nth % this.open.length] } : this.plotAt(e);
    const fauna = (this.drawn || []).filter((t) => t.a);
    if (e.detail === 0) { // Tastatur
      const near = !this.plan && fauna.find((t) => Math.hypot(t.c - cursor.c, t.r - cursor.r) < 1.2);
      return near ? { animal: near.a } : on(cursor);
    }
    if (!this.plan) {
      const [x, y] = this.spot(e);
      // Die Tiere sind klein und unterwegs: Wer noch nicht entdeckt ist, lässt sich auch knapp daneben antippen
      const gap = (t) => Math.hypot(Math.max(0, t.x - x, x - t.x - t.w), Math.max(0, t.y - y, y - t.y - t.pic.height));
      const hit = fauna.map((t) => ({ t, d: gap(t) })).filter(({ t, d }) => d <= (this.board.found[t.a.id] ? 2 : 9)).sort((a, b) => a.d - b.d)[0];
      if (hit) return { animal: hit.t.a };
      for (const { p } of [...(this.drawn || [])].reverse()) {
        if (!p) continue;
        const img = pics.get(p.plant.id), [mx, my] = this.mid(p.c, p.r);
        if (img && solid(p.plant.id, x - (mx - img.width / 2), y - (my + 3 - img.height))) return { c: p.c, r: p.r, plant: p };
      }
      if (this.disc && !this.fieldAt(e) && Math.hypot(x - this.disc.x, y - this.disc.y) < this.disc.r + 4) return { sky: this.disc.text };
    }
    return on(this.fieldAt(e));
  }

  key(e) {
    const d = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
    if (!d || !this.hasAttribute('tabindex')) return;
    e.preventDefault();
    if (this.open) {
      nth = (nth + (d[0] + d[1]) + this.open.length) % this.open.length;
      this.show(...this.open[nth].map((v) => v * PLOT + 2));
      this.aim({ plot: this.open[nth] });
      this.setAttribute('aria-label', `Neues Land, Platz ${nth + 1} von ${this.open.length}`);
      return;
    }
    const to = { c: cursor.c + d[0], r: cursor.r + d[1] };
    if (owns(this.board.land, to.c, to.r)) cursor = to;
    this.show(cursor.c, cursor.r);
    this.aim(cursor);
    const p = this.board.placed.get(`${cursor.c},${cursor.r}`);
    this.setAttribute('aria-label', `Feld ${cursor.c + 1}, ${cursor.r + 1}: ${p ? `${p.plant.name}, ${p.title}${p.date ? `, ${fmtDateShort(p.date)}` : ''}` : 'frei'}`);
  }

  /** Ins Bild holen, was gerade außerhalb liegt */
  show(c, r) {
    const [x] = this.mid(c, r), by = x < 24 ? 24 - x : x > this.W - 24 ? this.W - 24 - x : 0;
    cam = Math.max(-this.slack, Math.min(this.slack, cam + by));
  }
}
if (globalThis.customElements) customElements.define('spiel-insel', SpielInsel);
