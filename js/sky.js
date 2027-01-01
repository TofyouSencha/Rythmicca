// <sky-view>: kleiner Himmel mit dem echten Sonnen- oder Mondstand.
// Links Beginn, rechts Ende des Tages bzw. der Nacht; dazwischen wandert die Sonne oder der Mond auf der
// berechneten Bahn. Die Himmelsfarben folgen der Sonnenhöhe (Tag, Dämmerung, Nacht), Wolken, Regen, Schnee und
// Gewitter dem Wetter am eingetragenen Ort (weather.js). Bei Regen bilden sich Pfützen, in denen sich Pflanzen, Sonne
// und Mond spiegeln, und in besonderen Nächten fallen Sternschnuppen (meteors.js).
import { skyAt, sunAlt, moonAlt, position, RISE_ALT } from './astro.js';
import { fmtClock, fmtDur, today } from './time.js';
import { getState } from './store.js';
import { icon } from './ui.js';
import { bed, planted } from './garden.js';
import { weather, refreshWeather } from './weather.js';
import { PREFIX } from './env.js';
import { meteorNight, nightDate } from './meteors.js';

const PAUSE_KEY = `${PREFIX}skyPaused`;
const paused = () => localStorage.getItem(PAUSE_KEY) === '1';
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Sonnenhöhe -> Himmel oben, Himmel am Horizont, Hügel hinten, Hügel vorn
const COLORS = [
  [-18, '#0A0F26', '#1B2348', '#141B36', '#0E142A'],
  [-10, '#121A3E', '#33356A', '#1A2242', '#121830'],
  [-5, '#26336C', '#8A6A93', '#263052', '#1A223C'],
  [-0.8, '#4563A0', '#F0A67E', '#35465A', '#233243'],
  [5, '#5B8DCB', '#F8D3A4', '#3F6459', '#2A473F'],
  [12, '#5C9FDC', '#CFE5F2', '#447262', '#2C5145'],
  [35, '#4692D8', '#BFE1F6', '#4A7D67', '#305A4A'],
];
export const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export function colors(alt) {
  let i = COLORS.findIndex((c) => c[0] > alt);
  if (i === 0) return COLORS[0].slice(1);
  if (i < 0) return COLORS[COLORS.length - 1].slice(1);
  const a = COLORS[i - 1], b = COLORS[i], f = (alt - a[0]) / (b[0] - a[0]);
  return [1, 2, 3, 4].map((k) => {
    const x = rgb(a[k]), y = rgb(b[k]);
    return `rgb(${x.map((v, j) => Math.round(v + (y[j] - v) * f)).join(' ')})`;
  });
}
/** Bei dichter Bewölkung wird der Himmel grauer und dunkler. `f` = 0 (klar) bis 1 (bedeckt) */
export function overcast(color, f, dim) {
  if (!f) return color;
  const c = color[0] === '#' ? rgb(color) : color.match(/\d+/g).map(Number);
  const l = (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) * dim;
  return `rgb(${c.map((v, i) => Math.round(v + (l * [0.95, 0.99, 1.06][i] - v) * f * 0.85)).join(' ')})`;
}
export const mix = (a, b, f) => a.map((v, i) => Math.round(v + (b[i] - v) * f));
const css = (c) => `rgb(${c.join(' ')})`;
const frac = (v) => v - Math.floor(v);
const clock = (ts) => fmtClock(ts + 30_000); // auf die Minute gerundet
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Beleuchteter Teil der Mondscheibe (Radius r), zunehmend = rechts hell */
function moonPath(p, r) {
  const wax = p <= 0.5 ? p : 1 - p;
  const k = Math.cos(2 * Math.PI * wax);
  return `M0 ${-r}A${r} ${r} 0 0 1 0 ${r}A${(Math.abs(k) * r).toFixed(2)} ${r} 0 0 ${k > 0 ? 0 : 1} 0 ${-r}Z`;
}

/** Zeile unter dem Bild: nachts die Mondphase oder wann der Mond heute noch aufgeht, tagsüber nichts (Auf- und Untergang stehen im Bild) */
const skyCap = (s) => (s.day ? '' : s.moonUp ? s.phase.name : s.moonNext && s.moonNext < s.end ? `Mondaufgang ${clock(s.moonNext)}` : '');

/** Ausführlicher Text für Screenreader */
function skyText(s) {
  const dusk = s.sunAlt < -0.833 && s.sunAlt > -6;
  if (s.day) {
    const h = `Sonne ${Math.max(0, Math.round(s.alt))}° über dem Horizont`;
    return s.polar ? `${h} · heute kein Untergang` : `${h} · Untergang in ${fmtDur(Math.max(1, Math.round((s.end - s.ts) / 60_000)))}`;
  }
  const next = s.moonNext ? clock(s.moonNext) : null;
  const moon = s.moonUp
    ? `${s.phase.name}, ${Math.round(s.phase.lit * 100)} % beleuchtet${next ? ` · geht um ${next} unter` : ''}`
    : `Mond unter dem Horizont${next ? ` · geht um ${next} auf` : ''}`;
  return dusk ? `Dämmerung · ${moon}` : moon;
}

// Immer gleiche Sterne (x, y in Anteilen; Radius; Verzögerung)
const STARS = Array.from({ length: 46 }, (_, i) => {
  const r = (n) => { const v = Math.sin((i + 1) * n) * 43758.5453; return v - Math.floor(v); };
  return { x: r(12.9898), y: r(78.233) ** 1.2, r: 0.5 + r(37.719) * 1.0, d: r(93.989) * 6 };
});

// Wolkenfarbe am Tag je Wetter; nachts mischt sie sich mit dem Himmel, bleibt aber deckend
const CLOUD_DAY = { storm: '#98A2B5', rain: '#D5DCE6', snow: '#D5DCE6', fog: '#D5DCE6' };
export const toRgb = (c) => (c[0] === '#' ? rgb(c) : c.match(/\d+/g).map(Number));
const CLOUD = 'M8 22a9 9 0 0 1 2-17.6A13 13 0 0 1 34 3a10 10 0 0 1 14 7 7 7 0 0 1-2 12Z';

// Damit der Zeitraffer beim minütlichen Aktualisieren nicht jedes Mal von vorn läuft. Beim Neuzeichnen wird
// das neue Element angemeldet, bevor das alte abgemeldet ist – deshalb zählt auch "gerade noch eins da".
let lastSeen = -Infinity;
let alive = 0;
let seq = 0;

// Uhr der Dauerbewegungen: Angehalten steht sie, danach geht es an derselben Stelle weiter
let held = paused() ? 0 : null, lag = 0;
const motion = () => held ?? performance.now() - lag;
function hold(on) { if (on) held = motion(); else { lag = performance.now() - held; held = null; } }
const setPhase = (el) => el.style.setProperty('--ph', `${-(motion() / 1000).toFixed(2)}s`);
/** Nur neu zeichnen, was sich geändert hat: Sonst sprängen Wolken und Regen jedes Mal */
function redraw(el, html) { if (el.drawn !== html) { el.drawn = html; setPhase(el); el.innerHTML = html; } }

// ---------- Sternschnuppen ----------
/** Alle kommen aus derselben Richtung (`rx`, `ry`), wie bei einem echten Strom. Jede hat ihren eigenen Takt. */
function meteors(n, W, H, fill, rx = 0.66, ry = -0.5) {
  return Array.from({ length: n }, (_, i) => {
    const x = W * (0.06 + 0.88 * frac(0.37 + i * 0.618034)), y = H * (0.04 + 0.5 * frac(0.2 + i * 0.7549));
    const a = Math.atan2(y - ry * H, x - rx * W) * 180 / Math.PI, len = 26 + 34 * frac(0.1 + i * 0.5698), t = 9 + 9 * frac(0.4 + i * 0.4142);
    return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${a.toFixed(1)})"><path class="s-met" fill="${fill}" d="M0 -1.1L${-len.toFixed(1)} 0L0 1.1A1.1 1.1 0 0 0 0 -1.1Z" style="--l:${(len * 2).toFixed(0)}px;--t:${t.toFixed(1)}s;--d:${(t * frac(i * 0.7321)).toFixed(1)}s"/></g>`;
  }).join('');
}
const TAIL = (id) => `<linearGradient id="${id}"><stop offset="0" stop-color="#CFE0FF" stop-opacity="0"/><stop offset="1" stop-color="#fff"/></linearGradient>`;
/** Dasselbe als Hintergrund für den Hinweis auf „Heute“ */
export const meteorArt = () => `<svg class="met-art${paused() ? ' paused' : ''}" viewBox="0 0 600 150" preserveAspectRatio="xMaxYMin slice" aria-hidden="true" style="--ph:${-(motion() / 1000).toFixed(2)}s">
  <defs>${TAIL('met-art')}</defs>${STARS.map((s) => `<circle cx="${(s.x * 600).toFixed(0)}" cy="${(s.y * 150).toFixed(0)}" r="${s.r.toFixed(2)}" fill="#fff" opacity=".5"/>`).join('')}${meteors(7, 600, 130, 'url(#met-art)', 0.75, -0.8)}</svg>`;

// ---------- Pfützen ----------
const WET_KEY = `${PREFIX}wet`, DRY = 2 * 3_600_000;
/** Wie voll die Pfützen sind (0 bis 1): Sie wachsen, solange es regnet, und trocknen danach in zwei Stunden */
function wetness(rain, level) {
  const now = Date.now();
  let w = null;
  try { w = JSON.parse(localStorage.getItem(WET_KEY)); } catch { /* unlesbar: trocken */ }
  if (w && !(now - w.last >= 0 && now - w.last < DRY)) w = null;
  if (rain) {
    const next = { from: w?.from ?? now, last: now, level };
    if (!w || now - w.last > 60_000 || w.level !== level) localStorage.setItem(WET_KEY, JSON.stringify(next));
    w = next;
  }
  if (!w) return 0;
  const full = clamp(0.55 + 0.1 * w.level + (w.last - w.from) / 3_600_000 * 0.3, 0, 1);
  return Math.ceil(full * (1 - (now - w.last) / DRY) * 20) / 20; // in kleinen Stufen
}
const PUDDLES = [[0.36, 0.2, 0.105], [0.63, 0.32, 0.085], [0.8, 0.44, 0.06]]; // Mitte, Abstand von unten (Anteil des Bodens), halbe Breite
/** Unregelmäßiger, flacher Fleck */
function blob(cx, cy, rx, ry, k) {
  const at = (i) => { const a = (i / 24) * 2 * Math.PI, w = 1 + 0.1 * Math.sin(2 * a + k) + 0.07 * Math.sin(3 * a + k * 2.3); return `${(cx + Math.cos(a) * rx * w).toFixed(1)} ${(cy + Math.sin(a) * ry * w).toFixed(1)}`; };
  return `M${Array.from({ length: 24 }, (_, i) => at(i)).join('L')}Z`;
}
const LOW_SUN = 1.25; // nah am Horizont wirkt die Sonne größer
let wetSeen = -Infinity; // Gerade noch zu sehen? Dann bilden sie sich nicht noch einmal

class SkyView extends HTMLElement {
  connectedCallback() {
    if (!this.svg) this.build();
    this.intro = !alive && performance.now() - lastSeen > 1500 && !still() && !paused() && document.visibilityState === 'visible';
    alive++;
    this.ro = new ResizeObserver(() => this.layout());
    this.ro.observe(this);
    this.timer = setInterval(() => { this.update(); refreshWeather(); }, 20_000);
    this.onWeather = () => this.update();
    addEventListener('rhythmus:weather', this.onWeather);
    this.onSeen = () => { if (document.visibilityState === 'visible') this.update(); }; // nach Stunden im Hintergrund gleich der richtige Stand
    document.addEventListener('visibilitychange', this.onSeen);
    refreshWeather();
  }

  disconnectedCallback() {
    alive--;
    lastSeen = performance.now();
    clearInterval(this.timer);
    removeEventListener('rhythmus:weather', this.onWeather);
    document.removeEventListener('visibilitychange', this.onSeen);
    this.playing = false;
    cancelAnimationFrame(this.raf);
    clearTimeout(this.endT);
    this.ro?.disconnect();
  }

  build() {
    // Dauerbewegungen laufen nach jedem Neuzeichnen der Seite an derselben Stelle weiter
    setPhase(this);
    const id = `sky${++seq}`;
    this.innerHTML = `
      <svg role="img" focusable="false">
        <defs>
          <linearGradient id="${id}-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0"/><stop offset=".62"/><stop offset="1"/></linearGradient>
          <linearGradient id="${id}-beam" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#FFD9A0" stop-opacity=".55"/><stop offset="1" stop-color="#FFC08A" stop-opacity="0"/></linearGradient>
          ${TAIL(`${id}-tail`)}
          <radialGradient id="${id}-glow"><stop offset="0" stop-color="#FFE9B8" stop-opacity=".95"/><stop offset=".35" stop-color="#FFC98A" stop-opacity=".45"/><stop offset="1" stop-color="#FFB27A" stop-opacity="0"/></radialGradient>
          <radialGradient id="${id}-halo"><stop offset="0" stop-color="#DDE4FF" stop-opacity=".5"/><stop offset="1" stop-color="#BFC9FF" stop-opacity="0"/></radialGradient>
        </defs>
        <rect class="s-sky" fill="url(#${id}-g)"/>
        <g class="s-stars">${STARS.map((s) => `<circle r="${s.r.toFixed(2)}" style="--d:${s.d.toFixed(1)}s"/>`).join('')}</g>
        <g class="s-meteors"></g>
        <g class="s-beams">${[-64, -38, -14, 12, 36, 62].map((a, i) => `<path d="M0 0L${-9 - (i % 3) * 4} -100H${9 + (i % 3) * 4}Z" fill="url(#${id}-beam)" transform="rotate(${a})"/>`).join('')}</g>
        <ellipse class="s-dusk" fill="url(#${id}-glow)"/>
        <g class="s-sun"><g class="s-shine"><circle class="s-sunglow" fill="url(#${id}-glow)"/><g class="s-rays"></g></g><circle class="s-disc"/></g>
        <g class="s-moon"><g class="s-shine"><circle class="s-halo" fill="url(#${id}-halo)"/></g><circle class="s-mdark"/><path class="s-mlit"/></g>
        <rect class="s-flash"/><path class="s-bolt"/>
        <g class="s-clouds"></g>
        <mask id="${id}-m"><rect class="s-mask" fill="#fff"/><circle class="s-cut" fill="#000"/></mask>
        <g class="s-path" mask="url(#${id}-m)"><path class="s-arc"/><path class="s-arc done"/></g>
        <path class="s-hill back"/><path class="s-hill front"/>
      </svg>
      <svg class="s-wet" aria-hidden="true">
        <defs>
          <linearGradient id="${id}-w" x1="0" y1="0" x2="0" y2="1"><stop offset="0"/><stop offset="1"/></linearGradient>
          <clipPath id="${id}-c"><path class="w-shape"/></clipPath>
        </defs>
        <path class="w-edge"/>
        <g clip-path="url(#${id}-c)">
          <path class="w-shape" fill="url(#${id}-w)"/>
          <g class="w-body"><ellipse class="w-glow" fill="url(#${id}-glow)"/><g class="w-disc"></g></g>
          <g class="w-plants"></g>
        </g>
        <g class="w-rings"></g>
      </svg>
      ${bed(planted([today()]), matchMedia('(min-width: 1560px)').matches ? 2 : 1.5)}
      <svg class="s-fall" aria-hidden="true"></svg>
      <span class="s-lbl from"></span><span class="s-lbl to"></span>
      <button type="button" class="s-pause"></button>`;
    this.svg = this.firstElementChild;
    this.gid = id;
    this.el = (c) => this.querySelector(c);
    const btn = this.el('.s-pause');
    const show = () => {
      this.classList.toggle('paused', paused());
      btn.innerHTML = icon(paused() ? 'play' : 'pause', 14);
      btn.setAttribute('aria-label', paused() ? 'Himmelsanimation starten' : 'Himmelsanimation anhalten');
      btn.title = btn.getAttribute('aria-label');
    };
    btn.addEventListener('click', () => { localStorage.setItem(PAUSE_KEY, paused() ? '0' : '1'); hold(paused()); show(); });
    show();
  }

  /** Feste Teile an die aktuelle Größe anpassen */
  layout() {
    const W = this.clientWidth, H = this.clientHeight;
    if (!W || !H) return;
    const ground = clamp(H * 0.28, 52, 84);
    Object.assign(this, { W, H, yH: H - ground, r: clamp(H * 0.075, 12, 20), pad: 26 });
    const { yH, r } = this;
    this.svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    this.style.setProperty('--w', `${W}px`);
    const set = (sel, o) => { for (const [k, v] of Object.entries(o)) this.el(sel).setAttribute(k, v); };
    set('.s-sky', { width: W, height: H });
    this.querySelectorAll('.s-stars circle').forEach((c, i) => { c.setAttribute('cx', STARS[i].x * W); c.setAttribute('cy', 6 + STARS[i].y * (yH - 12)); });
    set('.s-hill.back', { d: `M0 ${yH + 3}C${W * 0.2} ${yH - 9} ${W * 0.34} ${yH + 7} ${W * 0.52} ${yH + 1}S${W * 0.84} ${yH - 8} ${W} ${yH + 3}V${H}H0Z` });
    set('.s-hill.front', { d: `M0 ${yH + ground * 0.42}C${W * 0.25} ${yH + ground * 0.14} ${W * 0.45} ${yH + ground * 0.5} ${W * 0.66} ${yH + ground * 0.32}S${W * 0.9} ${yH + ground * 0.2} ${W} ${yH + ground * 0.3}V${H}H0Z` });
    // Blumen stehen auf dem vorderen Hügel, am Rand etwas höher, damit die Uhrzeiten frei bleiben
    for (const f of this.querySelectorAll('.fl')) {
      const x = f.style.getPropertyValue('--x') * W;
      f.style.setProperty('--lo', `${x < 88 || x > W - 88 ? 25 : 5}px`);
      f.style.setProperty('--hi', `${Math.round(ground * 0.56)}px`);
    }
    set('.s-disc', { r });
    set('.s-sunglow', { r: r * 3.4 });
    set('.s-halo', { r: r * 2.8 });
    this.el('.s-rays').innerHTML = Array.from({ length: 8 }, (_, i) => `<path d="M0 ${-r * 1.38}V${-r * 1.72}" transform="rotate(${i * 45})"/>`).join('');
    set('.s-beams', { 'data-s': (yH * 0.95) / 100 });
    set('.s-mdark', { r });
    set('.s-flash', { width: W, height: H });
    set('.s-mask', { width: W, height: H });
    this.el('.s-fall').setAttribute('viewBox', `0 0 ${W} ${H}`);
    this.update();
  }

  /** Wolken, Regen, Schnee und Blitz passend zum Wetter. Ohne Wetter ziehen zwei Schönwetterwolken. */
  buildWeather() {
    const { W, H, yH } = this, w = this.wx = weather();
    const kind = w?.kind || 'none', cover = w ? w.cover : 0;
    this.dataset.wx = kind;
    this.over = w ? clamp((cover - 0.35) / 0.65, 0, 1) * (kind === 'clouds' ? 0.85 : 1) : 0;
    const n = w ? Math.round(cover * clamp(W / (34 - 12 * this.over), 8, 18)) : 2;
    redraw(this.el('.s-clouds'), Array.from({ length: n }, (_, i) => {
      const x = frac(0.62 + i * 0.618034), big = 0.7 + 0.5 * frac(0.6 + i * 0.5698) + 0.7 * this.over;
      const y = H * (0.02 + 0.34 * frac(0.33 + i * 0.7549)) + (w ? 0 : 8);
      const t = 110 + 70 * frac(i * 0.38 + 0.1);
      return `<g class="s-cloud" style="--x:${x.toFixed(3)};--y:${y.toFixed(1)}px;--t:${t.toFixed(0)}s"><path d="${CLOUD}" transform="scale(${big.toFixed(2)})"/></g>`;
    }).join(''));

    // Regen und Schnee: zwei Ebenen, die nahtlos von oben nachrücken. Jede Ebene enthält sich selbst noch einmal darüber.
    const fall = this.el('.s-fall');
    const rain = kind === 'rain' || kind === 'storm', snow = kind === 'snow';
    const dx = Math.round(H * (kind === 'storm' ? 0.24 : rain ? 0.12 : 0.1));
    const count = Math.round((rain ? [0, 13, 26, 46] : [0, 12, 24, 42])[w?.level || 0] * (W / 260));
    fall.style.setProperty('--h', `${H}px`); fall.style.setProperty('--dx', `${-dx}px`);
    redraw(fall, rain || snow ? [0, 1].map((k) => {
      const len = rain ? (k ? 9 : 14) : 0;
      const d = Array.from({ length: count }, (_, i) => {
        const x = frac(k * 0.31 + (i + 1) * 0.618034) * (W + dx), y = frac(k * 0.47 + Math.sin((i + 1) * (k + 12.9)) * 4375.85) * H;
        return `M${x.toFixed(1)} ${y.toFixed(1)}${rain ? `l${(-dx * len / H).toFixed(1)} ${len}` : 'h.01'}`;
      }).join('');
      const speed = rain ? (k ? 250 : 340) : (k ? 17 : 26); // Pixel je Sekunde
      return `<g class="s-sway"><g class="s-drops ${rain ? 'rain' : 'snow'} k${k}" style="--t:${(H / speed).toFixed(2)}s"><path d="${d}"/><path d="${d}" transform="translate(${dx} ${-H})"/></g></g>`;
    }).join('') : '');

    this.buildWet(rain, w?.level || 1);

    const bx = W * 0.7, by = H * 0.24, u = (yH - by) / 10;
    this.el('.s-bolt').setAttribute('d', kind === 'storm' ? `M${bx} ${by}l${-2.2 * u} ${4.6 * u}h${2 * u}l${-2.6 * u} ${4.8 * u}l${5 * u} ${-6.2 * u}h${-2.1 * u}l${2 * u} ${-3.2 * u}Z` : '');
  }

  /** Pfützen auf dem vorderen Hügel, darin die Pflanzen dahinter auf dem Kopf */
  buildWet(rain, level) {
    const { W, H, yH } = this, wet = this.wet = wetness(rain, level), box = this.el('.s-wet'), ground = H - yH;
    box.style.display = wet ? '' : 'none';
    if (!wet) return;
    if (performance.now() - wetSeen > 1500 && !still() && !paused()) { box.classList.add('form'); setTimeout(() => box.classList.remove('form'), 6000); }
    wetSeen = performance.now();
    box.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const size = 0.35 + 0.65 * wet, n = wet > 0.3 ? 3 : 2;
    const plants = [...this.querySelectorAll('.fl')].map((f) => {
      const v = (name) => parseFloat(f.style.getPropertyValue(name)), s = v('--s'), lo = v('--lo');
      return { s, cx: s * 0.4 + v('--x') * (W - s * 0.8), base: H - (lo + v('--y') * (v('--hi') - lo)), src: f.querySelector('img')?.getAttribute('src') };
    }).filter((f) => f.src);
    // Am liebsten liegt eine Pfütze direkt vor einer Pflanze: Dann ist ihr Spiegelbild gut zu sehen
    const taken = new Set();
    this.puddles = PUDDLES.slice(0, n).map(([px, b, w], k) => {
      const rx = clamp(w * W, 22, 62) * size, ry = clamp(ground * 0.17, 8.5, 14) * size * (1 - k * 0.1);
      const f = plants.filter((q) => !taken.has(q) && Math.abs(q.cx - px * W) < W * 0.13 && q.cx > 64 && q.cx < W - 64 && H - q.base > ry * 1.75)
        .sort((q, z) => Math.abs(q.cx - px * W) - Math.abs(z.cx - px * W))[0];
      if (f) taken.add(f);
      return { x: f ? f.cx : px * W, y: f ? f.base + ry * 0.72 : Math.min(H - b * ground, H - ry - 4), rx, ry, k };
    });
    const d = this.puddles.map((p) => blob(p.x, p.y, p.rx, p.ry, p.k * 1.9)).join('');
    for (const el of box.querySelectorAll('.w-shape, .w-edge')) el.setAttribute('d', d);
    // Gespiegelt wird an der Stelle, an der die Pflanze steht, flach gedrückt wie von schräg oben gesehen
    redraw(this.el('.w-plants'), plants.sort((q, z) => q.base - z.base).map((f) => {
      const h = clamp((this.puddles[0].ry * 2.3) / f.s, 0.35, 0.75), near = this.puddles.some((p) => Math.abs(p.x - f.cx) < p.rx * 1.2 + f.s / 2 && f.base < p.y + p.ry && f.base + f.s * h > p.y - p.ry);
      return near ? `<image href="${f.src}" x="${(f.cx - f.s / 2).toFixed(1)}" y="0" width="${f.s}" height="${f.s}" transform="matrix(1 0 0 ${(-h).toFixed(3)} 0 ${(f.base + f.s * h - 1).toFixed(1)})"/>` : '';
    }).join(''));
    // Tropfen ziehen Kreise, solange es regnet
    redraw(this.el('.w-rings'), rain ? this.puddles.flatMap((p) => Array.from({ length: Math.max(1, level) }, (_, i) => {
      const x = p.x + p.rx * 1.2 * (frac(0.21 + (i + p.k * 2) * 0.618) - 0.5), y = p.y + p.ry * 0.9 * (frac(0.7 + (i + p.k) * 0.755) - 0.5);
      return `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${(p.rx * 0.26).toFixed(1)}" ry="${(p.ry * 0.36).toFixed(1)}" style="--t:${(1.3 + 0.9 * frac(i * 0.38 + p.k * 0.27)).toFixed(2)}s;--d:${(frac(i * 0.53 + p.k * 0.31) * 2).toFixed(2)}s"/>`;
    })).join('') : '');
  }

  update() {
    if (!this.W) return;
    this.buildWeather(); // auch, wenn das zuletzt geholte inzwischen zu alt ist
    this.pos = position(getState().settings.place);
    const s = this.s = skyAt(Date.now(), this.pos);
    const { W, yH, r, pad } = this;

    // Bahn: je höher Sonne oder Mond heute steigen, desto höher der Bogen
    const top = Math.max(...s.pts);
    const use = (yH - r * 2 - 8) * (0.6 + 0.4 * clamp(top / 62, 0, 1));
    const k = use / Math.max(top, 12);
    // Genau beim Auf- und Untergang steckt die Scheibe ganz hinter dem Hügel, wenige Grad höher steht sie frei
    const sink = Math.max(0, r * LOW_SUN + 4 + RISE_ALT * k);
    this.y = (alt) => yH - Math.max(alt, -90) * k;
    this.discY = (alt) => this.y(alt) + sink * (1 - clamp((alt - RISE_ALT) / 3, 0, 1)) ** 2;
    this.x = (t) => pad + clamp(t, 0, 1) * (W - 2 * pad);
    const d = s.pts.map((a, i) => `${i ? 'L' : 'M'}${this.x(i / (s.pts.length - 1)).toFixed(1)} ${Math.min(this.y(a), this.H + 20).toFixed(1)}`).join('');
    this.el('.s-arc').setAttribute('d', d);

    // Beschriftung
    const [a, b] = s.day ? ['↑', '↓'] : ['↓', '↑'];
    this.el('.from').textContent = s.polar ? '' : `${a} ${clock(s.start)}`;
    this.el('.to').textContent = s.polar ? '' : `${b} ${clock(s.end)}`;
    const word = (up) => (up ? 'Sonnenaufgang' : 'Sonnenuntergang');
    this.el('.from').title = word(s.day); this.el('.to').title = word(!s.day);
    const text = skyText(s);
    this.svg.setAttribute('aria-label', `${text}${s.polar ? '' : `. ${word(s.day)} ${clock(s.start)}, ${word(!s.day)} ${clock(s.end)}`}`);
    const cap = this.closest('.card')?.querySelector('.sky-cap:not(.wx-cap)');
    if (cap) { cap.textContent = skyCap(s); cap.hidden = !cap.textContent; }
    const wx = this.closest('.card')?.querySelector('.wx-cap'), w = this.wx;
    const now = w ? `${w.text}, ${String(Math.round(w.temp)).replace("-", "−")} °C` : '';
    if (wx) {
      const { weather: on, place } = getState().settings;
      wx.innerHTML = w ? `${now} · Wetter von <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>`
        : on !== false && !place ? '<a href="#/einstellungen">Ort wählen</a> für das Wetter' : '';
      wx.hidden = !wx.innerHTML;
    }
    if (now) this.svg.setAttribute('aria-label', `${this.svg.getAttribute('aria-label')}. Wetter: ${now}`);

    // Sternschnuppen nur in besonderen Nächten, je nach Stärke mehr oder weniger
    const m = meteorNight(nightDate(s.ts, this.pos), this.pos);
    redraw(this.el('.s-meteors'), m ? meteors(clamp(Math.round(m.rate / 10), 4, 9), W, yH, `url(#${this.gid}-tail)`) : '');

    // Mondphase (auf der Südhalbkugel spiegelverkehrt)
    const flip = (s.phase.p > 0.5) !== (this.pos.lat < 0) ? 'scale(-1 1)' : '';
    const lit = this.el('.s-mlit');
    lit.setAttribute('d', moonPath(s.phase.p, r)); lit.setAttribute('transform', flip);
    redraw(this.el('.w-disc'), s.day ? `<circle r="${r}"/>` : `<path d="${moonPath(s.phase.p, r)}" transform="${flip}"/>`);

    if (this.intro) { this.intro = false; this.play(); } else if (!this.playing) this.paint(s.ts);
  }

  /** Beim Öffnen im Zeitraffer vom Beginn des Tages bzw. der Nacht bis jetzt */
  play() {
    const t0 = performance.now();
    const dur = 900 + 1100 * this.s.t;
    this.playing = true;
    const step = (now) => {
      const f = clamp((now - t0) / dur, 0, 1);
      const e = 1 - (1 - f) ** 3;
      this.paint(this.s.start + (this.s.ts - this.s.start) * e);
      if (f < 1) this.raf = requestAnimationFrame(step); else this.playing = false;
    };
    // Lässt der Browser Bilder aus (z. B. Fenster verdeckt), trotzdem beim echten Stand ankommen
    this.endT = setTimeout(() => { cancelAnimationFrame(this.raf); this.playing = false; this.paint(this.s.ts); }, dur + 300);
    this.paint(this.s.start);
    this.raf = requestAnimationFrame(step);
  }

  paint(ts) {
    const { s, H, yH, r } = this;
    const t = (ts - s.start) / (s.end - s.start);
    const sa = sunAlt(ts, this.pos);
    const over = this.over || 0, dim = { storm: 0.6, rain: 0.8, snow: 0.95 }[this.wx?.kind] || 0.9;
    // Morgen- und Abendrot: am stärksten, wenn die Sonne am Horizont steht. Oben violett, darunter rosa, unten orange.
    const red = clamp(1 - Math.abs(sa - 0.5) / 7, 0, 1) ** 0.8;
    const [c0, c1, c2, c3] = colors(sa).map(toRgb), c05 = mix(c0, c1, 0.6);
    const grey = (c, f) => overcast(css(c), f, dim);
    const top = grey(mix(c0, [104, 84, 150], red * 0.35), over), low = grey(mix(c1, [255, 150, 74], red * 0.7), over);
    const mid = grey(mix(c05, [232, 118, 128], red * 0.6), over), back = grey(c2, over * 0.35), front = grey(c3, over * 0.35);
    const stops = this.svg.querySelectorAll('linearGradient stop');
    [top, mid, low].forEach((c, i) => stops[i].setAttribute('stop-color', c));
    this.el('linearGradient').setAttribute('y2', (yH / H).toFixed(3));
    this.el('.s-hill.back').setAttribute('fill', back);
    this.el('.s-hill.front').setAttribute('fill', front);
    const dark = clamp((-sa - 4) / 8, 0, 1);
    this.el('.bed').style.filter = dark ? `brightness(${(1 - 0.22 * dark).toFixed(2)})` : ''; // nachts etwas gedämpft
    for (const c of ['.s-stars', '.s-meteors']) Object.assign(this.el(c).style, { opacity: dark * (1 - 0.95 * over), display: dark ? '' : 'none' }); // am Tag nicht unsichtbar weiterfunkeln
    const light = clamp((sa + 4) / 10, 0, 1);
    // Deckende Wolken: am Tag hell, nachts dem Himmel angeglichen, damit sie nicht leuchten
    const cd = mix(rgb(CLOUD_DAY[this.wx?.kind] || '#F6F8FB'), [255, 176, 150], red * 0.6 * (1 - 0.8 * over)), sky = toRgb(low), f = 0.24 + 0.7 * light;
    this.el('.s-clouds').style.setProperty('--cloud', `rgb(${sky.map((v, i) => Math.round(v + (cd[i] - v) * f)).join(' ')})`);
    this.el('.s-fall').style.opacity = 0.5 + 0.5 * light;

    // Dämmerungsschein dort, wo die Sonne gerade unter- oder aufgeht
    const g = this.el('.s-dusk');
    const gx = s.day ? this.x(t) : ts - s.start < s.end - ts ? this.x(0) : this.x(1);
    g.setAttribute('cx', gx); g.setAttribute('cy', yH);
    g.setAttribute('rx', this.W * 0.5); g.setAttribute('ry', yH * 0.62);
    const beams = this.el('.s-beams');
    beams.setAttribute('transform', `translate(${gx.toFixed(1)} ${yH + 4}) scale(${beams.dataset.s})`);
    beams.style.opacity = (0.75 * red * (1 - over)).toFixed(2);
    g.style.opacity = 0.85 * clamp(1 - Math.abs(sa + 1) / 8, 0, 1) * (1 - 0.75 * over);

    const alt = (s.day ? sunAlt : moonAlt)(ts, this.pos);
    const x = this.x(t), y = Math.min(this.discY(alt), H + 40);
    const up = s.day || alt >= RISE_ALT; // unter dem Horizont ist nichts zu sehen
    const sun = this.el('.s-sun'), moon = this.el('.s-moon'), disc = s.day ? sun : moon;
    sun.style.display = s.day ? '' : 'none';
    moon.style.display = s.day || !up ? 'none' : '';
    disc.querySelector('.s-shine').style.opacity = clamp((alt - RISE_ALT) / 3, 0, 1).toFixed(2);
    // Tief stehend ist die Sonne größer und rot
    const deep = s.day ? clamp(1 - (alt - RISE_ALT) / 9, 0, 1) : 0;
    disc.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${(1 + (LOW_SUN - 1) * deep).toFixed(3)})`);
    const sunCol = css(mix([255, 223, 126], [255, 122, 66], deep));
    this.el('.s-disc').style.fill = sunCol;
    // Der dunkle Teil des Mondes: nachts leicht aufgehellt, in der Dämmerung so hell wie der Himmel dahinter
    const hi = toRgb(top), h = clamp(y / yH, 0, 1), night = [44, 53, 102];
    this.el('.s-mdark').setAttribute('fill', `rgb(${sky.map((v, i) => { const c = hi[i] + (v - hi[i]) * h; return Math.round(c + (night[i] - c) * dark); }).join(' ')})`);
    // Die Bahn liegt über allem, lässt aber die Scheibe selbst frei
    const cut = this.el('.s-cut');
    cut.setAttribute('cx', x.toFixed(1)); cut.setAttribute('cy', y.toFixed(1)); cut.setAttribute('r', s.day || up ? r * (1 + (LOW_SUN - 1) * deep) + 3 : 0);
    if (this.wet) this.mirror({ x, alt, up, top, low, light, dark, sunCol });
    // Schon zurückgelegter Teil der Bahn
    const n = s.pts.length - 1;
    const past = s.pts.slice(0, Math.floor(t * n) + 1).map((a, i) => `${this.x(i / n).toFixed(1)} ${Math.min(this.y(a), H + 20).toFixed(1)}`);
    this.el('.s-arc.done').setAttribute('d', `M${[...past, `${x.toFixed(1)} ${Math.min(this.y(alt), H + 20).toFixed(1)}`].join('L')}`);
    this.svg.dataset.body = s.day ? 'sun' : up ? 'moon' : 'hidden';
  }

  /** Himmel, Sonne und Mond in den Pfützen: Je höher sie stehen, desto weiter vorn erscheinen sie im Wasser */
  mirror({ x, alt, up, top, low, light, dark, sunCol }) {
    const stops = this.el('.s-wet').querySelectorAll('linearGradient stop'), sky = toRgb(low), hi = toRgb(top);
    stops[0].setAttribute('stop-color', css(mix(sky, [20, 30, 50], 0.12))); stops[1].setAttribute('stop-color', css(mix(hi, sky, 0.25)));
    this.el('.w-edge').style.stroke = css(mix([8, 14, 24], sky, 0.25 + 0.2 * light));
    this.el('.w-plants').style.filter = dark ? `brightness(${(1 - 0.3 * dark).toFixed(2)})` : '';
    const p = this.puddles.reduce((a, b) => (Math.abs(b.x - x) - b.rx < Math.abs(a.x - x) - a.rx ? b : a)), near = clamp(1 - (Math.abs(p.x - x) - p.rx) / (this.W * 0.14), 0, 1);
    const body = this.el('.w-body'), y = p.y + p.ry * (clamp(alt / 50, 0, 1) - 0.4), day = this.s.day;
    body.style.display = up && near ? '' : 'none';
    body.style.opacity = near.toFixed(2);
    body.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
    const glow = this.el('.w-glow');
    glow.setAttribute('fill', `url(#${this.gid}-${day ? 'glow' : 'halo'})`);
    glow.setAttribute('rx', this.r * 3.2); glow.setAttribute('ry', this.r);
    const disc = this.el('.w-disc');
    disc.setAttribute('transform', `scale(1 ${(-(p.ry * 0.62) / this.r).toFixed(3)})`);
    disc.style.fill = day ? sunCol : '#F3F1E2';
  }
}
customElements.define('sky-view', SkyView);
