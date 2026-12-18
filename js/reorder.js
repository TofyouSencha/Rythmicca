// Den Rest des Tages neu ordnen und Einzelnes in freie Lücken legen. Reine Rechnung ohne Seiteneffekte,
// die Anbindung an Pläne und Häkchen steht in logic.js.
//
// Grundsatz: so wenig wie möglich verschieben. Kommendes bleibt stehen, Liegengebliebenes füllt die Lücken.
// Erst wenn das nicht reicht, rückt der Tag der Reihe nach auf. Passt es immer noch nicht, wird das
// Unwichtigste zur Mini-Version oder macht Platz.

import { DAY } from './time.js';
import { subtract, MORNING_END, EVENING_START, OFF_DAY_FLEX_START } from './planner.js';

const up = (m) => Math.ceil(m / 5) * 5, down = (m) => Math.floor(m / 5) * 5;
const WORK = ['prep', 'commute', 'shift'];

/** Freie Fenster eines Tages neben den Blöcken, die schon stehen. `from` = nichts davor (heute: ab jetzt) */
export function freeWindows(blocks, night, s, from = null) {
  const prep = blocks.find((b) => b.kind === 'prep');
  const early = prep && night?.wake >= prep.start; // Frühschicht: Der Tag beginnt mit dem Fertigmachen
  const start = from != null ? Math.max(from, night?.wake ?? from) : (night?.wake ?? 8 * 60) + (early ? 0 : s.morningSlack);
  const wind = blocks.find((b) => b.kind === 'winddown');
  const end = Math.min((night?.eve ?? night?.bed ?? 22 * 60) - s.windDown, wind?.start ?? Infinity);
  if (end - start < 5) return [];
  return subtract([[start, end]], blocks.filter((b) => !['sleep', 'winddown'].includes(b.kind))
    .map((b) => [b.start - (b.buffer || 0) - s.gap, b.end + (b.buffer || 0) + s.gap]));
}

/** Beginn und Ende der Arbeit samt Weg, oder null an freien Tagen */
export function workOf(blocks) {
  const w = blocks.filter((b) => WORK.includes(b.kind));
  return w.length ? { start: Math.min(...w.map((b) => b.start)), end: Math.max(...w.map((b) => b.end)) } : null;
}

/** Beginn für `len` Minuten zur passenden Tageszeit, oder null. `late` = Heute: Der Morgen ist vorbei, Hauptsache noch unterbringen */
export function findStart(windows, len, placement, { work = null, today = false } = {}) {
  const clip = (lo, hi = 2 * DAY) => windows.map(([a, b]) => [up(Math.max(a, lo)), Math.min(b, hi)]).filter(([a, b]) => b - a >= len);
  const first = (w) => w[0]?.[0] ?? null;
  const last = (w) => (w.length ? down(w.at(-1)[1] - len) : null);
  switch (placement) {
    case 'bedtime': return null; // hat ihren festen Platz direkt vor dem Schlafen
    case 'evening': return first(clip(EVENING_START)) ?? last(clip(16 * 60));
    case 'lateEvening': return last(clip(work ? work.end : 16 * 60));
    case 'afterWork': return first(clip(work ? work.end : 14 * 60));
    case 'beforeWork': if (!today) return work ? last(clip(-DAY, work.start)) : first(clip(-DAY, MORNING_END)); // sonst wie flexibel
    default: return (today || work ? null : first(clip(OFF_DAY_FLEX_START))) ?? first(clip(-DAY));
  }
}

const sizeOf = (it, mini) => (mini ? it.mini.dur + it.mini.shower : it.dur + it.shower);

/** Alle unterbringen oder null. `keep` = Kommendes bleibt, wo es ist; sonst der Reihe nach */
function tryAll(items, minis, windows, gap, opt, keep) {
  let free = windows;
  const out = new Map();
  const put = (it, start) => {
    const len = sizeOf(it, minis.has(it.id));
    out.set(it.id, { start, dur: minis.has(it.id) ? it.mini.dur : it.dur, mini: minis.has(it.id) });
    free = subtract(free, [[start - gap, start + len + gap]]);
  };
  const fits = (it, at) => free.some(([a, b]) => at >= a && at + sizeOf(it, minis.has(it.id)) <= b);
  const stay = (it) => it.state === 'next';
  // Was jetzt dran ist, aber noch nicht begonnen hat, kommt zuerst. Dafür darf auch Kommendes nachrücken.
  const now = items.filter((x) => x.state === 'now'), rest = items.filter((x) => x.state !== 'now');
  const order = [...now, ...(keep ? [...rest.filter(stay), ...rest.filter((x) => !stay(x))] : rest)];
  for (const it of order) {
    if (stay(it) && fits(it, it.start)) { put(it, it.start); continue; }
    if (stay(it) && keep && !now.length) return null;
    const len = sizeOf(it, minis.has(it.id));
    // Was noch kommt, rückt lieber nach hinten als nach vorn
    const at = (stay(it) ? findStart(subtract(free, [[-DAY, it.start]]), len, 'flex', { ...opt, today: true }) : null)
      ?? findStart(free, len, it.placement, { ...opt, today: true });
    if (at == null) return null;
    put(it, at);
  }
  return out;
}

/**
 * Den Rest des Tages ordnen.
 * items: { id, start, dur, shower, placement, prio, state: 'missed' | 'now' | 'next', mini: { dur, shower } | null }
 * Gibt { placed: Map(id → { start, dur, mini }), left: [ids] } zurück. `left` passt heute nicht mehr.
 */
export function reorder(items, windows, gap, opt = {}) {
  const all = [...items].sort((a, b) => a.start - b.start);
  const solve = (set, minis) => tryAll(set, minis, windows, gap, opt, true) || tryAll(set, minis, windows, gap, opt, false);
  let set = all, minis = new Set(), placed = null;
  // Zuerst muss das Unwichtigste nachgeben, bei Gleichstand das, was am längsten liegt
  while (set.length && !(placed = solve(set, minis))) {
    const weakest = set.reduce((a, b) => (b.prio < a.prio ? b : a));
    if (weakest.mini && !minis.has(weakest.id)) { minis.add(weakest.id); continue; }
    minis.delete(weakest.id);
    set = set.filter((x) => x !== weakest);
  }
  // War nur ein großer Brocken im Weg, passt vielleicht doch wieder etwas dazu
  for (const it of all.filter((x) => !set.includes(x)).sort((a, b) => b.prio - a.prio)) {
    for (const small of it.mini ? [false, true] : [false]) {
      const more = all.filter((x) => set.includes(x) || x === it), m = new Set([...minis, ...(small ? [it.id] : [])]);
      const r = solve(more, m);
      if (r) { placed = r; set = more; minis = m; break; }
    }
  }
  return { placed: placed || new Map(), left: all.filter((x) => !set.includes(x)).map((x) => x.id) };
}
