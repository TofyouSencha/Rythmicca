// Gemeinsame Pixelbausteine für den Himmel auf „Heute“ (js/pixelsky.js) und hinter der Insel (js/kulisse.js), nur in der Beta.
//
// Grob gezeichnet, flüssig bewegt:
// - Jedes Bild entsteht in einem kleinen Raster und wird auf ganze Gerätepixel vergrößert.
// - Was über das Bild zieht (Regen, Schnee, Wolken, Sternschnuppen), ist ein fertiges Bild, das CSS verschiebt. Das läuft
//   mit der vollen Bildrate des Geräts und kostet kein Skript.
// - Was an seinem Platz bleibt (Glitzern, Kreise im Wasser, Sterne), wechselt bewusst nur `BEAT` Mal je Sekunde.
import { colors, mix, overcast, toRgb } from './sky.js';

export const BEAT = 8;
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const frac = (v) => v - Math.floor(v);
export const rnd = (a, b, s = 0) => frac(Math.sin(a * 127.1 + b * 311.7 + s * 74.7) * 43758.5453);
// Übergänge entstehen wie in alten Spielen aus wenigen Farben, die sich Bildpunkt für Bildpunkt mischen
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
export const dither = (x, y) => BAYER[(y & 3) * 4 + (x & 3)];

/** Zeichenfläche für die Seite, `cls` = Klasse */
export function canvas(W, H, cls = '') { const c = document.createElement('canvas'); c.width = W; c.height = H; c.className = cls; return c; }

/** Leeres Bild, das sich Punkt für Punkt füllen lässt */
export function sheet(W, H) {
  const c = new OffscreenCanvas(W, H), ctx = c.getContext('2d'), im = ctx.createImageData(W, H), px = new Uint32Array(im.data.buffer);
  return {
    px,
    put(x, y, [r, g, b]) { if (x >= 0 && y >= 0 && x < W && y < H) px[y * W + x] = pack(r, g, b); },
    get(x, y) { const v = px[y * W + x]; return [v & 255, (v >> 8) & 255, (v >> 16) & 255]; },
    done() { ctx.putImageData(im, 0, 0); return c; },
  };
}
export const pack = (r, g, b) => ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
/** Farbverlauf von y0 bis y1 in `n` Stufen */
export function ramp(s, W, y0, y1, stops, n = 12) {
  const at = (t) => { const k = t * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(k)); return mix(stops[i], stops[i + 1], k - i); };
  const table = Array.from({ length: n + 1 }, (_, i) => pack(...at(i / n)));
  for (let y = y0; y < y1; y++) { const t = ((y - y0) / (y1 - y0)) * n; for (let x = 0; x < W; x++) s.px[y * W + x] = table[Math.min(n, Math.floor(t + dither(x, y)))]; }
}

/** Farben und Licht bei diesem Sonnenstand (Grad) und Wetter */
export function mood(sa, wx) {
  const over = wx ? clamp((wx.cover - 0.35) / 0.65, 0, 1) * (wx.kind === 'clouds' ? 0.85 : 1) : 0;
  const dim = { storm: 0.6, rain: 0.8, snow: 0.95 }[wx?.kind] || 0.9, grey = (c, f = over) => toRgb(overcast(`rgb(${c.join(' ')})`, f, dim));
  const red = clamp(1 - Math.abs(sa - 0.5) / 7, 0, 1) ** 0.8, [c0, c1, c2, c3] = colors(sa).map(toRgb), light = clamp((sa + 6) / 12, 0, 1);
  const top = grey(mix(c0, [104, 84, 150], red * 0.35)), mid = grey(mix(mix(c0, c1, 0.6), [232, 118, 128], red * 0.6)), low = grey(mix(c1, [255, 150, 74], red * 0.7));
  const day = mix({ storm: [158, 168, 188], rain: [205, 212, 224], snow: [213, 220, 230], fog: [205, 212, 224] }[wx?.kind] || [250, 251, 254], [255, 178, 152], red * 0.6), cloud = mix(low, day, 0.22 + 0.7 * light);
  return { over, red, grey, top, mid, low, back: grey(c2, over * 0.35), front: grey(c3, over * 0.35), cloud, shade: mix(cloud, mid, 0.3), light, dark: clamp((-sa - 4) / 8, 0, 1) * (1 - 0.95 * over) };
}

// ---------- Himmel, Sonne und Mond ----------
/** Schein in Stufen um einen Punkt */
function glow(s, W, hor, cx, cy, wide, tall, color, most) {
  for (let y = Math.max(0, Math.floor(cy - tall)); y <= Math.min(hor, cy + tall); y++) for (let x = Math.max(0, Math.floor(cx - wide)); x < Math.min(W, cx + wide); x++) {
    const f = 1 - Math.hypot((x - cx) / wide, (y - cy) / tall);
    if (f > 0) { const q = Math.floor(f * 6 + dither(x, y)) / 6; if (q) s.put(x, y, mix(s.get(x, y), color, q * most)); }
  }
}

export const sunColor = (deep) => mix([255, 226, 132], [250, 92, 58], deep);
/** Die Scheibe Punkt für Punkt: ruft `put(i, j, hell)` auf. Beim Mond ist nur der beleuchtete Teil hell. */
export function discDots(d, r, put) {
  const wax = Math.cos(2 * Math.PI * d.p);
  for (let j = -r; j <= r; j++) {
    const w = Math.sqrt((r + 0.4) ** 2 - j * j);
    for (let i = -Math.floor(w); i <= w; i++) { const side = d.south ? -i : i; put(i, j, d.day || (d.p <= 0.5 ? side > wax * w - 0.5 : side < -wax * w + 0.5)); }
  }
}

/** Himmel bis zur Zeile `hor`, mit Schein und Scheibe. `o` = { top, mid, low, red, over, disc, dusk } */
export function skyPic(W, H, hor, o) {
  const s = sheet(W, H), d = o.disc;
  ramp(s, W, 0, hor + 1, [o.top, o.mid, o.low], 16);
  s.px.fill(pack(...o.low), (hor + 1) * W);
  // Schein, wo die Sonne gerade unter- oder aufgeht, und um die Sonne selbst, abends breit über dem Horizont
  if (o.dusk?.a > 0.02) glow(s, W, hor, o.dusk.x, hor, W * 0.42, hor * 0.6, [255, 190, 130], o.dusk.a * 0.6);
  if (d?.day) glow(s, W, hor, d.x, d.y, 24 + 70 * o.red, 20 + 22 * o.red, mix([255, 240, 190], [255, 156, 84], o.red), (0.35 + 0.3 * o.red) * (1 - 0.8 * o.over));
  if (d) {
    const sun = sunColor(d.deep), bright = mix(sun, [255, 255, 240], 0.45 - 0.25 * d.deep);
    discDots(d, d.r, (i, j, lit) => {
      const X = d.x + i, Y = d.y + j;
      if (Y > hor || X < 0 || X >= W || Y < 0) return;
      // Der dunkle Teil des Mondes ist kaum zu sehen, der helle hat ein paar Krater
      s.put(X, Y, d.day ? (i + j < -d.r * 0.5 ? bright : sun) : lit ? (rnd((i + 20) >> 1, (j + 20) >> 1, 31) < 0.17 ? [214, 214, 204] : [244, 242, 228]) : mix(s.get(X, Y), [60, 70, 120], 0.3));
    });
  }
  return s.done();
}

export const starsOf = (W, hor) => Array.from({ length: Math.round((W * hor) / 420) }, (_, i) => ({ x: Math.floor(rnd(i, 1, 21) * W), y: Math.floor(rnd(i, 2, 22) ** 1.3 * (hor - 4)), f: rnd(i, 3, 23) }));
/** Sterne, die hin und wieder blinzeln. `dark` = 0 bis 1, `now` in ms */
export function drawStars(g, stars, d, dark, now) {
  for (const t of stars) {
    if (d && Math.hypot(t.x - d.x, t.y - d.y) < d.r + 2) continue;
    g.fillStyle = `rgba(255,255,255,${(dark * (0.35 + 0.6 * t.f) * (Math.sin(now / 900 + t.f * 40) > 0.75 ? 0.35 : 1)).toFixed(2)})`;
    g.fillRect(t.x, t.y, 1, 1);
  }
}

/** Bewegte Ebene füllen, aber nur, wenn sich `key` geändert hat: Sonst spränge alles. `now` = Uhr der Dauerbewegungen in ms. */
function fill(box, key, now, make) {
  if ((box.key ?? '') === key) return;
  box.key = key; box.tint = null;
  box.style.setProperty('--ph', `${(-now / 1000).toFixed(2)}s`);
  box.replaceChildren(...make());
}

// ---------- Wolken ----------
const shapes = new Map();
/** Umriss einer Wolke: 1 = hell, 2 = Schatten an der Unterseite. In der Mitte groß, an den Seiten klein, unten flach. */
function cloudShape(k, big) {
  const key = `${k},${big}`;
  if (shapes.has(key)) return shapes.get(key);
  const w = Math.round((24 + rnd(k, 1, 42) * 18) * big), h = Math.round((12 + rnd(k, 2, 42) * 6) * big), n = 3 + (k % 2), peak = 0.35 + 0.3 * rnd(k, 3, 42), cells = new Uint8Array(w * h);
  const ps = Array.from({ length: n }, (_, i) => { const t = i / (n - 1), r = h * (0.56 - 0.5 * Math.abs(t - peak) + 0.08 * rnd(i, k, 41)); return [r + t * (w - 2 * r), h - r * 0.8, r]; });
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (ps.some(([cx, cy, r]) => Math.hypot(x + 0.5 - cx, y + 0.5 - cy) < r) || (y > h * 0.6 && x > ps[0][0] && x < ps.at(-1)[0])) cells[y * w + x] = y > h * 0.66 + (dither(x, y) - 0.5) * 3 ? 2 : 1;
  shapes.set(key, { w, h, cells });
  return shapes.get(key);
}
/** `n` Wolken, die über `W` Punkte ziehen. Neu angelegt wird nur, wenn sich Zahl oder Maße ändern. */
export function clouds(box, { W, hor, P, n, now, big = 1 }) {
  box.style.setProperty('--w', `${W * P}px`);
  fill(box, [W, hor, P, n, big].join(), now, () => Array.from({ length: n }, (_, i) => {
    const { w, h } = cloudShape(i, big), c = canvas(w, h, 'p-cloud');
    c.style.cssText = `width:${w * P}px;height:${h * P}px;top:${Math.round(2 + frac(0.33 + i * 0.7549) * hor * 0.42) * P}px;--x:${frac(0.62 + i * 0.618034).toFixed(3)};--t:${(110 + 70 * frac(i * 0.38 + 0.1)).toFixed(0)}s`;
    c.shape = cloudShape(i, big);
    return c;
  }));
}
/** Wolken färben, nur wenn sich die Farbe geändert hat */
export function tintClouds(box, light, shade) {
  const key = `${light}|${shade}`;
  if (box.tint === key) return;
  box.tint = key;
  const ink = [0, pack(...light), pack(...shade)];
  for (const c of box.children) { const g = c.getContext('2d'), im = g.createImageData(c.width, c.height), px = new Uint32Array(im.data.buffer); c.shape.cells.forEach((v, i) => { px[i] = ink[v]; }); g.putImageData(im, 0, 0); }
}

// ---------- Regen und Schnee ----------
/** Zwei Ebenen, die nahtlos von oben nachrücken: Jede enthält sich selbst noch einmal darüber. `thin` lichtet große Bilder aus. */
export function fall(box, { W, H, P, kind, level, now, thin = 1 }) {
  const rain = kind === 'rain' || kind === 'storm', on = (rain || kind === 'snow') && level > 0, key = on ? [W, H, P, kind, level].join() : '';
  const dx = Math.round(H * (kind === 'storm' ? 0.26 : rain ? 0.14 : 0.1)), n = Math.round((W * H) / (rain ? [0, 800, 400, 230] : [0, 1000, 560, 360])[level] / 2 / thin);
  fill(box, key, now, () => (on ? [0, 1] : []).map((k) => {
    const c = canvas(W + dx, H * 2, `p-drops ${rain ? 'rain' : 'snow'}`), g = c.getContext('2d');
    g.fillStyle = rain ? `rgba(206,226,248,${k ? 0.5 : 0.8})` : `rgba(255,255,255,${k ? 0.7 : 0.95})`;
    for (let i = 0; i < n; i++) {
      const x = Math.floor(frac(k * 0.31 + (i + 1) * 0.618034) * (W + dx * 2)) - dx, y = Math.floor(rnd(i, k, 101) * H), len = rain ? (k ? 4 : 7) : 0;
      // Die dritte Kopie füllt oben, was unten hinausragt, sonst bräche der Strich an der Naht ab
      for (const [ox, oy] of [[0, H], [dx, 0], [dx * 2, -H]]) {
        if (rain) for (let j = 0; j < len; j++) g.fillRect(x + ox - Math.round((j * dx) / H), y + oy + j, 1, 1); else { const q = k ? 1 : 2; g.fillRect(x + ox, y + oy, q, q); }
      }
    }
    const speed = rain ? (k ? 150 : 205) : k ? 10 : 15; // Bildpunkte je Sekunde
    c.style.cssText = `width:${(W + dx) * P}px;height:${H * 2 * P}px;top:${-H * P}px;--dx:${-dx * P}px;--h:${H * P}px;--t:${(H / speed).toFixed(2)}s`;
    const sway = document.createElement('div');
    sway.className = `p-sway ${rain ? '' : 'snow'}`;
    sway.append(c);
    return sway;
  }));
}

// ---------- Sternschnuppen ----------
/** Alle ziehen in dieselbe Richtung, wie bei einem echten Strom. Jede hat ihren eigenen Takt. */
export function meteors(box, { W, hor, P, n, now }) {
  fill(box, n ? [W, hor, P, n].join() : '', now, () => Array.from({ length: n }, (_, i) => {
    const len = 14 + Math.round(10 * frac(0.1 + i * 0.5698)), c = canvas(len, len / 2 + 1, 'p-met'), g = c.getContext('2d'), t = 9 + 9 * frac(0.4 + i * 0.4142);
    for (let j = 0; j < len; j++) { g.fillStyle = `rgba(235,242,255,${((1 - j / len) ** 1.3).toFixed(2)})`; g.fillRect(j, (len - j) >> 1, 1, 1); }
    c.style.cssText = `width:${len * P}px;height:${c.height * P}px;left:${Math.round(W * (0.12 + 0.86 * frac(0.37 + i * 0.618034))) * P}px;top:${Math.round(hor * (0.03 + 0.42 * frac(0.2 + i * 0.7549))) * P}px;--l:${len * 2.4 * P}px;--t:${t.toFixed(1)}s;--d:${(t * frac(i * 0.7321)).toFixed(1)}s`;
    return c;
  }));
}
