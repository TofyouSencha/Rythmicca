// Landschaft (Heute und Woche): Jede erledigte Gewohnheit, Aufgabe und jeder abgehakte Termin ist eine Blume (als Mini-Version eine
// Mini-Pflanze), jede Unteraufgabe ein Gras, jede große Aufgabe und jede vollständig geschaffte Woche ein Baum. Die Bilder und ihre Listen liegen in flowers/ und lassen sich dort austauschen.

import { FLOWERS, TREES, MINIS, GRASSES, BUD, SAPLING } from '../flowers/flowers.js';
import { list, get, getState } from './store.js';
import { getPlan, getCheck, getDay, weekDone, isBig, subsOf } from './logic.js';
import { spontanBlock } from './merge.js';
import { addDays, fmtDateShort, today, weekDates, weekStart } from './time.js';
import { esc } from './ui.js';

export { FLOWERS, TREES, MINIS, GRASSES };

/** Pflanze zu einer Kennung. Nichts gewählt oder nicht mehr vorhanden: Knospe bzw. Setzling */
export const plantOf = (id, tree = false) => (tree ? TREES : [...FLOWERS, ...MINIS, ...GRASSES]).find((f) => f.id === id) || (tree ? SAPLING : BUD);
/** Gras einer Unteraufgabe: Es wächst ohne Nachfrage, welche Art, ergibt sich aus der Kennung und bleibt deshalb gleich */
export const grassOf = (s) => GRASSES.find((f) => f.id === s.flower) || GRASSES[[...s.id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7) % GRASSES.length];
const src = (f) => `flowers/${f.id}.png`;
const sizeOf = (f) => (f === SAPLING || TREES.includes(f) ? 64 : MINIS.includes(f) || GRASSES.includes(f) ? 16 : 26);

/** Kantenlänge eines Bildes, sodass jeder Bildpunkt auf ganze Gerätepixel fällt: Nur so bleibt es scharf */
export function spriteSize(scale, px = 26) {
  const dpr = globalThis.devicePixelRatio || 1;
  return (px * Math.max(1, Math.round(scale * dpr))) / dpr;
}

const img = (f, size, cls = 'px') => `<img class="${cls}" src="${src(f)}" alt="" style="--s:${size}px" draggable="false">`;
/** Im Rückblick: Die Größen bleiben unterscheidbar, aber nicht so weit auseinander wie auf der Wiese */
export const listBox = (f) => ({ 64: 84, 26: 52 }[sizeOf(f)] || 36);
/** Einzeln gezeigt (Auswahl, Knopf, Rückblick): ungefähr `box` Pixel groß, damit auch ein Klee gut zu erkennen ist */
export function sprite(f, box) {
  const px = sizeOf(f), dpr = globalThis.devicePixelRatio || 1, fit = (box * dpr) / px, k = fit < 0.95 ? 0 : Math.round(fit); // 0: kleiner als das Bild selbst, dann weich verkleinert
  return k ? img(f, (px * k) / dpr) : img(f, box, 'px fine');
}

/**
 * Alles Geschaffte an diesen Tagen, in der Reihenfolge, in der es gepflanzt wurde:
 * { key, kind: 'routine' | 'event' | 'task' | 'sub' | 'week', tree, flower, title, date, at }
 * Bei Gewohnheiten zählt genau das, was auch in der Tagesliste abgehakt ist.
 */
export function planted(dates) {
  const on = new Set(dates), out = [], seen = new Set();
  // Spontanes zählt jedes Mal, Geplantes einmal am Tag
  const same = (c) => `${c.date}|${c.spontan ? c.blockId : c.refId}`;
  const add = (c, b) => { seen.add(same(c)); out.push({ key: `${c.date}|${c.blockId}`, kind: 'routine', tree: false, flower: c.flower, title: b.title, date: c.date, at: c.doneAt || 0 }); };
  for (const d of on) for (const b of getPlan(weekStart(d))?.blocks || []) {
    const c = b.date === d && b.kind === 'routine' && getCheck(d, b.id);
    if (c?.done) add(c, b);
  }
  // Geschafft und ausgesucht, aber inzwischen nicht mehr im Plan: Die Blume bleibt
  for (const c of list('checks')) if (c.kind === 'routine' && c.done && (c.flower || c.spontan) && on.has(c.date) && !seen.has(same(c))) add(c, c);
  for (const c of list('checks')) if (c.kind === 'event' && c.done && on.has(c.date)) out.push({ key: `${c.date}|${c.blockId}`, kind: 'event', tree: false, flower: c.flower, title: c.title, date: c.date, at: c.doneAt || 0 });
  for (const t of Object.values(getState().tasks)) {
    for (const s of subsOf(t)) {
      const day = s.done && today(s.doneAt);
      if (day && on.has(day)) out.push({ key: `sub|${t.id}|${s.id}`, kind: 'sub', tree: false, flower: grassOf(s).id, title: s.title, date: day, at: s.doneAt });
    }
    const date = t.done && t.doneAt && today(t.doneAt);
    if (!date || !on.has(date) || (t.deleted && !t.flower)) continue; // aufgeräumte Aufgaben behalten ihre Blume
    out.push({ key: `task|${t.id}`, kind: 'task', tree: isBig(t), flower: t.flower, title: t.title, date, at: t.doneAt });
  }
  const ws = [...on].sort()[0];
  if (on.size === 7 && weekDone(ws)) {
    const at = Math.max(0, ...out.filter((x) => x.kind === 'routine').map((x) => x.at));
    out.push({ key: `week|${ws}`, kind: 'week', tree: true, flower: getDay(ws).weekTree, title: 'Alle Gewohnheiten der Woche geschafft', date: null, at: at + 0.5 });
  }
  return out.sort((a, b) => a.at - b.at || String(a.date).localeCompare(String(b.date)) || a.key.localeCompare(b.key));
}

/**
 * Wie oft welche Pflanze in diesen Tagen gepflanzt wurde: [{ plant, n }], Häufiges zuerst, noch Unausgesuchtes
 * zuletzt. Der Baum einer ganz geschafften Woche zählt dort, wo ihr Sonntag liegt, also in genau einem Monat.
 */
export function harvest(dates) {
  const on = new Set(dates), n = new Map();
  const trees = dates.filter((d) => addDays(weekStart(d), 6) === d && !(on.size === 7 && on.has(weekStart(d))))
    .flatMap((d) => planted(weekDates(weekStart(d))).filter((c) => c.kind === 'week'));
  for (const c of [...planted(dates), ...trees]) { const f = plantOf(c.flower, c.tree); n.set(f, (n.get(f) || 0) + 1); }
  const open = (f) => f === BUD || f === SAPLING, order = [...TREES, ...FLOWERS, ...MINIS, ...GRASSES, SAPLING, BUD];
  return [...n].map(([plant, k]) => ({ plant, n: k })).sort((a, b) => open(a.plant) - open(b.plant) || b.n - a.n || order.indexOf(a.plant) - order.indexOf(b.plant));
}

const frac = (v) => v - Math.floor(v);
/** Platz der n-ten Blume (je 0 bis 1). Gleichmäßig verteilt, und eine neue verschiebt die alten nicht. */
export const spot = (n) => [frac(0.5 + n * 0.618034), frac(0.35 + n * 0.754878)];

/** Blumenbeet als HTML. Wohin es gehört, bestimmt die Umgebung über --lo und --hi (Abstand vom unteren Rand). */
export function bed(items, scale) {
  return `<div class="bed">${items.map((c, i) => {
    const f = plantOf(c.flower, c.tree), [x, y0] = spot(i), y = c.tree ? 0.72 + y0 * 0.28 : y0 * 0.7; // Bäume stehen hinten, sonst verdecken sie die Blumen
    const label = `${f.name}: ${c.title}${c.date ? `, ${fmtDateShort(c.date)}` : ''}`;
    return `<button type="button" class="fl" data-act="flower" data-id="${esc(c.key)}" style="--s:${spriteSize(scale, sizeOf(f))}px;--x:${x.toFixed(3)};--y:${y.toFixed(3)};z-index:${100 - Math.round(y * 99)}" aria-label="${esc(label)}" title="${esc(label)}">${img(f, spriteSize(scale, sizeOf(f)))}</button>`;
  }).join('')}</div>`;
}

const TUFT = '<svg class="tuft" viewBox="0 0 8 8" shape-rendering="crispEdges" aria-hidden="true"><path d="M0 4h2v4H0zM3 1h2v7H3zM6 3h2v5H6z"/></svg>';
const TUFTS = Array.from({ length: 26 }, (_, i) => [frac(0.13 + i * 0.618034), frac(0.2 + i * 0.5698)]);

/** Was an diesen Tagen geschafft ist, als Satz. Leer, wenn es nichts gibt. */
export function weekSum(dates, all = planted(dates)) {
  if (!all.length) return '';
  const days = new Set(all.map((c) => c.date).filter(Boolean)).size;
  const count = (kind, one, many) => { const k = all.filter((c) => c.kind === kind).length; return k ? [k === 1 ? one : `${k} ${many}`] : []; };
  const what = [...count('routine', 'eine Gewohnheit', 'Gewohnheiten'), ...count('task', 'eine Aufgabe', 'Aufgaben'), ...count('sub', 'ein kleiner Schritt', 'kleine Schritte'), ...count('event', 'ein Termin', 'Termine')].join(', ').replace(/, ([^,]*)$/, ' und $1');
  return `${what[0]?.toUpperCase()}${what.slice(1)} an ${days === 1 ? 'einem Tag' : `${days} Tagen`} geschafft${all.some((c) => c.kind === 'week') ? '. Alle geplanten Gewohnheiten sind dabei: Dafür steht ein Baum.' : ''}`;
}

/** Wiese am Ende der Wochenansicht */
export function meadow(dates, title, empty) {
  const all = planted(dates);
  return `
    <section class="meadow" aria-label="${esc(title)}">
      <div class="mw-head">
        <h2>${esc(title)}</h2>
        <p class="muted small">${weekSum(dates, all) || esc(empty)}</p>
      </div>
      <div class="mw-land">
        <svg viewBox="0 0 1200 200" preserveAspectRatio="none" aria-hidden="true">
          <path class="m1" d="M0 70C150 20 320 20 520 58S900 10 1200 52V200H0Z"/>
          <path class="m2" d="M0 92C220 60 380 104 620 84S1000 60 1200 88V200H0Z"/>
          <path class="m3" d="M0 128C260 104 470 140 700 122S1040 112 1200 130V200H0Z"/>
        </svg>
        ${TUFTS.map(([x, y]) => `<i style="--x:${x.toFixed(3)};--y:${y.toFixed(3)}">${TUFT}</i>`).join('')}
        ${bed(all, matchMedia('(min-width: 960px)').matches ? 2 : 1.6)}
      </div>
    </section>`;
}

/** Frisch gepflanzt: Blume oder Baum wächst einmal aus dem Boden */
export function grow(key) {
  for (const el of document.querySelectorAll('[data-act="flower"]')) if (el.dataset.id === key) el.classList.add('grow');
}

/** Häkchen zu einer Blume, als Block für das Fenster „Wie war es?“ */
export function blockOf(key) {
  const c = get('checks', key);
  if (c?.spontan) return spontanBlock(c);
  return c && { id: c.blockId, date: c.date, kind: c.kind, refId: c.refId, title: c.title, mini: c.mini, emoji: get(c.kind === 'event' ? 'events' : 'routines', c.refId)?.emoji };
}
