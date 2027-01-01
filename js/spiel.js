// Das Spiel (nur in der Beta): Was abgehakt ist, liegt als Pflanze im Korb und lässt sich auf eine karge Insel setzen.
// Wo etwas wächst, wird der Boden grün, und nach und nach kehren Tiere zurück.
//
// Hier stehen Regeln und Speicherung, gezeichnet wird in js/insel.js. Das Spiel liest die Häkchen nur, es ändert sie nie.
// Gemerkt wird in einem eigenen Speicherplatz, welche Pflanze wo steht, welches Land dazugehört, welche Tiere da sind und
// welche davon entdeckt wurden.
// So bleibt die Insel auch stehen, wenn die Beta ihre Daten neu aus der Hauptversion holt.

import { BETA, PREFIX } from './env.js';
import { planted, plantOf, FLOWERS, TREES, MINIS, GRASSES } from './garden.js';
import { addDays, today, weekDates, weekStart } from './time.js';

const KEY = `${PREFIX}spiel`;
const HEAD_START = 13; // so viele Tage vor dem ersten Öffnen zählen mit, zusammen mit heute also 14

/** Kantenlänge eines Landstücks in Feldern. Die Insel beginnt mit vier Stücken, also 10 x 10 Feldern. */
export const PLOT = 5;
/** Größer als so viele Stücke nebeneinander wird sie in keine Richtung */
export const SPAN = 5;
/** Steht auf diesem Anteil der Felder etwas, gibt es ein neues Landstück. Niedrig, damit die Insel luftig bleibt. */
export const SHARE = 0.375;
const START = [[0, 0], [1, 0], [0, 1], [1, 1]];

/** Hintergründe zum Durchwählen (gezeichnet in js/kulisse.js) */
export const SCENES = { meer: 'Meer', huegel: 'Hügel', berge: 'Berge', wolken: 'Wolken', schlicht: 'Schlicht' };

const NABU = 'https://www.nabu.de/natur-und-artenwissen/', OLD = 'https://www.nabu.de/tiere-und-pflanzen/saeugetiere/';
/**
 * Tiere in der Reihenfolge, in der sie meist kommen. `needs` bekommt die Zahlen aus `tally`, `when` sagt dasselbe in Worten.
 * `seen` sagt, wann sie zu sehen sind, `dry` = nicht bei Regen. Die Zahlen sind Startwerte zum Ausprobieren.
 * `facts` gilt für die echten Tiere, `more` ist die Seite, auf der das steht.
 */
export const ANIMALS = [
  { id: 'marienkaefer', name: 'Marienkäfer', likes: 'mag alles Grüne', when: '3 Pflanzen', needs: (n) => n.all >= 3, seen: 'day',
    facts: ['Käfer und Larven fressen große Mengen Blattläuse.', 'Die Punkte verraten nicht das Alter. Ihre Zahl bleibt ein Leben lang gleich.', 'Ein Siebenpunkt wird höchstens etwa ein Jahr alt.'],
    more: ['NABU', `${NABU}insekten/insektenportraets/der-siebenpunkt-marienkaefer-im-portraet`] },
  { id: 'grashuepfer', name: 'Grashüpfer', likes: 'mag Gräser', when: '6 Gräser', needs: (n) => n.grass >= 6, seen: 'day',
    facts: ['Er zirpt, indem er die Hinterbeine an den Flügeln reibt.', 'Seine Ohren sitzen am Hinterleib.', 'Bei den meisten Arten überwintern nur die Eier.'],
    more: ['Planet Wissen', 'https://www.planet-wissen.de/natur/insekten_und_spinnentiere/heuschrecken/index.html'] },
  { id: 'biene', name: 'Biene', likes: 'mag Blumen', when: '8 Blumen', needs: (n) => n.flower >= 8, seen: 'day', dry: true,
    facts: ['In Deutschland leben rund 600 Arten von Wildbienen.', 'Zwei Drittel davon brauchen offenen oder sandigen Boden für ihre Nester.'],
    more: ['NABU', 'https://www.nabu.de/presse/pressemitteilungen/ohne-wildbluemchen-kein-bienchen'] },
  { id: 'schmetterling', name: 'Schmetterling', likes: 'mag bunte Blumen', when: '4 verschiedene Blumen', needs: (n) => n.species >= 4, seen: 'day', dry: true,
    facts: ['Von Brennnesseln leben die Raupen von mehr als dreißig heimischen Falterarten.', 'Das Tagpfauenauge überwintert als fertiger Falter, zum Beispiel in Höhlen, Kellern und auf Dachböden.'],
    more: ['NABU', `${NABU}insekten/insektenportraets/das-tagpfauenauge-im-portraet`] },
  { id: 'meise', name: 'Meise', likes: 'mag Bäume', when: '2 Bäume', needs: (n) => n.tree >= 2, seen: 'light',
    facts: ['Die Kohlmeise ist die größte Meise Europas.', 'Sie brütet in Baumhöhlen und gern auch in Nistkästen.', 'Im Sommer frisst sie Insekten und Raupen, im Winter Samen.'],
    more: ['NABU', `${NABU}voegel/vogelportraets/kohlmeise`] },
  { id: 'igel', name: 'Igel', likes: 'mag Gräser und Bäume', when: '1 Baum und 10 Gräser oder Mini-Pflanzen', needs: (n) => n.tree >= 1 && n.grass + n.mini >= 10, seen: 'night',
    facts: ['Er trägt 6.000 bis 8.000 Stacheln. Bei der Geburt sind es etwa 100, und sie sind weiß.', 'Meist im November sucht er sich ein Winterquartier für den Winterschlaf.'],
    more: ['NABU', `${OLD}sonstige-saeugetiere/10302.html`] },
  { id: 'eichhoernchen', name: 'Eichhörnchen', likes: 'mag mehrere Bäume', when: '3 Bäume', needs: (n) => n.tree >= 3, seen: 'day',
    facts: ['Es hält keinen Winterschlaf.', 'Oft benutzt es mehrere Nester. Sie heißen Kobel.', 'Mit seinen versteckten Vorräten hilft es Bäumen und Sträuchern, sich auszubreiten.'],
    more: ['NABU', `${OLD}nager/04566.html`] },
  { id: 'reh', name: 'Reh', likes: 'mag Wald und Wiese', when: '6 Bäume und 30 andere Pflanzen', needs: (n) => n.tree >= 6 && n.all - n.tree >= 30, seen: 'dusk',
    facts: ['Das Reh ist eine eigene Art und nicht der weibliche Hirsch.', 'Das Weibchen heißt Ricke, das Männchen Bock und das Junge im ersten Jahr Kitz.', 'Rehe leben meist allein, Hirsche im Rudel.'],
    more: ['NABU', `${OLD}sonstige-saeugetiere/10511.html`] },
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
const pair = (p) => Array.isArray(p) && p.length === 2 && p.every((v) => Number.isInteger(v) && Math.abs(v) < 100);
const same = (a, b) => a[0] === b[0] && a[1] === b[1];
const beside = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) === 1;
const spans = (land) => [0, 1].every((i) => Math.max(...land.map((p) => p[i])) - Math.min(...land.map((p) => p[i])) < SPAN);
/** Nur zusammenhängendes Land rund um die ersten vier Stücke, alles andere wäre ein kaputter Speicher */
function lands(raw) {
  const out = [...START];
  const rest = (Array.isArray(raw) ? raw : []).filter(pair);
  for (let n = -1; n !== out.length;) {
    n = out.length;
    for (const p of rest) if (!out.some((q) => same(p, q)) && out.some((q) => beside(p, q)) && spans([...out, p])) out.push(p);
  }
  return out;
}
const known = (o) => Object.fromEntries(Object.entries(o || {}).filter(([id]) => ANIMALS.some((a) => a.id === id)));
function load() {
  let raw = {};
  try { raw = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* unlesbar: von vorn */ }
  return {
    off: !!raw.off,
    start: /^\d{4}-\d\d-\d\d$/.test(raw.start) ? raw.start : null,
    at: Object.fromEntries(Object.entries(raw.at || {}).filter(([, p]) => pair(p))),
    animals: known(raw.animals),
    found: known(raw.found),
    land: lands(raw.land),
    scene: Object.hasOwn(SCENES, raw.scene) ? raw.scene : 'meer',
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

/** Hintergrund hinter der Insel */
export const scenery = () => get().scene;
export function nextScene() { const all = Object.keys(SCENES), s = get(); s.scene = all[(all.indexOf(s.scene) + 1) % all.length]; save(); return SCENES[s.scene]; }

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
 * Der ganze Stand: `placed` = Map „Spalte,Reihe“ → Pflanze mit c und r, `basket` = [{ plant, items }] nach Arten, `land` = die
 * Landstücke, `fields` = wie viele Felder das sind,
 * `since`/`found` = seit wann ein Tier da ist und wann es entdeckt wurde.
 * Ist ein Haken weg, fehlt auch die Pflanze. Ihr Feld bleibt gemerkt: Kommt der Haken zurück, steht sie wieder dort.
 */
export function board() {
  const s = get();
  if (!s.start) { s.start = addDays(today(), -HEAD_START); save(); }
  const placed = new Map(), groups = new Map();
  for (const x of harvested(s.start).values()) {
    const p = s.at[x.key];
    if (p && owns(s.land, ...p)) placed.set(at(...p), { ...x, c: p[0], r: p[1] });
    else if (groups.has(x.plant)) groups.get(x.plant).push(x); else groups.set(x.plant, [x]);
  }
  const order = [...TREES, ...FLOWERS, ...MINIS, ...GRASSES], rank = (f) => (order.indexOf(f) + 1 || 99);
  const basket = [...groups].map(([plant, items]) => ({ plant, items })).sort((a, b) => rank(a.plant) - rank(b.plant) || a.plant.id.localeCompare(b.plant.id));
  return { placed, basket, left: basket.reduce((n, g) => n + g.items.length, 0), animals: ANIMALS.filter((a) => s.animals[a.id]), since: s.animals, found: s.found, land: s.land, fields: s.land.length * PLOT * PLOT };
}

/** Was auf der Insel wächst, in Zahlen */
export function tally(placed) {
  const n = { all: placed.size, tree: 0, flower: 0, mini: 0, grass: 0 }, species = new Set();
  for (const x of placed.values()) { n[x.kind]++; if (FLOWERS.includes(x.plant)) species.add(x.plant); }
  return { ...n, species: species.size };
}

// ---------- Land ----------

const plotOf = (c, r) => [Math.floor(c / PLOT), Math.floor(r / PLOT)];
/** Gehört das Feld zur Insel? */
export const owns = (land, c, r) => { const q = plotOf(c, r); return land.some((p) => same(p, q)); };
/** Alle Felder der Landstücke, von hinten nach vorn */
export const fieldsOf = (land) => land.flatMap(([x, y]) => Array.from({ length: PLOT * PLOT }, (_, i) => [x * PLOT + (i % PLOT), y * PLOT + Math.floor(i / PLOT)])).sort((a, b) => a[0] + a[1] - b[0] - b[1]);

/** Wo ein neues Stück anliegen könnte */
export function spots(land) {
  const out = [];
  for (const [x, y] of land) for (const p of [[x + 1, y], [x, y + 1], [x - 1, y], [x, y - 1]]) if (![...land, ...out].some((q) => same(p, q)) && spans([...land, p])) out.push(p);
  return out;
}
/** Wie weit ist es bis zum nächsten Stück? `left` = so viele Pflanzen fehlen noch. Ist die Insel so groß, wie sie werden kann: null */
export function growth({ placed, land }) {
  if (!spots(land).length) return null;
  const goal = Math.ceil(land.length * PLOT * PLOT * SHARE);
  return { goal, left: Math.max(0, goal - placed.size) };
}
/** Neues Land anlegen. Geht nur, wenn genug wächst. */
export function addLand(x, y) {
  const s = get(), b = board();
  if (growth(b)?.left !== 0 || !spots(s.land).some((p) => same(p, [x, y]))) return false;
  s.land = [...s.land, [x, y]];
  save();
  return true;
}
/** Gerade angelegtes Land zurücknehmen, solange dort nichts wächst */
export function dropLand(x, y) {
  const s = get(), rest = s.land.filter((p) => !same(p, [x, y]));
  if (START.some((p) => same(p, [x, y])) || lands(rest).length !== rest.length || [...board().placed.values()].some((p) => same(plotOf(p.c, p.r), [x, y]))) return false;
  s.land = rest;
  save();
  return true;
}

/** Bodenstufe je Feld, als Map „Spalte,Reihe“: 0 karg, 1 Wiese, 2 Waldboden. Gras belebt sein Feld, eine Blume auch die vier daneben, ein Baum alle acht ringsum. */
export function ground(placed, land = START) {
  const g = new Map(fieldsOf(land).map(([c, r]) => [at(c, r), 0]));
  const lift = (c, r, v) => { const k = at(c, r); if (g.has(k)) g.set(k, Math.max(g.get(k), v)); };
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
  if (!pair([c, r]) || !owns(s.land, c, r) || (here && here.key !== key)) return null;
  for (const [k, p] of Object.entries(s.at)) if (at(...p) === at(c, r)) delete s.at[k]; // gemerktes Feld einer Pflanze ohne Haken
  s.at[key] = [c, r];
  const n = tally(board().placed), fresh = ANIMALS.filter((a) => !s.animals[a.id] && a.needs(n));
  for (const a of fresh) s.animals[a.id] = today();
  save();
  return fresh;
}

/** Ein Tier auf der Insel angetippt: Ab jetzt ist es in Farbe zu sehen. Gibt zurück, ob es neu entdeckt ist. */
export function discover(id) {
  const s = get();
  if (!s.animals[id] || s.found[id]) return false;
  s.found[id] = today();
  save();
  return true;
}

/** Zurück in den Korb. Die Tiere bleiben. */
export function take(key) { delete get().at[key]; save(); }
