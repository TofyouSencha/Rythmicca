// Das Spiel (nur in der Beta): Was abgehakt ist, liegt als Pflanze im Korb und lässt sich auf eine karge Insel setzen.
// Wo etwas wächst, wird der Boden grün, und nach und nach kehren Tiere zurück.
//
// Hier stehen Regeln und Speicherung, gezeichnet wird in js/insel.js. Das Spiel liest die Häkchen nur, es ändert sie nie.
// Gemerkt wird allein, welche Pflanze auf welchem Feld steht und welche Tiere schon da sind, in einem eigenen Speicherplatz.
// So bleibt die Insel auch stehen, wenn die Beta ihre Daten neu aus der Hauptversion holt.

import { BETA, PREFIX } from './env.js';
import { planted, plantOf, FLOWERS, TREES, MINIS, GRASSES } from './garden.js';
import { addDays, today, weekDates, weekStart } from './time.js';

/** Felder je Kante */
export const N = 10;
const KEY = `${PREFIX}spiel`;
const HEAD_START = 13; // so viele Tage vor dem ersten Öffnen zählen mit, zusammen mit heute also 14

/**
 * Tiere in der Reihenfolge, in der sie meist kommen. `needs` bekommt die Zahlen aus `tally`, `seen` sagt, wann sie zu sehen
 * sind, `dry` = nicht bei Regen. Die Zahlen sind Startwerte zum Ausprobieren.
 */
export const ANIMALS = [
  { id: 'marienkaefer', name: 'Marienkäfer', likes: 'mag alles Grüne', needs: (n) => n.all >= 3, seen: 'day' },
  { id: 'grashuepfer', name: 'Grashüpfer', likes: 'mag Gräser', needs: (n) => n.grass >= 6, seen: 'day' },
  { id: 'biene', name: 'Biene', likes: 'mag Blumen', needs: (n) => n.flower >= 8, seen: 'day', dry: true },
  { id: 'schmetterling', name: 'Schmetterling', likes: 'mag bunte Blumen', needs: (n) => n.species >= 4, seen: 'day', dry: true },
  { id: 'meise', name: 'Meise', likes: 'mag Bäume', needs: (n) => n.tree >= 2, seen: 'light' },
  { id: 'igel', name: 'Igel', likes: 'mag Gräser und Bäume', needs: (n) => n.tree >= 1 && n.grass + n.mini >= 10, seen: 'night' },
  { id: 'eichhoernchen', name: 'Eichhörnchen', likes: 'mag mehrere Bäume', needs: (n) => n.tree >= 3, seen: 'day' },
  { id: 'reh', name: 'Reh', likes: 'mag Wald und Wiese', needs: (n) => n.tree >= 6 && n.all - n.tree >= 30, seen: 'dusk' },
];
export const SEEN = { day: 'tagsüber', light: 'morgens bis abends', night: 'abends und nachts', dusk: 'morgens und abends' };

/** Ist ein Tier jetzt unterwegs? `hour` 0–24, `sun` = Höhe der Sonne in Grad */
export function awake(a, { hour, sun, wet = false }) {
  const evening = hour >= 17 && hour < 22, morning = hour >= 5 && hour < 9;
  if (a.dry && wet) return false;
  if (a.seen === 'day') return sun > -4 && hour >= 6 && hour < 21;
  if (a.seen === 'light') return sun > -8 || (hour >= 7 && hour < 20);
  if (a.seen === 'night') return evening || hour >= 22 || hour < 5;
  return morning || evening;
}

// ---------- Speicher ----------

let state = null;
const field = (p) => Array.isArray(p) && p.length === 2 && p.every((v) => Number.isInteger(v) && v >= 0 && v < N);
function load() {
  let raw = {};
  try { raw = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* unlesbar: von vorn */ }
  return {
    off: !!raw.off,
    start: /^\d{4}-\d\d-\d\d$/.test(raw.start) ? raw.start : null,
    at: Object.fromEntries(Object.entries(raw.at || {}).filter(([, p]) => field(p))),
    animals: Object.fromEntries(Object.entries(raw.animals || {}).filter(([id]) => ANIMALS.some((a) => a.id === id))),
  };
}
const get = () => (state ??= load());
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { dispatchEvent(new Event('rhythmus:full')); }
}
// Im zweiten Fenster geändert: nicht mit dem alten Stand weiterspielen
globalThis.addEventListener?.('storage', (e) => { if (e.key === KEY) state = null; });

export const gameOn = () => BETA && !get().off;
/** Alles zurückgesetzt: wieder eine karge Insel */
export function resetGame() { state = null; localStorage.removeItem(KEY); }
export function setGame(on) { get().off = !on; save(); }

// ---------- Insel und Korb ----------

export const kindOf = (f) => (TREES.includes(f) || f.id === 'setzling' ? 'tree' : GRASSES.includes(f) ? 'grass' : MINIS.includes(f) ? 'mini' : 'flower');
const at = (c, r) => `${c},${r}`;

/** Alles, was seit dem Start gepflanzt werden darf: { key: Pflanze } */
function harvested(start) {
  const out = new Map();
  for (let w = weekStart(start); w <= today(); w = addDays(w, 7)) {
    for (const c of planted(weekDates(w))) {
      if ((c.date || addDays(w, 6)) < start) continue;
      const plant = plantOf(c.flower, c.tree);
      out.set(c.key, { key: c.key, title: c.title, date: c.date, plant, kind: kindOf(plant) });
    }
  }
  return out;
}

/**
 * Der ganze Stand: `placed` = Map „Spalte,Reihe“ → Pflanze mit c und r, `basket` = [{ plant, items }] nach Arten.
 * Ist ein Haken weg, fehlt auch die Pflanze. Ihr Feld bleibt gemerkt: Kommt der Haken zurück, steht sie wieder dort.
 */
export function board() {
  const s = get();
  if (!s.start) { s.start = addDays(today(), -HEAD_START); save(); }
  const placed = new Map(), groups = new Map();
  for (const x of harvested(s.start).values()) {
    const p = s.at[x.key];
    if (p) placed.set(at(...p), { ...x, c: p[0], r: p[1] });
    else if (groups.has(x.plant)) groups.get(x.plant).push(x); else groups.set(x.plant, [x]);
  }
  const order = [...TREES, ...FLOWERS, ...MINIS, ...GRASSES], rank = (f) => (order.indexOf(f) + 1 || 99);
  const basket = [...groups].map(([plant, items]) => ({ plant, items })).sort((a, b) => rank(a.plant) - rank(b.plant) || a.plant.id.localeCompare(b.plant.id));
  return { placed, basket, left: basket.reduce((n, g) => n + g.items.length, 0), animals: ANIMALS.filter((a) => s.animals[a.id]), since: s.animals };
}

/** Was auf der Insel wächst, in Zahlen */
export function tally(placed) {
  const n = { all: placed.size, tree: 0, flower: 0, mini: 0, grass: 0 }, species = new Set();
  for (const x of placed.values()) { n[x.kind]++; if (FLOWERS.includes(x.plant)) species.add(x.plant); }
  return { ...n, species: species.size };
}

/** Bodenstufe je Feld: 0 karg, 1 Wiese, 2 Waldboden. Gras belebt sein Feld, eine Blume auch die vier daneben, ein Baum alle acht ringsum. */
export function ground(placed) {
  const g = Array.from({ length: N }, () => Array(N).fill(0));
  const lift = (c, r, v) => { if (c >= 0 && r >= 0 && c < N && r < N) g[r][c] = Math.max(g[r][c], v); };
  for (const { c, r, kind } of placed.values()) {
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) {
      if (kind === 'tree') lift(c + i, r + j, 2);
      else if ((!i && !j) || (kind === 'flower' && (!i || !j))) lift(c + i, r + j, 1);
    }
  }
  return g;
}

/** Pflanze auf ein Feld setzen oder umsetzen. Gibt die Tiere zurück, die dadurch neu da sind, oder null, wenn dort schon etwas wächst. */
export function place(key, c, r) {
  const s = get(), here = board().placed.get(at(c, r));
  if (!field([c, r]) || (here && here.key !== key)) return null;
  for (const [k, p] of Object.entries(s.at)) if (at(...p) === at(c, r)) delete s.at[k]; // gemerktes Feld einer Pflanze ohne Haken
  s.at[key] = [c, r];
  const n = tally(board().placed), fresh = ANIMALS.filter((a) => !s.animals[a.id] && a.needs(n));
  for (const a of fresh) s.animals[a.id] = today();
  save();
  return fresh;
}

/** Zurück in den Korb. Die Tiere bleiben. */
export function take(key) { delete get().at[key]; save(); }
