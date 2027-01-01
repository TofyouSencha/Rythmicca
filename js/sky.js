// <sky-view>: kleiner Himmel mit dem echten Sonnen- oder Mondstand.
// Links Beginn, rechts Ende des Tages bzw. der Nacht; dazwischen wandert die Sonne oder der Mond auf der
// berechneten Bahn. Die Himmelsfarben folgen der Sonnenhöhe (Tag, Dämmerung, Nacht), Wolken, Regen, Schnee und
// Gewitter dem Wetter am eingetragenen Ort (weather.js). Bei Regen bilden sich Pfützen, in denen sich Pflanzen, Sonne
// und Mond spiegeln (puddles.js), und in besonderen Nächten fallen Sternschnuppen (meteors.js).
//
// So bleibt das Bild ruhig:
// - `update` läuft alle 20 Sekunden und bei jedem neuen Wetter. Es schreibt nur über `put` und `redraw`, also nur, was sich
//   geändert hat. Ohne Änderung bleibt das Bild unberührt (geprüft in tests/browser/regen.mjs).
// - Dauerbewegungen sind CSS-Animationen an einer gemeinsamen Uhr (`motion`), sie laufen nach jedem Neuzeichnen weiter.
// - Einmalige Bewegungen hängen nie an der Uhrzeit, sondern an einem echten Wechsel: der Zeitraffer am Öffnen, das
//   Entstehen der Pfützen daran, dass es eben noch trocken war.
import { skyAt, sunAlt, moonAlt, position, RISE_ALT } from './astro.js';
import { fmtClock, fmtDur, today } from './time.js';
import { getState } from './store.js';
import { icon } from './ui.js';
import { bed, planted } from './garden.js';
import { weather, refreshWeather } from './weather.js';
import { BETA, PREFIX } from './env.js';
import { wetness, puddlesAt, puddlesHtml } from './puddles.js';
import { meteorNight, nightDate } from './meteors.js';

const PAUSE_KEY = `${PREFIX}skyPaused`;
export const paused = () => localStorage.getItem(PAUSE_KEY) === '1';
export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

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
export const motion = () => held ?? performance.now() - lag;
function hold(on) { if (on) held = motion(); else { lag = performance.now() - held; held = null; } }
const setPhase = (el) => el.style.setProperty('--ph', `${-(motion() / 1000).toFixed(2)}s`);
/** Attribute, `$stil` und `text` setzen, aber nur, was sich geändert hat */
export function put(el, props) {
  const kept = (el.kept ??= {});
  for (const k in props) {
    const v = String(props[k]);
    if (kept[k] === v) continue;
    kept[k] = v;
    if (k === 'text') el.textContent = v; else if (k[0] === '$') el.style.setProperty(k.slice(1), v); else el.setAttribute(k, v);
  }
}
const hide = (el, on) => { if (el.hidden !== on) el.hidden = on; };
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
export const meteorArt = () => (BETA ? '<px-meteors class="met-art"></px-meteors>' : `<svg class="met-art${paused() ? ' paused' : ''}" viewBox="0 0 600 150" preserveAspectRatio="xMaxYMin slice" aria-hidden="true" style="--ph:${-(motion() / 1000).toFixed(2)}s">
  <defs>${TAIL('met-art')}</defs>${STARS.map((s) => `<circle cx="${(s.x * 600).toFixed(0)}" cy="${(s.y * 150).toFixed(0)}" r="${s.r.toFixed(2)}" fill="#fff" opacity=".5"/>`).join('')}${meteors(7, 600, 130, 'url(#met-art)', 0.75, -0.8)}</svg>`);

const LOW_SUN = 1.25; // nah am Horizont wirkt die Sonne größer
const circle = (r) => `M${-r} 0a${r} ${r} 0 1 1 ${2 * r} 0a${r} ${r} 0 1 1 ${-2 * r} 0Z`;

/** In der Beta zeichnet js/pixelsky.js dasselbe als Pixelbild: Es ersetzt `art`, `wire`, `layout`, `buildWeather`, `marks` und `paint`. */
export class SkyView extends HTMLElement {
  connectedCallback() {
    if (!this.svg) this.build();
    this.intro = !alive && performance.now() - lastSeen > 1500 && !still() && !paused() && document.visibilityState === 'visible';
    alive++;
    this.ro = new ResizeObserver(() => this.layout());
    this.ro.observe(this);
    // Im Hintergrund ruht alles, beim Zurückkommen stimmt gleich wieder der Stand
    this.onSeen = () => { if (document.visibilityState === 'visible') { this.update(); refreshWeather(); } };
    this.timer = setInterval(this.onSeen, 20_000);
    this.onWeather = () => this.update();
    addEventListener('rhythmus:weather', this.onWeather);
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
    this.innerHTML = `${this.art(id)}
      <span class="s-lbl from"></span><span class="s-lbl to"></span>
      <button type="button" class="s-pause"></button>`;
    this.svg = this.firstElementChild;
    this.gid = id;
    const refs = {};
    this.el = (c) => (refs[c] ??= this.querySelector(c));
    this.wire(id);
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

  /** Die Teile des Bildes, von hinten nach vorn */
  art(id) {
    return `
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
        </defs>
        <g class="w-all"></g>
      </svg>
      ${bed(planted([today()]), matchMedia('(min-width: 1560px)').matches ? 2 : 1.5)}
      <svg class="s-fall" aria-hidden="true"></svg>`;
  }

  wire(id) {
    this.stops = [...this.querySelectorAll(`#${id}-g stop`)]; this.waterStops = [...this.querySelectorAll(`#${id}-w stop`)];
    const box = this.el('.s-wet');
    box.addEventListener('animationend', (e) => { if (e.target === box) box.classList.remove('form'); });
  }

  /** Feste Teile an die aktuelle Größe anpassen */
  layout() {
    const W = this.clientWidth, H = this.clientHeight;
    if (!W || !H) return;
    const ground = clamp(H * 0.28, 52, 84);
    Object.assign(this, { W, H, yH: H - ground, r: clamp(H * 0.075, 12, 20), pad: 26 });
    const { yH, r } = this;
    for (const c of ['svg', '.s-wet', '.s-fall']) put(this.el(c), { viewBox: `0 0 ${W} ${H}` });
    this.style.setProperty('--w', `${W}px`);
    const set = (sel, o) => put(this.el(sel), o);
    set('.s-sky', { width: W, height: H });
    this.querySelectorAll('.s-stars circle').forEach((c, i) => { c.setAttribute('cx', STARS[i].x * W); c.setAttribute('cy', 6 + STARS[i].y * (yH - 12)); });
    set('.s-hill.back', { d: `M0 ${yH + 3}C${W * 0.2} ${yH - 9} ${W * 0.34} ${yH + 7} ${W * 0.52} ${yH + 1}S${W * 0.84} ${yH - 8} ${W} ${yH + 3}V${H}H0Z` });
    set('.s-hill.front', { d: `M0 ${yH + ground * 0.42}C${W * 0.25} ${yH + ground * 0.14} ${W * 0.45} ${yH + ground * 0.5} ${W * 0.66} ${yH + ground * 0.32}S${W * 0.9} ${yH + ground * 0.2} ${W} ${yH + ground * 0.3}V${H}H0Z` });
    // Blumen stehen auf dem vorderen Hügel, am Rand etwas höher, damit die Uhrzeiten frei bleiben
    this.plants = [...this.querySelectorAll('.fl')].map((f) => {
      const v = (name) => parseFloat(f.style.getPropertyValue(name)), size = v('--s'), x = v('--x') * W;
      const lo = x < 88 || x > W - 88 ? 25 : 5, hi = Math.round(ground * 0.56);
      put(f, { '$--lo': `${lo}px`, '$--hi': `${hi}px` });
      return { x: size * 0.4 + v('--x') * (W - size * 0.8), base: H - (lo + v('--y') * (hi - lo)), size, src: f.querySelector('img').getAttribute('src') };
    });
    set('.s-disc', { r });
    set('.s-sunglow', { r: r * 3.4 });
    set('.s-halo', { r: r * 2.8 });
    this.el('.s-rays').innerHTML = Array.from({ length: 8 }, (_, i) => `<path d="M0 ${-r * 1.38}V${-r * 1.72}" transform="rotate(${i * 45})"/>`).join('');
    this.beam = ((yH * 0.95) / 100).toFixed(3);
    set('.s-mdark', { r });
    set('.s-flash', { width: W, height: H });
    set('.s-mask', { width: W, height: H });
    this.update();
  }

  /** Wolken, Regen, Schnee und Blitz passend zum Wetter. Ohne Wetter ziehen zwei Schönwetterwolken. */
  buildWeather() {
    const { W, H, yH } = this, w = this.wx = weather();
    const kind = w?.kind || 'none', cover = w ? w.cover : 0;
    put(this, { 'data-wx': kind });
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
    put(fall, { '$--h': `${H}px`, '$--dx': `${-dx}px` });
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
    put(this.el('.s-bolt'), { d: kind === 'storm' ? `M${bx} ${by}l${-2.2 * u} ${4.6 * u}h${2 * u}l${-2.6 * u} ${4.8 * u}l${5 * u} ${-6.2 * u}h${-2.1 * u}l${2 * u} ${-3.2 * u}Z` : '' });
  }

  /** Pfützen auf dem vorderen Hügel */
  buildWet(rain, level) {
    const before = this.wet, wet = this.wet = wetness(rain, level), box = this.el('.s-wet');
    put(box, { $display: wet ? '' : 'none', $opacity: clamp(wet / 0.2, 0, 1) });
    if (!wet) { box.classList.remove('form'); return; }
    if (before === 0 && !still() && !paused()) box.classList.add('form'); // eben noch trocken: Sie entstehen vor deinen Augen
    this.puddles = puddlesAt(this, wet);
    redraw(this.el('.w-all'), puddlesHtml(this.puddles, this.plants, rain ? Math.max(1, level) : 0, this.gid));
    this.pools = [...this.el('.w-all').children].map((g) => ['.w-body', '.w-glow', '.w-disc'].map((c) => g.querySelector(c)));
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

    // Beschriftung
    const [a, b] = s.day ? ['↑', '↓'] : ['↓', '↑'];
    const word = (up) => (up ? 'Sonnenaufgang' : 'Sonnenuntergang');
    put(this.el('.from'), { text: s.polar ? '' : `${a} ${clock(s.start)}`, title: word(s.day) });
    put(this.el('.to'), { text: s.polar ? '' : `${b} ${clock(s.end)}`, title: word(!s.day) });
    const cap = this.closest('.card')?.querySelector('.sky-cap:not(.wx-cap)');
    if (cap) { put(cap, { text: skyCap(s) }); hide(cap, !skyCap(s)); }
    const wx = this.closest('.card')?.querySelector('.wx-cap'), w = this.wx;
    const now = w ? `${w.text}, ${String(Math.round(w.temp)).replace("-", "−")} °C` : '';
    if (wx) {
      const { weather: on, place } = getState().settings;
      const html = w ? `${now} · Wetter von <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>`
        : on !== false && !place ? '<a href="#/einstellungen">Ort wählen</a> für das Wetter' : '';
      if (wx.drawn !== html) { wx.drawn = html; wx.innerHTML = html; }
      hide(wx, !html);
    }
    const times = s.polar ? '' : `. ${word(s.day)} ${clock(s.start)}, ${word(!s.day)} ${clock(s.end)}`;
    put(this.svg, { 'aria-label': `${skyText(s)}${times}${now ? `. Wetter: ${now}` : ''}` });

    this.marks(s);
    if (this.intro) { this.intro = false; this.play(); } else if (!this.playing) this.paint(s.ts);
  }

  /** Was für den ganzen Tag bzw. die ganze Nacht gleich bleibt: Bahn, Sternschnuppen, Mondphase */
  marks(s) {
    const { W, yH, r } = this;
    put(this.el('.s-arc'), { d: s.pts.map((a, i) => `${i ? 'L' : 'M'}${this.x(i / (s.pts.length - 1)).toFixed(1)} ${Math.min(this.y(a), this.H + 20).toFixed(1)}`).join('') });

    // Sternschnuppen nur in besonderen Nächten, je nach Stärke mehr oder weniger
    const m = meteorNight(nightDate(s.ts, this.pos), this.pos);
    redraw(this.el('.s-meteors'), m ? meteors(clamp(Math.round(m.rate / 10), 4, 9), W, yH, `url(#${this.gid}-tail)`) : '');

    // Mondphase (auf der Südhalbkugel spiegelverkehrt)
    const flip = (s.phase.p > 0.5) !== (this.pos.lat < 0) ? 'scale(-1 1)' : '';
    put(this.el('.s-mlit'), { d: moonPath(s.phase.p, r), transform: flip });
    this.disc = s.day ? { d: circle(r), flip: '' } : { d: moonPath(s.phase.p, r), flip };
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
    [top, mid, low].forEach((c, i) => put(this.stops[i], { 'stop-color': c }));
    put(this.el('linearGradient'), { y2: (yH / H).toFixed(3) });
    put(this.el('.s-hill.back'), { fill: back });
    put(this.el('.s-hill.front'), { fill: front });
    const dark = clamp((-sa - 4) / 8, 0, 1);
    put(this.el('.bed'), { $filter: dark ? `brightness(${(1 - 0.22 * dark).toFixed(2)})` : '' }); // nachts etwas gedämpft
    for (const c of ['.s-stars', '.s-meteors']) put(this.el(c), { $opacity: (dark * (1 - 0.95 * over)).toFixed(3), $display: dark ? '' : 'none' }); // am Tag nicht unsichtbar weiterfunkeln
    const light = clamp((sa + 4) / 10, 0, 1);
    // Deckende Wolken: am Tag hell, nachts dem Himmel angeglichen, damit sie nicht leuchten
    const cd = mix(rgb(CLOUD_DAY[this.wx?.kind] || '#F6F8FB'), [255, 176, 150], red * 0.6 * (1 - 0.8 * over)), sky = toRgb(low), f = 0.24 + 0.7 * light;
    put(this.el('.s-clouds'), { '$--cloud': css(mix(sky, cd, f)) });
    put(this.el('.s-fall'), { $opacity: (0.5 + 0.5 * light).toFixed(2) });

    // Dämmerungsschein dort, wo die Sonne gerade unter- oder aufgeht
    const gx = s.day ? this.x(t) : ts - s.start < s.end - ts ? this.x(0) : this.x(1);
    put(this.el('.s-dusk'), { cx: gx.toFixed(1), cy: yH, rx: this.W * 0.5, ry: yH * 0.62, $opacity: (0.85 * clamp(1 - Math.abs(sa + 1) / 8, 0, 1) * (1 - 0.75 * over)).toFixed(2) });
    put(this.el('.s-beams'), { transform: `translate(${gx.toFixed(1)} ${yH + 4}) scale(${this.beam})`, $opacity: (0.75 * red * (1 - over)).toFixed(2) });

    const alt = (s.day ? sunAlt : moonAlt)(ts, this.pos);
    const x = this.x(t), y = Math.min(this.discY(alt), H + 40);
    const up = s.day || alt >= RISE_ALT; // unter dem Horizont ist nichts zu sehen
    const name = s.day ? '.s-sun' : '.s-moon';
    put(this.el('.s-sun'), { $display: s.day ? '' : 'none' });
    put(this.el('.s-moon'), { $display: s.day || !up ? 'none' : '' });
    put(this.el(`${name} .s-shine`), { $opacity: clamp((alt - RISE_ALT) / 3, 0, 1).toFixed(2) });
    // Tief stehend ist die Sonne größer und rot
    const deep = s.day ? clamp(1 - (alt - RISE_ALT) / 9, 0, 1) : 0;
    put(this.el(name), { transform: `translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${(1 + (LOW_SUN - 1) * deep).toFixed(3)})` });
    const sunCol = css(mix([255, 223, 126], [255, 122, 66], deep));
    put(this.el('.s-disc'), { $fill: sunCol });
    // Der dunkle Teil des Mondes: nachts leicht aufgehellt, in der Dämmerung so hell wie der Himmel dahinter
    const hi = toRgb(top), h = clamp(y / yH, 0, 1), night = [44, 53, 102];
    put(this.el('.s-mdark'), { fill: css(mix(mix(hi, sky, h), night, dark)) });
    // Die Bahn liegt über allem, lässt aber die Scheibe selbst frei
    put(this.el('.s-cut'), { cx: x.toFixed(1), cy: y.toFixed(1), r: s.day || up ? (r * (1 + (LOW_SUN - 1) * deep) + 3).toFixed(1) : 0 });
    if (this.wet) this.mirror({ x, up, hi, sky, front: toRgb(front), light, dark, sunCol });
    // Schon zurückgelegter Teil der Bahn
    const n = s.pts.length - 1;
    const past = s.pts.slice(0, Math.floor(t * n) + 1).map((a, i) => `${this.x(i / n).toFixed(1)} ${Math.min(this.y(a), H + 20).toFixed(1)}`);
    put(this.el('.s-arc.done'), { d: `M${[...past, `${x.toFixed(1)} ${Math.min(this.y(alt), H + 20).toFixed(1)}`].join('L')}` });
    put(this.svg, { 'data-body': s.day ? 'sun' : up ? 'moon' : 'hidden' });
  }

  /** Himmel, Sonne und Mond in den Pfützen. Sonne und Mond erscheinen in der Pfütze, über der sie gerade stehen. */
  mirror({ x, up, hi, sky, front, light, dark, sunCol }) {
    const day = this.s.day, water = (night, noon, air) => css(mix(mix(night, noon, light), air, 0.4));
    put(this.waterStops[0], { 'stop-color': water([62, 82, 134], [176, 222, 242], sky) });
    put(this.waterStops[1], { 'stop-color': water([36, 50, 96], [92, 168, 214], hi) });
    put(this.el('.w-all'), { '$--mud': css(mix(front, [24, 24, 22], 0.34)), '$--lip': css(mix([14, 22, 52], [38, 92, 132], light)), '$--shine': (0.45 + 0.4 * light).toFixed(2), '$--dim': (1 - 0.3 * dark).toFixed(2) });
    this.pools.forEach(([body, glow, disc], i) => {
      const p = this.puddles[i], near = up ? clamp(1 - (Math.abs(p.x - x) - p.rx) / (this.W * 0.06), 0, 1) : 0;
      put(body, { $display: near ? '' : 'none', $opacity: near.toFixed(2), transform: `translate(${x.toFixed(1)} ${p.y.toFixed(1)}) scale(${Math.min(1, (p.ry * 0.62) / this.r).toFixed(3)})` });
      put(glow, { r: this.r * 2.6, fill: `url(#${this.gid}-${day ? 'glow' : 'halo'})` });
      put(disc, { d: this.disc.d, transform: this.disc.flip, $fill: day ? sunCol : '#F3F1E2' });
    });
  }
}
if (!BETA) customElements.define('sky-view', SkyView);
