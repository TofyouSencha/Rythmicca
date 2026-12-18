// „Was gut lief“: Aus allem, was geschafft wurde, die drei schönsten Dinge heraussuchen.
// Jede Art von Erfolg ergibt höchstens einen Kandidaten mit einer Punktzahl; die besten drei werden
// gezeigt, in einer festen, gut lesbaren Reihenfolge. Reine Funktion ohne Seiteneffekte.

import { WEEKDAYS, weekdayIdx } from './time.js';

/** Reihenfolge, in der die ausgewählten Highlights stehen */
const ORDER = ['habits', 'goal', 'sleep', 'days', 'tasks', 'feel', 'mini', 'vacation'];

const names = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} und ${xs.at(-1)}` : xs[0]);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * @param {object} S  Auswertung des Zeitraums (wie im Rückblick)
 * @param {object} [o]
 * @param {boolean} [o.week]  Wochenrückblick (gute Tage gibt es nur dort)
 * @param {number} [o.max]    wie viele höchstens
 * @param {string} [o.vacationEmoji]
 * @returns {string[]}
 */
export function highlights(S, { week = true, max = 3, vacationEmoji = '' } = {}) {
  const c = [];
  const add = (kind, score, text) => c.push({ kind, score, text });
  const rs = S.rStats || [];

  // Gewohnheiten insgesamt: je mehr vom Geplanten, desto weiter oben
  const planned = rs.reduce((a, x) => a + x.planned, 0), done = rs.reduce((a, x) => a + x.done, 0);
  const all = planned > 0 && rs.every((x) => x.done >= x.planned);
  if (done) {
    if (all) add('habits', 95, `Du hast alle ${planned} geplanten Gewohnheiten umgesetzt. Stark!`);
    else add('habits', planned ? 60 + 30 * Math.min(1, done / planned) : 70,
      `Du hast ${done} ${done === 1 ? 'Gewohnheit' : 'Gewohnheiten'} umgesetzt${planned ? ` (geplant waren ${planned})` : ''}. Jede einzelne zählt.`);
  }
  // Einzelne Gewohnheiten mit erreichtem Ziel (nur, wenn nicht ohnehin alle geschafft sind)
  const reached = rs.filter((x) => x.planned > 0 && x.done >= x.planned);
  if (reached.length && !all) {
    add('goal', clamp(50 + 10 * reached.length, 0, 68),
      `${names(reached.map((x) => `${x.rt.emoji} ${x.rt.name}`))}: alles Geplante geschafft.`);
  }
  // Schlaf: je gleichmäßiger, desto mehr Punkte
  if (S.consistency?.src === 'tatsächlich' && S.consistency.v <= 30) {
    add('sleep', 80 - S.consistency.v / 2, `Deine Schlafenszeit war sehr konstant (± ${S.consistency.v} Min). Dein Körper dankt es dir.`);
  }
  // Gute Tage (Stimmung 4 oder 5)
  const best = week ? (S.upto || []).filter((d) => S.days?.[d]?.mood >= 4) : [];
  if (best.length) add('days', clamp(55 + 8 * best.length, 0, 85), `Gute Tage: ${names(best.map((d) => WEEKDAYS[weekdayIdx(d)]))}.`);
  // Aufgaben, wichtige zählen mehr
  const tasks = S.tasksDone || [], imp = tasks.filter((t) => t.important).length;
  if (tasks.length) add('tasks', clamp(50 + 8 * imp + 2 * tasks.length, 0, 78), `${tasks.length} ${tasks.length === 1 ? 'Aufgabe' : 'Aufgaben'} erledigt${imp ? `, davon ${imp} wichtige` : ''}.`);
  // Die Gewohnheit, die sich am besten angefühlt hat
  const feel = rs.filter((x) => x.feN >= 2 && x.fe.good / x.feN >= 0.6).sort((a, b) => b.fe.good / b.feN - a.fe.good / a.feN || b.feN - a.feN)[0];
  if (feel) add('feel', 45 + 15 * (feel.fe.good / feel.feN), `${feel.rt.emoji} ${feel.rt.name} hat sich meistens gut angefühlt (${feel.fe.good} von ${feel.feN}).`);
  // Mini-Versionen, zusammengefasst
  const minis = rs.filter((x) => x.mini), m = minis.reduce((a, x) => a + x.mini, 0);
  if (m) add('mini', clamp(40 + 4 * m, 0, 55), minis.length === 1
    ? `${minis[0].rt.emoji} ${m}× die Mini-Version von ${minis[0].rt.name} gemacht – genau dafür ist sie da.`
    : `${m}× eine Mini-Version gemacht – genau dafür ist sie da.`);
  if (S.away?.vacation) add('vacation', 45, `${S.away.vacation} ${S.away.vacation === 1 ? 'Urlaubstag' : 'Urlaubstage'}${vacationEmoji ? ` ${vacationEmoji}` : ''} – hoffentlich mit viel Erholung.`);

  return c.sort((a, b) => b.score - a.score).slice(0, max)
    .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind)).map((x) => x.text);
}
