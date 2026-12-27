// Der Wochenplaner. Reine Funktion ohne Seiteneffekte, damit er testbar ist.
//
// Reihenfolge:
//  1. Schlaf: Ziel-Schlafenszeit halten, nur verschieben, wenn eine Schicht es erzwingt
//     (früher Dienstbeginn -> früher ins Bett; späte Heimkehr -> später ins Bett).
//     Einzelne Termine (Verabredungen) wirken genauso: spät abends -> später ins Bett.
//     Optional wird der Vorabend sanft mitverschoben.
//  2. Feste Blöcke: Fertigmachen & Essen, Anfahrt (+ Puffer), Schicht, Heimweg, Abschalten
//     und einzelne Termine samt der Zeit, die davor und danach frei bleiben soll.
//  3. Gewohnheiten: über die Woche verteilt, mit Blick auf Platz, Wunsch-Wochentage,
//     Abstand zwischen Tagen und darauf, wie sich die Gewohnheit bei dieser Schichtart
//     bisher angefühlt hat. Passt die volle Version nicht, gibt es die Mini-Version.
//  4. Aufgaben: wichtige zuerst, vor ihrer Deadline, in die Lücken.

import { addDays, toMin, weekdayIdx, weekStart, uid, diffDays, DAY, DAY_START, WEEKDAYS } from './time.js';

export const OFF_DAY_FLEX_START = 10 * 60;  // flexible Dinge an freien Tagen nicht vor 10 Uhr
export const MORNING_END = 13 * 60;         // "vor der Arbeit" an freien Tagen = vormittags
export const EVENING_START = 18 * 60;

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

/** Zieht belegte Intervalle von freien Fenstern ab */
export function subtract(windows, busy) {
  let out = windows;
  for (const [bs, be] of busy) {
    const next = [];
    for (const [ws, we] of out) {
      if (be <= ws || bs >= we) { next.push([ws, we]); continue; }
      if (bs > ws) next.push([ws, bs]);
      if (be < we) next.push([be, we]);
    }
    out = next;
  }
  return out.filter(([s, e]) => e - s >= 5);
}

/** Ausweichzeit, wenn die Wunschzeit nicht passt (null = keine) */
export function fallbackOf(r) {
  const f = r?.fallback;
  return f && f !== r.placement && ['afterWork', 'evening', 'lateEvening'].includes(f) ? f : null;
}

/** Duschzeit nach einer Gewohnheit (volle bzw. Mini-Version), 0 = keine */
export function showerFor(r, useMini) {
  const sh = r?.shower;
  if (!sh) return 0;
  return (useMini ? sh.mini : sh.full) ? Math.max(5, Number(sh.dur) || 20) : 0;
}

/**
 * Feste Uhrzeit: Gilt die Gewohnheit in dieser Woche? `every` = alle n Wochen,
 * `anchor` = Montag einer Woche, in der sie dran ist.
 */
export function fixedActive(r, ws) {
  const n = Math.max(1, Number(r?.every) || 1);
  if (n === 1 || !r.anchor) return true;
  const w = Math.round(diffDays(r.anchor, ws) / 7);
  return ((w % n) + n) % n === 0;
}

/**
 * Ist eine Gewohnheit mit fester Uhrzeit an diesem Tag dran?
 * Muster (`every` 1–4 Wochen + Wochentage `days`) plus einzeln angeklickte Tage (`dates`)
 * minus einzeln ausgelassene (`skip`). `every: 0` = nur die angeklickten Tage.
 */
export function fixedOn(r, d) {
  if (r?.skip?.includes(d)) return false;
  if (r?.dates?.includes(d)) return true;
  const n = Number(r?.every ?? 1);
  if (!(n >= 1)) return false;
  if (r.days?.length && !r.days.includes(weekdayIdx(d))) return false;
  return fixedActive(r, addDays(d, -weekdayIdx(d)));
}

/** Tage ohne Arbeit, die keine gewöhnlichen freien Tage sind */
export const ABSENT = { vacation: 'Urlaub', sick: 'krank' };

/**
 * Was an einem Tag nicht eingeplant wird: krank gar nichts, im Urlaub je nach Einstellung.
 * Gibt { routine, task } zurück oder null an gewöhnlichen Tagen.
 */
export function restOf(shift, s) {
  if (shift?.deleted) return null;
  if (shift?.type === 'sick') return { routine: true, task: true };
  if (shift?.type === 'vacation') return { routine: s.vacationHabits === false, task: !s.vacationTasks };
  return null;
}

/** Wochenziel, anteilig ohne die Tage, an denen Gewohnheiten ruhen */
export function goalOf(r, restDays) {
  return Math.round((Math.min(7, r.perWeek) * (7 - restDays)) / 7);
}

const KEEP_KINDS = new Set(['routine', 'task', 'shower']);

/** Einzelner Termin als Block. `buffer` = Minuten, die davor und danach frei bleiben. */
export function eventBlock(e) {
  const start = toMin(e.start);
  let end = toMin(e.end);
  if (end <= start) end += DAY;
  return {
    id: `ev-${e.id}`, refId: e.series || e.id, date: e.date, kind: 'event', start, end,
    title: e.title, emoji: e.emoji || '📅', buffer: Math.max(0, Number(e.buffer) || 0),
    ...(e.note ? { note: e.note } : {}),
  };
}

/**
 * Findet der Termin an diesem Tag statt? `repeat` macht ihn zur Serie ab `date`:
 * { every: alle n Wochen, days: Wochentage (leer = jeden Tag), anchor, until, skip }.
 */
export function occursOn(e, d) {
  const r = e.repeat;
  if (!r) return e.date === d;
  if (d < e.date || (r.until && d > r.until)) return false;
  return fixedOn({ ...r, anchor: r.anchor || weekStart(e.date) }, d);
}

/** Serien in einzelne Termine auflösen. Jeder behält über alle Pläne dieselbe Kennung: `<Serie>@<Tag>` */
export function occurrences(events, from, to) {
  const out = [];
  for (const e of events) {
    if (!e.repeat) { if (e.date >= from && e.date <= to) out.push(e); continue; }
    const last = e.repeat.until && e.repeat.until < to ? e.repeat.until : to;
    for (let d = e.date > from ? e.date : from; d <= last; d = addDays(d, 1)) {
      if (occursOn(e, d)) out.push({ ...e, id: `${e.id}@${d}`, series: e.id, date: d });
    }
  }
  return out;
}

/** Termine einer Serie fallen aus, wenn man dann arbeitet oder unterwegs ist (außer `overWork`) */
export function yieldsToWork(e, shifts, s) {
  if (!e.repeat || e.overWork) return false;
  const b = eventBlock(e);
  return [0, -1].some((k) => { // auch die Spätschicht vom Vortag, die über Mitternacht geht
    const sh = shiftInfo(shifts[addDays(e.date, k)], s);
    return !!sh && b.start < sh.home + k * DAY && b.end > sh.prepStart + k * DAY;
  });
}

/** Überschneidet sich ein Zeitraum mit dem Termin (inkl. der freien Zeit davor/danach)? */
export function hitsEvent(ev, date, start, end) {
  const k = ev.date === date ? 0 : diffDays(date, ev.date) * DAY; // auch über Mitternacht hinweg
  return Math.abs(k) <= DAY && start < ev.end + ev.buffer + k && end > ev.start - ev.buffer + k;
}

function shiftInfo(shift, s) {
  if (!shift || shift.deleted || shift.type === 'off' || !shift.start || !shift.end) return null;
  const start = toMin(shift.start);
  let end = toMin(shift.end);
  if (end <= start) end += DAY;
  const leave = start - s.workBuffer - s.commute;
  const prepStart = leave - s.prep;
  return { type: shift.type, start, end, leave, prepStart, home: end + s.commute };
}

/** Mindestzeit zwischen Schichtende und Schlaf (Min), der Heimweg zählt mit */
export const workToSleep = (s) => s.workToSleep ?? s.commute + s.unwindAfterWork;

/** Tage, die für den Schlaf einer Woche zählen. Bis Dienstag danach, damit beide Wochen dieselbe Sonntagnacht sehen. */
export const sleepSpan = (ws) => Array.from({ length: 10 }, (_, i) => addDays(ws, i - 1));

const MIN_SLEEP = 4 * 60; // darunter zählt Schlaf mehr als die Ruhe nach der Arbeit

/**
 * Schlafenszeiten für eine Folge von Tagen berechnen.
 * Gibt pro Datum { bed, eve, wake, shortBy } zurück: bed = Schlafenszeit am Abend dieses Tages
 * (Minuten ab Mitternacht dieses Tages, kann > 1440 sein), wake = Aufstehzeit an diesem Tag.
 * eve = bis hierhin (minus Abschalten) wird verplant: Geht es nur wegen der Arbeit später ins Bett,
 * bleibt die zusätzliche Zeit frei.
 */
export function computeSleep(dates, shifts, s, events = []) {
  const sleep = Math.round(s.sleepHours * 60);
  let target = toMin(s.bedtime);
  if (target < 12 * 60) target += DAY;  // z. B. 00:30 -> 24:30
  const info = dates.map((d) => shiftInfo(shifts[d], s));
  // Termine: abends frühestens nach Termin + Abschalten ins Bett, morgens rechtzeitig wach
  // (vor 4 Uhr gehören sie noch zur Nacht und wecken niemanden)
  const evs = events.map((e) => (e.kind === 'event' ? e : eventBlock(e)));
  const evEnd = dates.map((d) => Math.max(-Infinity, ...evs.filter((e) => e.date === d).map((e) => e.end + e.buffer + s.windDown)));
  const evWake = dates.map((d) => Math.min(Infinity, ...evs.filter((e) => e.date === d && e.start >= DAY_START).map((e) => e.start - e.buffer - s.morningSlack)));
  const nights = [];
  for (let i = 0; i < dates.length - 1; i++) {
    const today = info[i], tomorrow = info[i + 1];
    const lo = Math.max(today ? Math.max(today.home, today.end + workToSleep(s)) : -Infinity, evEnd[i]);
    const up = Math.min(tomorrow ? tomorrow.prepStart : Infinity, evWake[i + 1]) + DAY; // dann heißt es aufstehen
    const hi = up - sleep;
    let bed, shortBy = 0;
    if (lo > hi) {
      bed = lo;
      // Bleibt sonst kaum Schlaf, geht es gleich nach dem Heimweg ins Bett. Nie später, als man aufstehen muss.
      if (up - bed < MIN_SLEEP) bed = Math.min(up, Math.max(today ? today.home : -Infinity, evEnd[i] - s.windDown, up - MIN_SLEEP));
      shortBy = Math.round(bed - hi);
    }
    else bed = clamp(target, lo, hi);
    nights.push({ bed, lo, hi, shortBy, forced: bed !== target });
  }
  // Sanfte Übergänge: Muss man morgen deutlich früher ins Bett, geht man heute schon etwas früher.
  if (s.gentleShift) {
    for (let i = nights.length - 2; i >= 0; i--) {
      const n = nights[i], next = nights[i + 1];
      const jump = n.bed - next.bed;
      if (jump > 45 && !n.forced) {
        const eased = n.bed - Math.min(30, Math.round(jump / 3));
        n.bed = Math.max(n.lo, eased);
      }
    }
  }
  const res = {};
  for (let i = 0; i < dates.length; i++) {
    const prev = nights[i - 1];
    const naturalWake = prev ? prev.bed + sleep - DAY : toMin(s.bedtime) + sleep - DAY;
    const must = Math.min(info[i] ? info[i].prepStart : Infinity, evWake[i]);
    res[dates[i]] = {
      wake: Math.round(Math.min(must, naturalWake)),
      bed: nights[i] ? Math.round(nights[i].bed) : null,
      eve: nights[i] ? Math.round(Math.min(nights[i].bed, Math.max(target, evEnd[i]))) : null,
      shortBy: nights[i] ? nights[i].shortBy : 0,
      shift: info[i],
    };
  }
  return res;
}

/**
 * @param {object} p
 * @param {string} p.weekStart        Montag der Woche (ISO)
 * @param {object} p.settings
 * @param {object} p.shifts           { [iso]: {type,start,end} }, type = early|late|off|vacation|sick
 * @param {Array}  p.routines         aktive Gewohnheiten
 * @param {Array}  p.tasks            offene Aufgaben
 * @param {Array}  [p.events]         einzelne Termine { id, date, start, end, title, buffer }
 * @param {Array}  [p.keepBlocks]     Blöcke, die bleiben sollen (gesperrt oder in der Vergangenheit)
 * @param {object} [p.notBefore]      { date, min } – nichts davor neu einplanen
 * @param {object} [p.feel]           { [routineId]: { early|late|off: {sum,n} } }
 * @param {number} [p.seed]
 */
export function planWeek(p) {
  const s = p.settings;
  const rand = rng(p.seed ?? 1);
  const dates = Array.from({ length: 7 }, (_, i) => addDays(p.weekStart, i));
  const span = sleepSpan(p.weekStart);
  const events = (p.events || []).filter((e) => !e.deleted && e.date && e.start && e.end).map(eventBlock);
  const sleepInfo = computeSleep(span, p.shifts, s, events);
  const keep = p.keepBlocks || [];
  const blocks = [];
  const warnings = [];
  const unplaced = [];
  const nb = p.notBefore || { date: '0000-00-00', min: 0 };

  const isPast = (date, min = 0) => date < nb.date || (date === nb.date && min < nb.min);

  // Gewohnheiten "vor dem Schlafen" (pro Tag nur eine, mit `bedStack` nacheinander)
  const bedRoutine = {};

  const day = {};
  for (const d of dates) {
    const si = sleepInfo[d];
    day[d] = { ...si, type: si.shift ? si.shift.type : 'off', windows: [], taskUsed: 0, routinesHere: new Set(), rest: restOf(p.shifts[d], s) };
  }
  const restDays = dates.filter((d) => day[d].rest?.routine).length;

  // ---------- 1+2: Schlaf & feste Blöcke ----------
  for (const d of dates) {
    const D = day[d];
    const sh = D.shift;
    const add = (b) => blocks.push({ id: uid(), date: d, ...b });
    const E = s.emojis;

    if (sh) {
      add({ kind: 'prep', start: sh.prepStart, end: sh.leave, title: 'Fertigmachen & Essen', emoji: E.prep });
      add({ kind: 'commute', start: sh.leave, end: sh.start, title: 'Anfahrt',
            sub: `${s.commute} Min Fahrt · ${s.workBuffer} Min Puffer`, emoji: E.commuteTo });
      add({ kind: 'shift', start: sh.start, end: sh.end, title: sh.type === 'early' ? 'Frühschicht' : 'Spätschicht', emoji: E.shift });
      add({ kind: 'commute', start: sh.end, end: sh.home, title: 'Heimweg', emoji: E.commuteHome });
    }
    if (D.bed != null) {
      const up = sleepInfo[addDays(d, 1)].wake + DAY;
      if (up - D.bed >= 5) add({ kind: 'sleep', start: D.bed, end: up, title: 'Schlafen', emoji: '🌙' });
      if (D.shortBy > 0) {
        warnings.push({ date: d, text: up - D.bed < 60 ? 'Hier bleibt kaum Zeit zum Schlafen. Ein Nickerchen davor oder danach tut gut.'
          : `${((up - D.bed) / 60).toFixed(1).replace('.', ',')} Std Schlaf, ein ruhiger Abend tut gut.` });
      }
    }

    // freie Fenster: vom Aufstehen (+ ruhiger Start) bis zum Abschalten
    const dayStart = D.wake + (sh && D.wake >= sh.prepStart ? 0 : s.morningSlack);
    const dayEnd = (D.eve ?? toMin(s.bedtime)) - s.windDown;
    const busy = [];
    if (sh) busy.push([sh.prepStart - s.gap, sh.home + s.gap]);
    for (const k of keep.filter((b) => b.date === d && KEEP_KINDS.has(b.kind))) {
      busy.push([k.start - s.gap, k.end + s.gap]);
    }
    for (const e of events.filter((x) => x.date === d)) {
      blocks.push({ ...e });
      if (sh && hitsEvent(e, d, sh.prepStart, sh.home)) warnings.push({ date: d, text: `„${e.title}“ überschneidet sich mit deiner Arbeit oder dem Weg.` });
      else if (e.start < D.wake) warnings.push({ date: d, text: `„${e.title}“ liegt in deiner Schlafenszeit.` });
    }
    for (const e of events) { // auch Termine, die vom Vortag hereinreichen oder kurz nach Mitternacht beginnen
      const k = diffDays(d, e.date) * DAY;
      if (Math.abs(k) <= DAY) busy.push([e.start + k - e.buffer - s.gap, e.end + k + e.buffer + s.gap]);
    }
    let win = subtract([[dayStart, dayEnd]], busy);
    if (d === nb.date) win = subtract(win, [[-DAY, nb.min]]);
    if (d < nb.date) win = [];
    D.windows = win;
  }

  // Bereits feste Gewohnheits-/Aufgabenblöcke übernehmen
  const keptRoutineCount = {};
  for (const k of keep) {
    if (!dates.includes(k.date)) continue;
    if (!KEEP_KINDS.has(k.kind)) continue;
    blocks.push({ ...k });
    if (k.kind === 'routine') {
      keptRoutineCount[k.refId] = (keptRoutineCount[k.refId] || 0) + 1;
      day[k.date].routinesHere.add(k.refId);
    }
    if (k.kind === 'task') day[k.date].taskUsed += k.end - k.start;
  }
  const keptTaskIds = new Set(keep.filter((k) => k.kind === 'task').map((k) => k.refId));

  // ---------- 2b: Feste Termine (feste Uhrzeit, ggf. nur jede n-te Woche) ----------
  // Kommen vor allem anderen dran. Liegt an einem Tag Arbeit oder Schlaf darauf, fällt
  // der Termin dort aus (mit Hinweis), statt verschoben zu werden.
  const fixedRoutines = (p.routines || []).filter((r) =>
    r.active && !r.deleted && r.placement === 'fixed' && r.time);
  for (const r of fixedRoutines) {
    const start = toMin(r.time);
    const dur = Math.max(5, Number(r.minDur) || 30);
    const shower = showerFor(r, false);
    const end = start + dur + shower;
    const missed = [];
    for (const d of dates) {
      if (!fixedOn(r, d)) continue;
      const D = day[d];
      if (D.routinesHere.has(r.id) || isPast(d, start)) continue;
      const sh = D.shift;
      let why = null;
      const ev = events.find((e) => hitsEvent(e, d, start, end));
      if (D.rest?.routine) why = ABSENT[p.shifts[d].type];
      else if (sh && start < sh.home && end > sh.prepStart) why = 'Arbeit';
      else if (start < D.wake || (D.bed != null && end > D.bed)) why = 'Schlafenszeit';
      else if (ev) why = ev.title;
      else if (blocks.some((b) => b.date === d && KEEP_KINDS.has(b.kind) && b.start < end && b.end > start)) why = 'anderer Termin';
      if (why) { missed.push(`${WEEKDAYS[weekdayIdx(d)]} (${why})`); continue; }
      const block = {
        id: uid(), date: d, kind: 'routine', refId: r.id, start, end: start + dur,
        title: r.name, emoji: r.emoji, color: r.color, mini: false, fixed: true,
      };
      blocks.push(block);
      if (shower) blocks.push({ id: uid(), date: d, kind: 'shower', parent: block.id, start: block.end, end, title: 'Duschen', emoji: '🚿' });
      D.routinesHere.add(r.id);
      consume(d, start, end);
    }
    if (missed.length) {
      unplaced.push({ kind: 'routine', refId: r.id, title: r.name, time: r.time, reason: `pausiert: ${missed.join(', ')}` });
    }
  }

  /** Ende des letzten Termins an diesem Tag (inkl. freier Zeit danach) */
  function lastEvent(d) {
    return Math.max(-Infinity, ...events.filter((e) => e.date === d).map((e) => e.end + e.buffer));
  }

  /** Steht in dieser Zeit schon etwas? Auch vom Vortag oder nach Mitternacht. */
  function taken(d, start, end) {
    if (events.some((e) => hitsEvent(e, d, start, end))) return true;
    return blocks.some((b) => {
      if (b.kind === 'sleep' || b.kind === 'winddown') return false;
      const k = b.date === d ? 0 : diffDays(d, b.date) * DAY;
      return Math.abs(k) <= DAY && b.start + k < end && b.end + k > start;
    });
  }

  /** Platz vor dem Schlafen: am Ende des Abends oder direkt vor dem, was dort schon an Gewohnheiten steht */
  function stackSlot(d, minDur, maxDur) {
    const D = day[d];
    if (D.bed == null) return null;
    const floor = (pause) => Math.max(D.shift ? D.shift.home + pause : D.wake + 60, lastEvent(d));
    const there = blocks.filter((b) => b.date === d && b.kind === 'routine' && bedtimes.some((r) => r.id === b.refId));
    // Nach der Spätschicht ist der Abend kurz: Damit beides passt, darf das Ankommen kürzer sein als sonst
    for (const [dur, pause] of [[maxDur, 15], [minDur, 15], ...(there.length ? [[minDur, 0]] : [])]) {
      let end = D.bed;
      for (let b; (b = there.find((x) => x.start < end && x.end > end - dur)); ) end = b.start;
      if (end - dur >= floor(pause) && !isPast(d, end - dur) && !taken(d, end - dur, end)) return { start: end - dur, dur, bedtime: true };
    }
    return null;
  }

  // ---------- 3: Gewohnheiten ----------
  /**
   * findet für eine Gewohnheit an einem Tag einen Platz. Gibt {start,dur} oder null zurück.
   * `extra` = Zeit, die direkt danach zusätzlich frei sein muss (z. B. Duschen).
   */
  function findSlot(r, d, minDur, maxDur, extra = 0, placement = r.placement) {
    const D = day[d];
    const sh = D.shift;
    if (D.rest?.routine) return null;
    if (placement === 'bedtime') {
      if (s.bedStack) return stackSlot(d, minDur, maxDur);
      if (D.bed == null || isPast(d, D.bed - maxDur)) return null;
      const floor = Math.max(sh ? sh.home + 15 : D.wake + 60, lastEvent(d));
      for (const dur of [maxDur, minDur]) {
        if (D.bed - dur >= floor && !taken(d, D.bed - dur, D.bed)) return { start: D.bed - dur, dur, bedtime: true };
      }
      return null;
    }
    const W = D.windows;
    // erstes ('early') oder letztes ('late') passendes Fenster, die lange Dauer zuerst
    const pick = (ranges, mode = 'early') => {
      for (const dur of [maxDur, minDur]) {
        const fits = ranges.filter(([a, b]) => b - a >= dur + extra);
        if (!fits.length) continue;
        if (mode === 'late') { const [, b] = fits[fits.length - 1]; return { start: b - dur - extra, dur }; }
        const [a] = fits[0]; return { start: a, dur };
      }
      return null;
    };
    const clip = (lo, hi) => W.map(([a, b]) => [Math.max(a, lo), Math.min(b, hi)]).filter(([a, b]) => b - a >= 5);

    switch (placement) {
      case 'beforeWork':
        return sh ? pick(clip(-DAY, sh.prepStart), 'late') : pick(clip(-DAY, MORNING_END));
      case 'afterWork':
        return pick(clip(sh ? sh.home : 14 * 60, 2 * DAY));
      case 'evening':
        return pick(clip(EVENING_START, 2 * DAY)) || pick(clip(16 * 60, 2 * DAY), 'late');
      case 'lateEvening': // so spät wie möglich, direkt vor dem Abschalten
        return pick(clip(sh ? sh.home : 16 * 60, 2 * DAY), 'late');
      default: // flexibel; an freien Tagen lieber erst ab 10 Uhr
        return pick(sh ? clip(-DAY, 2 * DAY) : [...clip(OFF_DAY_FLEX_START, 2 * DAY), ...clip(-DAY, OFF_DAY_FLEX_START)]);
    }
  }

  function consume(d, start, end) {
    const D = day[d];
    D.windows = subtract(D.windows, [[start - s.gap, end + s.gap]]);
  }

  const routines = (p.routines || []).filter((r) => r.active && !r.deleted && r.perWeek > 0 && r.placement !== 'fixed');
  // Vor dem Schlafen kommt zuletzt, weil dafür das Abschalten frei ist. Dauert es länger als das, braucht es
  // Platz vom Abend und kommt zuerst.
  const bedtimes = routines.filter((r) => r.placement === 'bedtime'), together = bedtimes.reduce((a, r) => a + r.minDur, 0);
  const lateOrder = (r) => (r.placement !== 'bedtime' ? 0 : (s.bedStack ? together : r.minDur) > s.windDown ? -1 : 1);
  const tight = routines.map((r) => {
    const fb = fallbackOf(r);
    const n = dates.filter((d) => findSlot(r, d, r.minDur, r.minDur, showerFor(r, false)) ||
      (fb && findSlot(r, d, r.minDur, r.minDur, showerFor(r, false), fb))).length;
    return { r, ratio: n / Math.max(1, r.perWeek) };
  }).sort((a, b) => lateOrder(a.r) - lateOrder(b.r) || a.ratio - b.ratio);

  for (const { r } of tight) {
    const fb = fallbackOf(r);
    let need = Math.max(0, goalOf(r, restDays) - (keptRoutineCount[r.id] || 0));
    const chosen = dates.filter((d) => day[d].routinesHere.has(r.id));
    const feel = p.feel?.[r.id] || {};

    const scoreDay = (d, slot) => {
      let sc = slot.dur >= r.maxDur ? 2 : 1;
      const wd = weekdayIdx(d);
      if (r.days?.length) sc += r.days.includes(wd) ? 2.5 : -1;
      const f = feel[day[d].type];
      if (f && f.n >= 2) sc += (f.sum / f.n) * 1.5;
      if (chosen.length) {
        const dist = Math.min(...chosen.map((c) => Math.abs(dates.indexOf(c) - dates.indexOf(d))));
        sc += dist === 1 ? (r.perWeek >= 5 ? 0 : -1.2) : dist === 2 ? 0.2 : 0.6;
      }
      return sc + rand() * 0.6;
    };

    const placeOne = (useMini) => {
      let best = null;
      for (const d of dates) {
        if (day[d].routinesHere.has(r.id)) continue;
        if (r.placement === 'bedtime' && bedRoutine[d] && !s.bedStack) continue;
        const minD = useMini ? r.mini.dur : r.minDur;
        const maxD = useMini ? r.mini.dur : r.maxDur;
        const extra = r.placement === 'bedtime' ? 0 : showerFor(r, useMini);
        let slot = findSlot(r, d, minD, maxD, extra);
        let alt = false;
        // Passt es zur Wunschzeit nicht, die Ausweichzeit probieren (etwas weniger bevorzugt)
        if (!slot && fb) { slot = findSlot(r, d, minD, maxD, showerFor(r, useMini), fb); alt = !!slot; }
        if (!slot) continue;
        const sc = scoreDay(d, slot) - (alt ? 1.5 : 0);
        if (!best || sc > best.sc) best = { d, slot, sc, alt };
      }
      if (!best) return false;
      const { d, slot, alt } = best;
      const block = {
        id: uid(), date: d, kind: 'routine', refId: r.id, start: slot.start, end: slot.start + slot.dur,
        title: useMini ? r.mini.name : r.name, emoji: r.emoji, color: r.color, mini: !!useMini,
        ...(alt ? { alt: fb } : {}),
      };
      blocks.push(block);
      let end = block.end;
      const shower = slot.bedtime && !alt ? 0 : showerFor(r, useMini);
      if (shower) {
        blocks.push({ id: uid(), date: d, kind: 'shower', parent: block.id, start: end, end: end + shower, title: 'Duschen', emoji: '🚿' });
        end += shower;
      }
      day[d].routinesHere.add(r.id);
      chosen.push(d);
      if (slot.bedtime) bedRoutine[d] = block;
      consume(d, block.start, end);
      return true;
    };

    while (need > 0 && placeOne(false)) need--;
    while (need > 0 && r.mini && placeOne(true)) need--;
    if (need > 0) {
      unplaced.push({ kind: 'routine', refId: r.id, title: r.name, missing: need,
        reason: fb ? '' : r.placement === 'bedtime' ? (bedtimes.length > 1 && !s.bedStack ? 'Mehrere am selben Abend: Einstellungen → Schlaf.' : 'Der Abend ist dafür zu kurz.') : 'Eine Ausweichzeit unter Gewohnheiten schafft Platz.' });
    }
  }

  // Abschalten vor dem Schlafen (umschließt ggf. die "vor dem Schlafen"-Gewohnheit)
  for (const d of dates) {
    const D = day[d];
    if (D.bed == null) continue;
    const until = (end) => blocks.find((b) => b.date === d && b.kind === 'routine' && b.end === end && b.start < end);
    const br = s.bedStack ? null : bedRoutine[d] || until(D.bed);
    let dur = br ? br.end - br.start : 0;
    if (s.bedStack) for (let b; (b = until(D.bed - dur)); ) dur += b.end - b.start;
    const total = Math.max(s.windDown, dur);
    const floor = Math.max(D.shift ? D.shift.home : -Infinity, lastEvent(d));
    const wdStart = Math.max(floor, D.bed - total);
    const wdEnd = D.bed - dur;
    if (wdEnd - wdStart >= 5) {
      blocks.push({ id: uid(), date: d, kind: 'winddown', start: wdStart, end: wdEnd, title: 'Abschalten', sub: 'Bildschirme weg, Licht dimmen', emoji: s.emojis.winddown });
    }
  }

  // ---------- 4: Aufgaben ----------
  const tasks = (p.tasks || []).filter((t) => !t.done && !t.deleted && !keptTaskIds.has(t.id))
    .sort((a, b) => (b.important - a.important) || ((a.due || '9999') < (b.due || '9999') ? -1 : (a.due || '9999') > (b.due || '9999') ? 1 : 0) || b.dur - a.dur);

  for (const t of tasks) {
    const cap = (d) => (day[d].shift ? s.taskMinShiftDay : s.taskMinFreeDay) - day[d].taskUsed;
    const options = [];
    for (const d of dates) {
      if (t.due && d > t.due) continue;
      if (day[d].rest?.task || cap(d) < t.dur) continue;
      const W = day[d].windows;
      // an freien Tagen erst ab 10 Uhr, sonst so früh wie möglich
      const late = day[d].shift ? [] : W.map(([a, b]) => [Math.max(a, OFF_DAY_FLEX_START), b]);
      const fit = [...late, ...W].find(([a, b]) => b - a >= t.dur);
      if (!fit) continue;
      options.push({ d, start: fit[0], cap: cap(d) });
    }
    if (!options.length) {
      const longest = Math.max(0, ...dates.flatMap((d) => day[d].windows.map(([a, b]) => b - a)));
      unplaced.push({
        kind: 'task', refId: t.id, title: t.title,
        reason: t.due && t.due < (nb.date > dates[0] ? nb.date : dates[0]) ? 'Mit einem neuen Datum bekommt sie wieder einen Platz.' :
          dates.every((d) => day[d].rest?.task || d < nb.date) ? 'Aufgaben ruhen im Urlaub und bei Krankheit.' :
          t.dur > longest ? 'In kleinere Schritte geteilt passt sie leichter.' :
          t.due ? 'Vor der Deadline ist alles belegt.' : 'Passt nächste Woche.',
      });
      continue;
    }
    // Wichtiges möglichst früh, Unwichtiges dorthin, wo am meisten Luft ist
    const best = t.important ? options[0] : options.sort((a, b) => b.cap - a.cap || a.d.localeCompare(b.d))[0];
    blocks.push({
      id: uid(), date: best.d, kind: 'task', refId: t.id, start: best.start, end: best.start + t.dur,
      title: t.title, emoji: t.important ? '⭐' : '•', important: !!t.important,
    });
    day[best.d].taskUsed += t.dur;
    consume(best.d, best.start, best.start + t.dur);
  }

  blocks.sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
  const nights = Object.fromEntries(dates.map((d) => [d, { bed: day[d].bed, eve: day[d].eve, wake: day[d].wake, shortBy: day[d].shortBy }]));
  return { blocks, unplaced, warnings, nights };
}

/** Wie ist die Schlafenszeit-Konstanz? (Standardabweichung in Minuten) */
export function spread(values) {
  const v = values.filter((x) => x != null);
  if (v.length < 2) return 0;
  const m = v.reduce((a, b) => a + b, 0) / v.length;
  return Math.round(Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length));
}
