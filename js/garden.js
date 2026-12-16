// Gepflanzte Blumen: Jede erledigte Gewohnheit ist eine Blume in der Landschaft (Heute und Woche).
// Die Bilder und ihre Liste liegen im Ordner flowers/ und lassen sich dort austauschen.

import { FLOWERS, BUD } from '../flowers/flowers.js';
import { list, get } from './store.js';
import { fmtDateShort } from './time.js';
import { esc } from './ui.js';

export { FLOWERS };

/** Blume zu einer Kennung. Keine gewählt oder nicht mehr vorhanden: Knospe */
export const flowerOf = (id) => FLOWERS.find((f) => f.id === id) || BUD;
const src = (f) => `flowers/${f.id}.png`;

/** Kantenlänge eines 32er-Bildes, sodass jeder Bildpunkt auf ganze Gerätepixel fällt: Nur so bleibt es scharf */
export function spriteSize(scale) {
  const dpr = globalThis.devicePixelRatio || 1;
  return (32 * Math.max(1, Math.round(scale * dpr))) / dpr;
}

export const sprite = (f, scale) => `<img class="px" src="${src(f)}" alt="" style="--s:${spriteSize(scale)}px" draggable="false">`;

/** Alles Geschaffte an diesen Tagen, in der Reihenfolge, in der es gepflanzt wurde */
export function planted(dates) {
  const on = new Set(dates);
  return list('checks').filter((c) => c.kind === 'routine' && c.done && on.has(c.date))
    .sort((a, b) => (a.doneAt || 0) - (b.doneAt || 0) || a.date.localeCompare(b.date) || String(a.blockId).localeCompare(String(b.blockId)));
}

const frac = (v) => v - Math.floor(v);
/** Platz der n-ten Blume (je 0 bis 1). Gleichmäßig verteilt, und eine neue verschiebt die alten nicht. */
export const spot = (n) => [frac(0.5 + n * 0.618034), frac(0.35 + n * 0.754878)];

/** Blumenbeet als HTML. Wohin es gehört, bestimmt die Umgebung über --lo und --hi (Abstand vom unteren Rand). */
export function bed(checks, scale) {
  return `<div class="bed" style="--s:${spriteSize(scale)}px">${checks.map((c, i) => {
    const [x, y] = spot(i), f = flowerOf(c.flower);
    const label = `${f.name}: ${c.title}, ${fmtDateShort(c.date)}`;
    return `<button type="button" class="fl" data-act="flower" data-id="${esc(`${c.date}|${c.blockId}`)}" style="--x:${x.toFixed(3)};--y:${y.toFixed(3)};z-index:${100 - Math.round(y * 99)}" aria-label="${esc(label)}" title="${esc(label)}">${sprite(f, scale)}</button>`;
  }).join('')}</div>`;
}

const TUFT = '<svg class="tuft" viewBox="0 0 8 8" shape-rendering="crispEdges" aria-hidden="true"><path d="M0 4h2v4H0zM3 1h2v7H3zM6 3h2v5H6z"/></svg>';
const TUFTS = Array.from({ length: 26 }, (_, i) => [frac(0.13 + i * 0.618034), frac(0.2 + i * 0.5698)]);

/** Wiese am Ende der Wochenansicht */
export function meadow(dates, title, empty) {
  const all = planted(dates);
  const n = all.length, days = new Set(all.map((c) => c.date)).size;
  return `
    <section class="meadow" aria-label="${esc(title)}">
      <div class="mw-head">
        <h2>${esc(title)}</h2>
        <p class="muted small">${n ? `${n === 1 ? 'Eine Gewohnheit' : `${n} Gewohnheiten`} an ${days === 1 ? 'einem Tag' : `${days} Tagen`} geschafft` : esc(empty)}</p>
      </div>
      <div class="mw-land">
        <svg viewBox="0 0 1200 200" preserveAspectRatio="none" aria-hidden="true">
          <path class="m1" d="M0 70C150 20 320 20 520 58S900 10 1200 52V200H0Z"/>
          <path class="m2" d="M0 92C220 60 380 104 620 84S1000 60 1200 88V200H0Z"/>
          <path class="m3" d="M0 128C260 104 470 140 700 122S1040 112 1200 130V200H0Z"/>
        </svg>
        ${TUFTS.map(([x, y]) => `<i style="--x:${x.toFixed(3)};--y:${y.toFixed(3)}">${TUFT}</i>`).join('')}
        ${bed(all, matchMedia('(min-width: 960px)').matches ? 2.6 : 1.9)}
      </div>
    </section>`;
}

/** Frisch gepflanzt: Die Blume wächst einmal aus dem Boden */
export function grow(key) {
  for (const el of document.querySelectorAll('[data-act="flower"]')) if (el.dataset.id === key) el.classList.add('grow');
}

/** Eintrag zu einer Blume, als Block für das Fenster „Wie war es?“ */
export function blockOf(key) {
  const c = get('checks', key);
  return c && { id: c.blockId, date: c.date, kind: c.kind, refId: c.refId, title: c.title, mini: c.mini, emoji: get('routines', c.refId)?.emoji };
}
