// Pfützen im Himmelsbild (js/sky.js). Sie liegen immer an denselben Stellen und behalten ihre Form, nur die Größe folgt dem
// Regen. Gespiegelt wird wie in echtem Wasser: gleich groß und unverzerrt, auf den Kopf gestellt am Fuß der Pflanze.
import { PREFIX } from './env.js';

const KEY = `${PREFIX}wet`, DRY = 2 * 3_600_000;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const frac = (v) => v - Math.floor(v);
const n1 = (v) => v.toFixed(1);

/** Wie voll die Pfützen sind (0 bis 1): Sie wachsen, solange es regnet, und trocknen danach in zwei Stunden */
export function wetness(rain, level) {
  const now = Date.now();
  let w = null;
  try { w = JSON.parse(localStorage.getItem(KEY)); } catch { /* unlesbar: trocken */ }
  if (w && !(now - w.last >= 0 && now - w.last < DRY)) w = null;
  if (rain) {
    const next = { from: w?.from ?? now, last: now, level };
    if (!w || now - w.last > 60_000 || w.level !== level) localStorage.setItem(KEY, JSON.stringify(next));
    w = next;
  }
  if (!w) return 0;
  const full = clamp(0.55 + 0.1 * w.level + (w.last - w.from) / 3_600_000 * 0.3, 0, 1);
  return Math.ceil(full * (1 - (now - w.last) / DRY) * 20) / 20; // in kleinen Stufen
}

// Mitte, Abstand von unten (Anteil des Bodens), halbe Breite (Anteil des Bildes), Umriss im Uhrzeigersinn ab links
// (-1 bis 1), Spritzer daneben (Mitte und Radius). Die Umrisse sind von Hand gesetzt: bauchig und ungleichmäßig.
const SPOTS = [
  { x: 0.43, b: 0.25, w: 0.17, edge: [[-1, 0.02], [-0.86, -0.5], [-0.52, -0.56], [-0.3, -0.95], [0.16, -1], [0.38, -0.62], [0.74, -0.66], [1, -0.12], [0.8, 0.4], [0.46, 0.46], [0.26, 0.92], [-0.24, 1], [-0.46, 0.62], [-0.84, 0.58]], drops: [[1.08, 0.72, 0.09], [-1.1, -0.72, 0.06]] },
  { x: 0.72, b: 0.5, w: 0.115, edge: [[-1, -0.1], [-0.74, -0.74], [-0.28, -0.6], [0.06, -1], [0.56, -0.86], [0.7, -0.4], [1, -0.1], [0.86, 0.48], [0.42, 0.52], [0.16, 1], [-0.34, 0.86], [-0.5, 0.46], [-0.88, 0.44]], drops: [[-1.16, 0.62, 0.1]] },
  { x: 0.2, b: 0.53, w: 0.08, edge: [[-1, 0.16], [-0.8, -0.5], [-0.3, -0.56], [0, -1], [0.5, -0.8], [0.64, -0.3], [1, 0.1], [0.68, 0.72], [0.12, 0.64], [-0.2, 1], [-0.7, 0.78]], drops: [[1.18, -0.5, 0.11]] },
];

/** Weiche Linie durch alle Punkte (Catmull-Rom als Bézierkurven) */
function smooth(pts, closed) {
  const n = pts.length, at = (i) => (closed ? pts[(i + n) % n] : pts[clamp(i, 0, n - 1)]);
  let d = `M${pts[0].map(n1).join(' ')}`;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    d += `C${n1(b[0] + (c[0] - a[0]) / 6)} ${n1(b[1] + (c[1] - a[1]) / 6)} ${n1(c[0] - (e[0] - b[0]) / 6)} ${n1(c[1] - (e[1] - b[1]) / 6)} ${n1(c[0])} ${n1(c[1])}`;
  }
  return closed ? `${d}Z` : d;
}

/** Lage und Umriss der Pfützen für diese Bildgröße und Nässe */
export function puddlesAt({ W, H, yH }, wet) {
  const ground = H - yH, size = 0.4 + 0.6 * wet;
  return SPOTS.slice(0, wet > 0.3 ? 3 : 2).map((s, k) => {
    const rx = clamp(s.w * W, 20, 84) * size, ry = clamp(ground * (k ? 0.14 : 0.21), 7, 18) * size;
    const x = s.x * W, y = H - Math.max(s.b * ground, clamp(ground * 0.21, 7, 18) + 3);
    const put = (f) => ([u, v]) => [x + u * rx * f, y + v * ry * f];
    const drops = s.drops.map(([u, v, r]) => { const [cx, cy] = put(1)([u, v]), a = r * rx, b = a * 0.5; return `M${n1(cx - a)} ${n1(cy)}a${n1(a)} ${n1(b)} 0 1 1 ${n1(2 * a)} 0a${n1(a)} ${n1(b)} 0 1 1 ${n1(-2 * a)} 0Z`; }).join('');
    return { x, y, rx, ry, k, d: smooth(s.edge.map(put(1)), true) + drops, shine: smooth(s.edge.slice(1, 5).map(put(0.74)), false), glint: smooth(s.edge.slice(-6, -3).map(put(0.76)), false) };
  });
}

/** `plants` = [{ x, base, size, src }]: Was hinter der Pfütze steht und hoch genug ist, spiegelt sich darin */
export function puddlesHtml(puddles, plants, level, id) {
  return puddles.map((p) => {
    const seen = plants.filter((f) => Math.abs(p.x - f.x) < p.rx * 1.1 + f.size / 2 && f.base < p.y + p.ry && f.base + f.size > p.y - p.ry).sort((a, b) => a.base - b.base);
    const wave = (u, v, l) => `M${n1(p.x + u * p.rx)} ${n1(p.y + v * p.ry)}q${n1(l * p.rx / 2)} ${n1(p.ry * 0.14)} ${n1(l * p.rx)} 0`;
    return `<g class="puddle">
      <clipPath id="${id}-p${p.k}"><path d="${p.d}"/></clipPath>
      <path class="w-mud" d="${p.d}"/>
      <g clip-path="url(#${id}-p${p.k})">
        <path class="w-water" d="${p.d}" fill="url(#${id}-w)"/>
        <g class="w-body"><circle class="w-glow"/><path class="w-disc"/></g>
        <g class="w-plants">${seen.map((f) => `<image href="${f.src}" x="${n1(f.x - f.size / 2)}" y="${n1(f.base - f.size)}" width="${f.size}" height="${f.size}" transform="matrix(1 0 0 -1 0 ${n1(2 * f.base)})"/>`).join('')}</g>
        <path class="w-waves" d="${wave(-0.5, 0.3, 0.42)}${wave(0.16, -0.06, 0.5)}"/>
        <path class="w-lip" d="${p.d}"/>
      </g>
      <path class="w-shine" d="${p.shine}"/><path class="w-shine low" d="${p.glint}"/>
      <g class="w-rings">${Array.from({ length: level }, (_, i) => {
    // Tropfen ziehen Kreise, solange es regnet
    const x = p.x + p.rx * 1.1 * (frac(0.21 + (i + p.k * 2) * 0.618) - 0.5), y = p.y + p.ry * 0.9 * (frac(0.7 + (i + p.k) * 0.755) - 0.5), r = clamp(p.rx * 0.22, 5, 14);
    return `<ellipse cx="${n1(x)}" cy="${n1(y)}" rx="${n1(r)}" ry="${n1(r * 0.4)}" style="--t:${(1.3 + 0.9 * frac(i * 0.38 + p.k * 0.27)).toFixed(2)}s;--d:${(frac(i * 0.53 + p.k * 0.31) * 2).toFixed(2)}s"/>`;
  }).join('')}</g></g>`;
  }).join('');
}
