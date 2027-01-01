// Bis v1.51 konnte der Import aus einem Screenshot im falschen Jahr landen. Alles zwischen den erkannten Tagen wurde
// dann als frei eingetragen, fast ein Jahr lang. Hier werden solche Tage gefunden und repariert.

import { addDays, diffDays, hhmm, today, weekStart } from './time.js';

const SIZE = 60; // So viele Tage auf einmal zeigt kein Schichtplan
const PAUSE = 5000; // Ein Import schreibt alles in einem Rutsch
const isWork = (s) => s.type === 'early' || s.type === 'late';

/** Die echte Schicht eines Tages aus dem gespeicherten Wochenplan, sonst null */
function fromPlan(state, date) {
  const b = state.plans[weekStart(date)]?.blocks?.find((x) => x.kind === 'shift' && x.date === date);
  return b ? { type: b.title === 'Spätschicht' ? 'late' : 'early', start: hhmm(b.start % 1440), end: hhmm(b.end % 1440) } : null;
}

/**
 * Sucht falsch eingetragene Tage. Gibt für jeden { date, fix } zurück, der Reihe nach: `fix` ist die echte Schicht
 * aus dem Wochenplan oder null, dann gehört dort kein Eintrag hin. Ändert nichts.
 */
export function wrongShifts(state) {
  const all = Object.entries(state.shifts).filter(([, s]) => !s.deleted && s._u).sort((a, b) => a[1]._u - b[1]._u);
  const groups = [];
  all.forEach((e, i) => { if (i && e[1]._u - all[i - 1][1]._u < PAUSE) groups.at(-1).push(e); else groups.push([e]); });
  const out = [];
  for (const g of groups) {
    if (g.length < SIZE) continue;
    // Was wirklich auf dem Bild stand, liegt rund um den Tag, an dem es eingelesen wurde
    const day = today(g[0][1]._u), near = g.filter(([d, s]) => isWork(s) && diffDays(day, d) >= -31 && diffDays(day, d) <= 62).map(([d]) => d).sort();
    if (!near.length) continue; // z. B. ein langer Urlaub, von Hand eingetragen
    const from = weekStart(near[0]), to = addDays(weekStart(near.at(-1)), 6);
    for (const [date, s] of g) if ((date < from || date > to) && (s.type === 'off' || isWork(s))) out.push({ date, fix: fromPlan(state, date) });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
