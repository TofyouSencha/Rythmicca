// Der Hintergrund hinter der Insel (Spiel, nur in der Beta), im selben Pixelraster gemalt.
//
// Der Himmel ist derselbe wie auf „Heute“ (js/sky.js): echte Bahn von Sonne oder Mond, Morgen- und Abendrot, Sterne,
// Mondphase und das Wetter am eingetragenen Ort. Davor liegt wählbar Meer, Hügel, Berge oder ein Wolkenmeer.

import { RISE_ALT, moonAlt, position, skyAt, sunAlt } from './astro.js';
import { colors, mix, overcast, rgb, toRgb } from './sky.js';
import { meteorNight, nightDate } from './meteors.js';
import { getState } from './store.js';
import { fmtClock } from './time.js';
import { weather } from './weather.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const rnd = (a, b, s = 0) => { const x = Math.sin(a * 127.1 + b * 311.7 + s * 74.7) * 43758.5453; return x - Math.floor(x); };
const css = (c) => `rgb(${c.map(Math.round).join(' ')})`;
// Übergänge entstehen wie in alten Spielen aus wenigen Farben, die sich Bildpunkt für Bildpunkt mischen
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const dither = (x, y) => BAYER[(y & 3) * 4 + (x & 3)];

/** Leeres Bild, das sich Punkt für Punkt füllen lässt */
function sheet(W, H) {
  const c = new OffscreenCanvas(W, H), ctx = c.getContext('2d'), im = ctx.createImageData(W, H);
  return {
    put(x, y, [r, g, b]) { if (x < 0 || y < 0 || x >= W || y >= H) return; const i = (y * W + x) * 4; im.data[i] = r; im.data[i + 1] = g; im.data[i + 2] = b; im.data[i + 3] = 255; },
    get(x, y) { const i = (y * W + x) * 4; return [im.data[i], im.data[i + 1], im.data[i + 2]]; },
    done() { ctx.putImageData(im, 0, 0); return c; },
  };
}
/** Farbverlauf von y0 bis y1 in `n` Stufen */
function ramp(s, W, y0, y1, stops, n = 12) {
  const at = (t) => { const k = t * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(k)); return mix(stops[i], stops[i + 1], k - i); };
  const table = Array.from({ length: n + 1 }, (_, i) => at(i / n));
  for (let y = y0; y < y1; y++) for (let x = 0; x < W; x++) s.put(x, y, table[Math.min(n, Math.floor(((y - y0) / (y1 - y0)) * n + dither(x, y)))]);
}

// ---------- Stand des Himmels ----------
/** Alles, was sich höchstens jede Minute ändert: Farben, Sonne oder Mond, Wetter */
function outlook(W, hor) {
  const ts = Date.now(), pos = position(getState().settings.place), s = skyAt(ts, pos), wx = weather(), sa = sunAlt(ts, pos);
  const over = wx ? clamp((wx.cover - 0.35) / 0.65, 0, 1) * (wx.kind === 'clouds' ? 0.85 : 1) : 0;
  const dim = { storm: 0.6, rain: 0.8, snow: 0.95 }[wx?.kind] || 0.9, grey = (c, f) => toRgb(overcast(`rgb(${c.join(' ')})`, f, dim));
  const red = clamp(1 - Math.abs(sa - 0.5) / 7, 0, 1) ** 0.8, [c0, c1, c2, c3] = colors(sa).map(toRgb);
  const top = grey(mix(c0, [104, 84, 150], red * 0.35), over), mid = grey(mix(mix(c0, c1, 0.6), [232, 118, 128], red * 0.6), over), low = grey(mix(c1, [255, 150, 74], red * 0.7), over);

  // Dieselbe Bahn wie auf „Heute“: links Aufgang, rechts Untergang, und genau am Horizont ist die Scheibe ganz verschwunden
  const r = s.day ? 9 : 8, alt = (s.day ? sunAlt : moonAlt)(ts, pos), peak = Math.max(...s.pts);
  const k = ((hor - r * 2 - 4) * (0.6 + 0.4 * clamp(peak / 62, 0, 1))) / Math.max(peak, 12), sink = Math.max(0, r + 3 + RISE_ALT * k);
  const up = alt >= RISE_ALT, x = Math.round(20 + clamp(s.t, 0, 1) * (W - 40)), y = Math.round(hor - alt * k + sink * (1 - clamp((alt - RISE_ALT) / 3, 0, 1)) ** 2);
  const clock = (v) => fmtClock(v + 30_000);
  const text = s.day ? (s.polar ? 'Die Sonne geht heute nicht unter' : `Sonne, Untergang um ${clock(s.end)}`) : `${s.phase.name}${s.moonNext ? `, Untergang um ${clock(s.moonNext)}` : ''}`;
  return {
    ts, top, mid, low, red, over, wx, back: grey(c2, over * 0.35), front: grey(c3, over * 0.35),
    light: clamp((sa + 6) / 12, 0, 1), dark: clamp((-sa - 4) / 8, 0, 1) * (1 - 0.95 * over),
    disc: up ? { x, y, r, day: s.day, text, deep: clamp(1 - (alt - RISE_ALT) / 9, 0, 1), p: s.phase.p, south: pos.lat < 0 } : null,
    meteors: !!meteorNight(nightDate(ts, pos), pos),
  };
}

// ---------- Himmel ----------
const starsOf = (W, hor) => Array.from({ length: Math.round((W * hor) / 420) }, (_, i) => ({ x: Math.floor(rnd(i, 1, 21) * W), y: Math.floor(rnd(i, 2, 22) ** 1.3 * (hor - 4)), f: rnd(i, 3, 23) }));

function skyPic(W, H, hor, o) {
  const s = sheet(W, H), d = o.disc;
  ramp(s, W, 0, hor + 1, [o.top, o.mid, o.low], 16);
  for (let y = hor + 1; y < H; y++) for (let x = 0; x < W; x++) s.put(x, y, o.low);
  const gx = d?.day ? d.x : null;
  if (gx !== null) {
    // Schein um die Sonne, abends breit über dem Horizont
    const wide = 24 + 70 * o.red, tall = 20 + 22 * o.red, warm = mix([255, 240, 190], [255, 156, 84], o.red), most = (0.35 + 0.3 * o.red) * (1 - 0.8 * o.over);
    for (let y = 0; y <= hor; y++) for (let x = 0; x < W; x++) {
      const f = 1 - Math.hypot((x - gx) / wide, (y - d.y) / tall);
      if (f > 0) { const q = Math.floor(f * 6 + dither(x, y)) / 6; if (q) s.put(x, y, mix(s.get(x, y), warm, q * most)); }
    }
  }
  if (d) {
    const sun = mix([255, 226, 132], [250, 92, 58], d.deep), wax = Math.cos(2 * Math.PI * d.p);
    for (let j = -d.r; j <= d.r; j++) {
      const w = Math.sqrt((d.r + 0.4) ** 2 - j * j);
      for (let i = -Math.floor(w); i <= w; i++) {
        const X = d.x + i, Y = d.y + j;
        if (Y > hor || X < 0 || X >= W || Y < 0) continue;
        if (d.day) { s.put(X, Y, i + j < -d.r * 0.5 ? mix(sun, [255, 255, 240], 0.45 - 0.25 * d.deep) : sun); continue; }
        const side = d.south ? -i : i, lit = d.p <= 0.5 ? side > wax * w - 0.5 : side < -wax * w + 0.5;
        // Der dunkle Teil ist kaum zu sehen, der helle hat ein paar Krater
        s.put(X, Y, lit ? (rnd((i + 20) >> 1, (j + 20) >> 1, 31) < 0.17 ? [214, 214, 204] : [244, 242, 228]) : mix(s.get(X, Y), [60, 70, 120], 0.3));
      }
    }
  }
  return s.done();
}

/** Ballen einer Wolke: in der Mitte groß, an den Seiten klein, unten flach */
function puffs(w, h, k) {
  const n = 3 + (k % 2), peak = 0.35 + 0.3 * rnd(k, 3, 42);
  return Array.from({ length: n }, (_, i) => { const t = i / (n - 1), r = h * (0.56 - 0.5 * Math.abs(t - peak) + 0.08 * rnd(i, k, 41)); return [r + t * (w - 2 * r), h - r * 0.8, r]; });
}
/** Einzelne Wolke: oben hell, unten eine Stufe dunkler */
function cloudPic(k, light, shade) {
  const w = 24 + Math.round(rnd(k, 1, 42) * 18), h = 12 + Math.round(rnd(k, 2, 42) * 6), s = sheet(w, h), ps = puffs(w, h, k);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (ps.some(([cx, cy, r]) => Math.hypot(x + 0.5 - cx, y + 0.5 - cy) < r) || (y > h * 0.6 && x > ps[0][0] && x < ps.at(-1)[0])) s.put(x, y, y > h * 0.66 + (dither(x, y) - 0.5) * 3 ? shade : light);
  return s.done();
}

// ---------- Landschaften ----------
const SEA = [['#1A2C5A', '#101C40'], ['#4FA3C6', '#2C76A6']].map((p) => p.map(rgb));
const GREEN = [['#22384A', '#131E33'], ['#8DBB78', '#3E7D55']].map((p) => p.map(rgb));
const tone = (pair, light, t) => mix(mix(pair[0][0], pair[0][1], t), mix(pair[1][0], pair[1][1], t), light);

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

const cache = {};
/** Nur neu malen, wenn sich etwas geändert hat */
function keep(name, key, make) { if (cache[name]?.key !== key) cache[name] = { key, v: make() }; return cache[name].v; }

/** Höhe des Horizonts. `top` = hinterste Ecke der Insel */
const horizon = (id, H, top) => (id === 'wolken' ? Math.round(H * 0.62) : top - 10);

/** Malt den Hintergrund. `now` = laufende Zeit in ms, bei stehendem Bild immer gleich. Gibt Sonne oder Mond zurück. */
export function backdrop(g, W, H, top, id, now) {
  if (id === 'schlicht') return null;
  const hor = horizon(id, H, top), w = weather(), key = [W, H, hor, Math.floor(Date.now() / 60_000), w?.kind, w?.level, w?.cover, JSON.stringify(getState().settings.place)].join();
  const o = keep('o', key, () => outlook(W, hor)), d = o.disc;
  g.drawImage(keep('sky', key, () => skyPic(W, H, hor, o)), 0, 0);

  if (o.dark) {
    for (const t of keep('stars', `${W},${hor}`, () => starsOf(W, hor))) {
      if (d && Math.hypot(t.x - d.x, t.y - d.y) < d.r + 2) continue;
      g.fillStyle = `rgba(255,255,255,${(o.dark * (0.35 + 0.6 * t.f) * (Math.sin(now / 900 + t.f * 40) > 0.75 ? 0.35 : 1)).toFixed(2)})`;
      g.fillRect(t.x, t.y, 1, 1);
    }
    const turn = Math.floor(now / 7000), f = (now % 7000) / 700;
    if (o.meteors && f < 1 && now) for (let i = 0; i < 9; i++) { g.fillStyle = `rgba(255,255,255,${(o.dark * (1 - i / 9) * (1 - f)).toFixed(2)})`; g.fillRect(Math.round(rnd(turn, 1, 81) * W * 0.8 + W * 0.15 - f * 34 + i), Math.round(4 + rnd(turn, 2, 81) * hor * 0.4 + (f * 34 - i) / 2), 1, 1); }
  }

  // Ziehende Wolken, so viele wie am echten Himmel
  const day = mix(w && w.kind !== 'clear' && w.kind !== 'clouds' ? [205, 212, 224] : [250, 251, 254], [255, 178, 152], o.red * 0.6), pale = mix(o.low, day, 0.22 + 0.7 * o.light), dull = mix(pale, o.mid, 0.3);
  const n = w ? Math.round(w.cover * clamp(W / 26, 8, 20)) : 2;
  for (let i = 0; i < n; i++) {
    const pic = keep(`c${i}`, `${key}`, () => cloudPic(i, pale, dull)), P = W + 60;
    g.drawImage(pic, Math.floor((rnd(i, 1, 91) * P + now / (900 + 700 * rnd(i, 2, 91))) % P) - 55, Math.round(2 + rnd(i, 3, 91) * hor * 0.5));
  }

  if (id === 'wolken') {
    [0, 1, 2].forEach((k) => {
      const c = mix(mix(pale, o.mid, 0.34 - k * 0.15), [255, 255, 255], 0.08 * k * o.light), b = keep(`b${k}`, key, () => bank(W, H, k, c, mix(c, [255, 255, 255], 0.3 * o.light + 0.06)));
      const off = Math.floor((now / (1400 - k * 350)) % b.P), y = hor - 6 + k * 34;
      for (let x = off - b.P; x < W; x += b.P) g.drawImage(b.pic, x, y);
    });
    return d;
  }
  g.drawImage(keep('land', `${key}${id}`, () => { const s = sheet(W, H); ({ meer: sea, berge: mountains, huegel: hills })[id](s, W, H, hor, o); return s.done(); }), 0, 0);

  if (id === 'meer') {
    // Glitzern, und unter Sonne oder Mond eine helle Spur
    g.fillStyle = `rgba(255,255,255,${(0.12 + 0.16 * o.light).toFixed(2)})`;
    for (let i = 0; i < (W * (H - hor)) / 260; i++) {
      const v = rnd(i, 1, 95), y = hor + 3 + Math.floor(v * v * (H - hor - 4));
      if (Math.sin(now / 1100 + i * 2.4) > 0.2) g.fillRect(Math.floor(rnd(i, 2, 95) * W), y, 2 + Math.round(v * 4), 1);
    }
    if (d && o.over < 0.8) {
      const beat = Math.floor(now / 450);
      g.fillStyle = `rgba(${d.day ? mix([255, 240, 190], [255, 170, 110], d.deep).join() : '226,230,246'},${(0.55 * (1 - o.over)).toFixed(2)})`;
      for (let j = 1; j < H - hor; j += 2) { const l = 2 + Math.floor(rnd(j, beat, 96) * (5 + j * 0.1)); g.fillRect(d.x - (l >> 1) + Math.round((rnd(j, beat, 97) - 0.5) * (3 + j * 0.08)), hor + j, l, 1); }
    }
  }
  return d;
}

/** Regen oder Schnee vor der Insel */
export function falling(g, W, H, now) {
  const w = weather(), rain = w?.kind === 'rain' || w?.kind === 'storm', snow = w?.kind === 'snow';
  if (!rain && !snow) return;
  g.fillStyle = rain ? 'rgba(206,222,242,.55)' : 'rgba(255,255,255,.85)';
  for (let i = 0; i < ([0, 22, 44, 80][w.level] * W) / 330; i++) {
    const v = rnd(i, 1, 101), y = Math.floor((rnd(i, 2, 101) * H + (now / 1000) * (rain ? 150 + 60 * v : 11 + 9 * v)) % (H + 8)) - 6;
    const x = Math.floor(rnd(i, 3, 101) * (W + 20) - (rain ? y * 0.1 : Math.sin(now / 1300 + i) * 3));
    if (rain) { g.fillRect(x, y, 1, 3); g.fillRect(x - 1, y + 3, 1, 3); } else { const q = v > 0.6 ? 2 : 1; g.fillRect(x, y, q, q); }
  }
}
