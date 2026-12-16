// Stärke einer Gewohnheit, 0 bis 1. Sie wächst langsam und sinkt langsam: Ein verpasster Tag kostet
// nur ein wenig, es gibt keine Serie, die reißt. Das Verfahren folgt dem Loop Habit Tracker: ein gleitender
// Mittelwert, der umso träger ist, je seltener die Gewohnheit vorgesehen ist.
// Reine Funktion ohne Seiteneffekte.

import { addDays, weekStart, diffDays } from './time.js';

export const LEVELS = [
  [0.8, 'Fest verwurzelt'], [0.6, 'Kräftig'], [0.35, 'Wächst'], [0.15, 'Schlägt Wurzeln'], [0, 'Keimt'],
];
export const levelOf = (v) => LEVELS.find(([min]) => v >= min)[1];

/**
 * @param {object} p
 * @param {number} p.perWeek      Wochenziel
 * @param {boolean} [p.fixed]     feste Uhrzeit: Es zählen nur die Tage, an denen sie dran war
 * @param {Set<string>} p.done    Tage, an denen sie erledigt wurde
 * @param {Set<string>} p.planned Tage, an denen sie im Plan stand
 * @param {(d: string) => boolean} p.counts  zählt dieser Tag? (nicht bei Krankheit und in Wochen ohne Plan)
 * @param {string} p.to           letzter Tag (heute)
 * @param {number} [p.weeks]      Länge des Verlaufs
 * @returns {{ value: number, curve: {date: string, v: number}[] } | null}  null, solange es nichts zu zeigen gibt
 */
export function strength({ perWeek, fixed = false, done, planned, counts, to, weeks = 12 }) {
  const first = [...done, ...planned].filter((d) => d <= to).sort()[0];
  if (!first || ![...done].some((d) => d <= to)) return null;
  const goal = Math.min(7, Math.max(1, perWeek || 1));
  const keep = 0.5 ** (Math.sqrt(goal / 7) / 13); // so viel bleibt nach einem Tag übrig
  let value = 0, gap = 0;
  const last = []; // die letzten 7 Tage, die zählen
  const curve = [];
  const from = addDays(weekStart(to), -7 * (weeks - 1));
  for (let d = first; d <= to; d = addDays(d, 1)) {
    const did = done.has(d);
    // Der letzte Tag ist noch nicht vorbei: Er kann nur guttun
    const matters = did || (d < to && counts(d) && (!fixed || planned.has(d)));
    if (counts(d)) gap++;
    if (matters) {
      let v = +did, k = keep;
      if (fixed) { k = keep ** Math.max(1, gap); gap = 0; }
      else {
        last.push(+did);
        if (last.length > 7) last.shift();
        v = Math.min(1, last.reduce((a, b) => a + b, 0) / ((goal * last.length) / 7));
      }
      value = value * k + v * (1 - k);
    }
    if (d >= from && (d === to || diffDays(weekStart(d), d) === 6)) curve.push({ date: d, v: value });
  }
  return { value, curve };
}
