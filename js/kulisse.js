// Der Hintergrund hinter der Insel (Spiel, nur in der Beta), im selben Pixelraster gemalt. Bausteine: js/pixel.js.
//
// Der Himmel ist derselbe wie auf „Heute“ (js/sky.js): echte Bahn von Sonne oder Mond, Morgen- und Abendrot, Sterne,
// Mondphase und das Wetter am eingetragenen Ort. Davor liegt wählbar Meer, Hügel, Berge oder ein Wolkenmeer.

import { RISE_ALT, moonAlt, position, skyAt, sunAlt } from './astro.js';
import { mix, overcast, rgb, toRgb } from './sky.js';
import { canvas, clamp, clouds, dither, drawStars, fall, meteors, mood, ramp, rnd, sheet, skyPic, starsOf, tintClouds } from './pixel.js';
import { meteorNight, nightDate } from './meteors.js';
import { getState } from './store.js';
import { fmtClock } from './time.js';
import { weather } from './weather.js';

const css = (c) => `rgb(${c.map(Math.round).join(' ')})`;

// ---------- Stand des Himmels ----------
/** Alles, was sich höchstens jede Minute ändert: Farben, Sonne oder Mond, Wetter */
function outlook(W, hor) {
  const ts = Date.now(), pos = position(getState().settings.place), s = skyAt(ts, pos), wx = weather(), sa = sunAlt(ts, pos);
  const o = mood(sa, wx);

  // Dieselbe Bahn wie auf „Heute“: links Aufgang, rechts Untergang, und genau am Horizont ist die Scheibe ganz verschwunden
  const r = s.day ? 9 : 8, alt = (s.day ? sunAlt : moonAlt)(ts, pos), peak = Math.max(...s.pts);
  const k = ((hor - r * 2 - 4) * (0.6 + 0.4 * clamp(peak / 62, 0, 1))) / Math.max(peak, 12), sink = Math.max(0, r + 3 + RISE_ALT * k);
  const up = alt >= RISE_ALT, x = Math.round(20 + clamp(s.t, 0, 1) * (W - 40)), y = Math.round(hor - alt * k + sink * (1 - clamp((alt - RISE_ALT) / 3, 0, 1)) ** 2);
  const clock = (v) => fmtClock(v + 30_000);
  const text = s.day ? (s.polar ? 'Die Sonne geht heute nicht unter' : `Sonne, Untergang um ${clock(s.end)}`) : `${s.phase.name}${s.moonNext ? `, Untergang um ${clock(s.moonNext)}` : ''}`;
  return {
    ...o,
    disc: up ? { x, y, r, day: s.day, text, deep: clamp(1 - (alt - RISE_ALT) / 9, 0, 1), p: s.phase.p, south: pos.lat < 0 } : null,
    meteors: !!meteorNight(nightDate(ts, pos), pos),
  };
}

// ---------- Landschaften ----------
const SEA = [['#1A2C5A', '#101C40'], ['#4FA3C6', '#2C76A6']].map((p) => p.map(rgb));
export const GREEN = [['#22384A', '#131E33'], ['#8DBB78', '#3E7D55']].map((p) => p.map(rgb));
export const tone = (pair, light, t) => mix(mix(pair[0][0], pair[0][1], t), mix(pair[1][0], pair[1][1], t), light);

function sea(s, W, H, hor, o) {
  const near = mix(tone(SEA, o.light, 0), o.low, 0.3 + 0.25 * o.red), deep = mix(tone(SEA, o.light, 1), o.low, 0.06);
  ramp(s, W, hor, H, [near, mix(near, deep, 0.7), deep].map((c) => toRgb(overcast(css(c), o.over * 0.5, 0.9))), 9);
  for (let x = 0; x < W; x++) s.put(x, hor, mix(near, o.low, 0.45));
}

/** Gezackter Kamm: abwechselnd Gipfel und Sattel, dazwischen gerade Hänge. Gibt Höhe und Neigung zurück. */
function ridge(x, step, low, high, seed) {
  const i = Math.floor(x / step), t = x / step - i, at = (k) => (k % 2 ? low * (0.5 + rnd(k, seed, 51)) : high * (0.55 + 0.45 * rnd(k, seed, 52)));
  const a = at(i), b = at(i + 1);
  return { h: a + (b - a) * t, up: b > a };
}
function mountains(s, W, H, hor, o) {
  const snow = mix([150, 166, 205], [250, 251, 255], o.light), base = hor + 6;
  for (const [step, lo, hi, seed, fog, cap] of [[19, 12, 46, 5, 0.5, 30], [15, 5, 26, 9, 0.18, 99]]) {
    const body = mix(mix(o.back, [88, 104, 138], 0.45), o.low, fog), bright = mix(body, [255, 255, 255], 0.12), deep = mix(body, [18, 26, 52], 0.18);
    for (let x = 0; x < W; x++) {
      const { h, up } = ridge(x + 7, step, lo, hi, seed), top = Math.round(base - h + rnd(x >> 1, seed, 53));
      for (let y = top; y < base + 2; y++) s.put(x, y, base - y > cap + rnd(x >> 1, y >> 1, 54) * 5 - 2 ? (up ? snow : mix(snow, deep, 0.3)) : up ? bright : deep);
    }
  }
  // Davor ein Tal, das nach vorn dunkler wird, mit einem Saum aus Tannen
  const far = mix(tone(GREEN, o.light, 0.35), o.low, 0.22), close = tone(GREEN, o.light, 1);
  ramp(s, W, base, H, [far, mix(far, close, 0.75), close], 10);
  for (let i = 0; i < W / 5; i++) pine(s, Math.round(i * 5 + rnd(i, 1, 55) * 4), base + 1 + Math.round(rnd(i, 2, 55) * 3), 5 + Math.round(rnd(i, 3, 55) * 4), mix(o.front, far, 0.25));
}
function pine(s, x, y, h, c) { for (let j = 0; j < h; j++) { const w = Math.floor((j * 0.5) % 3 + j * 0.16); for (let i = -w; i <= w; i++) s.put(x + i, y - h + j, c); } }

function hills(s, W, H, hor, o) {
  const rows = [[0, 7, 41], [20, 8, 67], [52, 10, 93], [96, 12, 127]];
  rows.forEach(([dy, amp, len], k) => {
    const c = mix(tone(GREEN, o.light, k / (rows.length - 1)), o.low, 0.26 - k * 0.08), edge = mix(c, [255, 255, 220], 0.1 + 0.06 * o.light), deep = mix(c, tone(GREEN, o.light, Math.min(1, (k + 1) / 3)), 0.5);
    for (let x = 0; x < W; x++) {
      const top = Math.round(hor + dy - amp * (Math.sin(x / len * 2.6 + k * 1.9) + 0.5 * Math.sin(x / len * 5.3 + k)) * 0.66);
      for (let y = top; y < H; y++) s.put(x, y, y < top + 1 ? edge : (y - top) / 46 + dither(x, y) * 0.5 > 0.8 ? deep : c);
      if (k < 2 && rnd(x, k, 61) < 0.07) pine(s, x, top + 1, 5 + k * 2 + Math.round(rnd(x, k, 62) * 3), mix(c, o.front, 0.65));
    }
  });
}

/** Wolkenmeer: drei Bänke, die langsam ziehen. Jede passt an ihrem Rand wieder an ihren Anfang. */
function bank(W, H, k, c, edge) {
  const n = Math.ceil(W / 22) + 1, P = n * 22, s = sheet(P, H);
  const tops = Array.from({ length: P }, (_, x) => { let t = H; for (let i = -1; i <= n; i++) { const r = 12 + rnd((i + n) % n, k, 71) * 9, d = Math.abs(x - (i + 0.5) * 22); if (d < r) t = Math.min(t, Math.round(21 - Math.sqrt(r * r - d * d))); } return Math.min(t, 18); });
  for (let x = 0; x < P; x++) for (let y = Math.max(0, tops[x]); y < H; y++) s.put(x, y, y < tops[x] + 2 ? edge : c);
  return { pic: s.done(), P };
}

/** Höhe des Horizonts. `top` = hinterste Ecke der Insel */
const horizon = (id, H, top) => (id === 'wolken' ? Math.round(H * 0.62) : top - 10);

/**
 * Der Hintergrund als Stapel von Ebenen in `box`: Himmel, Wolken, Landschaft. `front` kommt vor die Insel (Regen, Schnee).
 * `size` legt an, `beat` malt nach, was sich geändert hat, und lässt Sterne und Wasser glitzern. Alles andere bewegt CSS.
 */
export class Backdrop {
  constructor(box, front) {
    this.sky = canvas(1, 1); this.met = document.createElement('div'); this.clouds = document.createElement('div'); this.banks = document.createElement('div'); this.land = canvas(1, 1);
    for (const e of [this.met, this.clouds, this.banks]) e.className = 'p-layer';
    box.replaceChildren(this.sky, this.met, this.clouds, this.banks, this.land);
    this.front = front;
  }

  /** `P` = Kantenlänge eines Bildpunkts in CSS-Pixeln */
  size(W, H, top, P, id) {
    Object.assign(this, { W, H, P, id, hor: horizon(id, H, top), key: null, disc: null });
    for (const c of [this.sky, this.land]) { c.width = W; c.height = H; c.style.width = `${W * P}px`; c.style.height = `${H * P}px`; }
  }

  /** `now` = laufende Zeit in ms, bei stehendem Bild immer gleich. `rim` malt auf die Landschaft, was unter der Insel liegt. Gibt zurück, ob sich der Himmel geändert hat. */
  beat(now, rim) {
    const { W, H, P, hor, id } = this;
    if (id === 'schlicht') return false;
    const w = weather(), key = [Math.floor(Date.now() / 60_000), w?.kind, w?.level, w?.cover, JSON.stringify(getState().settings.place)].join(), fresh = key !== this.key;
    if (fresh) {
      this.key = key;
      const o = this.o = outlook(W, hor);
      this.disc = o.disc;
      this.base = skyPic(W, H, hor, o);
      this.stars = starsOf(W, hor);
      clouds(this.clouds, { W, hor, P, n: w ? Math.round(w.cover * clamp(W / 26, 8, 20)) : 2, now }); // so viele wie am echten Himmel
      tintClouds(this.clouds, o.cloud, o.shade);
      meteors(this.met, { W, hor, P, n: o.meteors && o.dark ? 5 : 0, now });
      this.met.style.opacity = o.dark.toFixed(2);
      fall(this.front, { W, H, P, kind: w?.kind, level: w?.level || 0, now, thin: 1.7 });
      if (id === 'wolken') {
        // Drei Bänke, die langsam ziehen
        this.banks.replaceChildren(...[0, 1, 2].map((k) => {
          const c = mix(mix(o.cloud, o.mid, 0.34 - k * 0.15), [255, 255, 255], 0.08 * k * o.light), b = bank(W, H, k, c, mix(c, [255, 255, 255], 0.3 * o.light + 0.06)), e = canvas(b.P * 2, H, 'p-bank'), g = e.getContext('2d');
          g.drawImage(b.pic, 0, 0); g.drawImage(b.pic, b.P, 0);
          e.style.cssText = `width:${b.P * 2 * P}px;height:${H * P}px;top:${(hor - 6 + k * 34) * P}px;--p:${b.P * P}px;--t:${((b.P * (1400 - k * 350)) / 1000).toFixed(1)}s`;
          return e;
        }));
      } else { this.banks.replaceChildren(); const s = sheet(W, H); ({ meer: sea, berge: mountains, huegel: hills })[id](s, W, H, hor, o); this.ground = s.done(); }
    }
    const { o } = this, d = o.disc;
    if (fresh || (o.dark && now)) { const g = this.sky.getContext('2d'); g.drawImage(this.base, 0, 0); if (o.dark) drawStars(g, this.stars, d, o.dark, now); }
    if (id !== 'wolken' && (fresh || rim.fresh || id === 'meer')) {
      const g = this.land.getContext('2d');
      g.clearRect(0, 0, W, H); g.drawImage(this.ground, 0, 0);
      if (id === 'meer') this.glitter(g, now);
      rim.draw(g);
    }
    return fresh;
  }

  /** Glitzern, und unter Sonne oder Mond eine helle Spur */
  glitter(g, now) {
    const { W, H, hor, o } = this, d = o.disc;
    g.fillStyle = `rgba(255,255,255,${(0.12 + 0.16 * o.light).toFixed(2)})`;
    for (let i = 0; i < (W * (H - hor)) / 260; i++) {
      const v = rnd(i, 1, 95), y = hor + 3 + Math.floor(v * v * (H - hor - 4));
      if (Math.sin(now / 1100 + i * 2.4) > 0.2) g.fillRect(Math.floor(rnd(i, 2, 95) * W), y, 2 + Math.round(v * 4), 1);
    }
    if (!d || o.over >= 0.8) return;
    const beat = Math.floor(now / 450);
    g.fillStyle = `rgba(${d.day ? mix([255, 240, 190], [255, 170, 110], d.deep).join() : '226,230,246'},${(0.55 * (1 - o.over)).toFixed(2)})`;
    for (let j = 1; j < H - hor; j += 2) { const l = 2 + Math.floor(rnd(j, beat, 96) * (5 + j * 0.1)); g.fillRect(d.x - (l >> 1) + Math.round((rnd(j, beat, 97) - 0.5) * (3 + j * 0.08)), hor + j, l, 1); }
  }
}
