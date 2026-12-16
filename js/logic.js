// Abgeleitete Daten und Aktionen, die mehrere Ansichten brauchen.

import { getState, put, putPlan, putBlocks, remove, list, get, setMeta } from './store.js';
import { planWeek, computeSleep, eventBlock, hitsEvent, restOf } from './planner.js';
import { strength } from './strength.js';
import { addDays, weekStart, today, nowMin, weekDates, uid, DAY, DAY_START } from './time.js';

export const PLACEMENTS = {
  beforeWork: 'Vor der Arbeit',
  afterWork: 'Nach der Arbeit',
  evening: 'Abends',
  lateEvening: 'Spät abends',
  bedtime: 'Vor dem Schlafen',
  flex: 'Flexibel',
  fixed: 'Feste Uhrzeit',
};

/** Rhythmus für feste Uhrzeiten */
export const EVERY = { 1: 'Jede Woche', 2: 'Alle 2 Wochen', 3: 'Alle 3 Wochen', 4: 'Alle 4 Wochen' };

/** Ausweichzeit, wenn die Wunschzeit an einem Tag nicht passt */
export const FALLBACKS = {
  none: 'Nicht ausweichen',
  afterWork: 'Direkt nach der Arbeit',
  evening: 'Abends',
  lateEvening: 'Spät abends',
};

export const COLORS = ['sage', 'sand', 'dusk', 'rose', 'sky', 'clay'];

export const FEELINGS = {
  good: { emoji: '😊', label: 'Gut', val: 1 },
  ok: { emoji: '😐', label: 'Okay', val: 0 },
  bad: { emoji: '😕', label: 'Nicht so', val: -1 },
};

export const MOODS = ['😞', '😕', '😐', '🙂', '😄'];

export function dayType(date) {
  const s = get('shifts', date);
  return s && s.type !== 'off' && s.start ? s.type : 'off';
}

/** Ruht an diesem Tag etwas (krank oder Urlaub)? { routine, task } oder null */
export const restOn = (date) => restOf(get('shifts', date), getState().settings);

function shiftHash(ws) {
  const st = getState();
  const ev = eventsHash(ws);
  return weekDates(addDays(ws, -1)).concat([addDays(ws, 7)]).map((d) => {
    const s = st.shifts[d];
    return s && !s.deleted ? `${s.type}${s.start || ''}${s.end || ''}` : '-';
  }).join('|') + '|' + JSON.stringify(planningSettingsKey(st.settings)) + (ev ? `|E${ev}` : '')
    // Die Urlaubsregeln zählen nur in Wochen mit Urlaub
    + (weekDates(ws).some((d) => get('shifts', d)?.type === 'vacation') ? `|U${+st.settings.vacationHabits}${+st.settings.vacationTasks}` : '');
}

function planningSettingsKey(s) {
  const { export: _e, calendarId: _c, theme: _t, _u, _f, vacationHabits: _vh, vacationTasks: _vt, calColors: _cc, autoCalendar: _a, geminiModel: _g, emojis: _em, timeFormat: _tf, place: _p, ...rest } = s;
  return rest;
}

export function getPlan(ws) {
  return get('plans', ws);
}

export function planIsStale(ws) {
  const p = getPlan(ws);
  return !!p && p.hash !== shiftHash(ws);
}

/** Einzelne Termine, die diese Woche betreffen (inkl. Vor- und Folgetag) */
function eventsHash(ws) {
  const a = addDays(ws, -1), b = addDays(ws, 7);
  return list('events').filter((e) => e.date >= a && e.date <= b)
    .map((e) => [e.id, e.date, e.start, e.end, e.buffer, e.title, e.emoji, e.note].join('~')).sort().join('|');
}

/** Wie haben sich Gewohnheiten je Schichtart angefühlt? */
export function feelStats() {
  const out = {};
  for (const c of list('checks')) {
    if (c.kind !== 'routine' || !c.feeling || !c.refId) continue;
    const t = dayType(c.date);
    const r = (out[c.refId] ||= {});
    const x = (r[t] ||= { sum: 0, n: 0 });
    x.sum += FEELINGS[c.feeling]?.val ?? 0;
    x.n++;
  }
  return out;
}

/** Stärke aller Gewohnheiten bis zu einem Tag: { [id]: { value, curve } | null } */
export function strengths(to = today()) {
  const plans = list('plans').filter((p) => p.blocks);
  const days = {}; // je Gewohnheit: erledigte und geplante Tage
  const of = (id) => (days[id] ||= { done: new Set(), planned: new Set() });
  const weeks = new Set(plans.map((p) => p.weekStart));
  for (const p of plans) for (const b of p.blocks) if (b.kind === 'routine') of(b.refId).planned.add(b.date);
  for (const c of list('checks')) if (c.kind === 'routine' && c.done && c.refId) of(c.refId).done.add(c.date);
  const memo = new Map();
  const counts = (d) => {
    if (!memo.has(d)) memo.set(d, weeks.has(weekStart(d)) && !restOn(d)?.routine);
    return memo.get(d);
  };
  return Object.fromEntries(list('routines').map((r) => [r.id, strength({ perWeek: r.perWeek, fixed: r.placement === 'fixed', ...of(r.id), counts, to })]));
}

/**
 * Plan (neu) erzeugen. Gesperrte (manuell angepasste) Blöcke und alles, was schon
 * vorbei ist, bleibt erhalten. `around` = Liste von Tagen: Nur diese Tage (und Tage, an
 * denen sich dadurch der Schlaf ändert) werden neu geplant, der Rest der Woche bleibt stehen.
 */
export function generatePlan(ws, { reshuffle = false, around = null } = {}) {
  const st = getState();
  const old = getPlan(ws);
  const t = today();
  const notBefore = { date: t, min: Math.ceil((nowMin() + 10) / 15) * 15 };
  const shifts = Object.fromEntries(Object.entries(st.shifts).filter(([, v]) => !v.deleted));
  const events = list('events');
  const evBlocks = events.map(eventBlock);
  const replan = around && old ? new Set(around) : null;
  if (replan) {
    const span = Array.from({ length: 9 }, (_, i) => addDays(ws, i - 1));
    const sl = computeSleep(span, shifts, st.settings, evBlocks);
    for (const d of weekDates(ws)) {
      const n = old.nights?.[d];
      if (!n || n.bed !== sl[d].bed || n.wake !== sl[d].wake) replan.add(d);
    }
  }
  const showerEnd = (b) => (old.blocks.find((x) => x.kind === 'shower' && x.parent === b.id) || b).end;
  const kept = (old?.blocks || []).filter((b) => {
    if (b.kind !== 'routine' && b.kind !== 'task') return false;
    if (b.date < t) return true;
    // Schon abgehakt (z. B. früher am Tag als geplant): bleibt stehen und zählt zum Wochenziel
    if (b.kind === 'routine' && getCheck(b.date, b.id)?.done) return true;
    if (restOf(shifts[b.date], st.settings)?.[b.kind]) return !!b.locked; // krank oder Urlaub: nur, was danach von Hand dorthin kam
    if (b.date === t && b.end <= notBefore.min) return true;
    // Ein Termin geht vor: Was darunter liegt, bekommt einen neuen Platz – auch Gesperrtes
    if (evBlocks.some((e) => hitsEvent(e, b.date, b.start, showerEnd(b)))) return false;
    return b.locked || (replan && !replan.has(b.date));
  });
  const keptIds = new Set(kept.map((b) => b.id));
  // Duschen gehört zu seiner Gewohnheit und bleibt mit ihr zusammen
  const keepBlocks = [...kept, ...(old?.blocks || []).filter((b) => b.kind === 'shower' && keptIds.has(b.parent))];
  const seed = reshuffle ? Math.floor(Math.random() * 1e9) : (old?.seed ?? 1);
  const res = planWeek({
    weekStart: ws,
    settings: st.settings,
    shifts,
    events,
    routines: list('routines'),
    tasks: list('tasks'),
    keepBlocks,
    notBefore,
    feel: feelStats(),
    seed,
  });
  // Schicht, Wege, Schlaf usw. behalten ihre Kennung: So wird im Google Kalender nur
  // geschrieben, was sich wirklich geändert hat.
  const fixedKey = (b) => (['routine', 'task', 'shower', 'event'].includes(b.kind) ? null : `${b.date}|${b.kind}|${b.title}`);
  const oldIds = new Map((old?.blocks || []).filter(fixedKey).map((b) => [fixedKey(b), b.id]));
  for (const b of res.blocks) {
    const k = fixedKey(b);
    if (k && oldIds.has(k)) { b.id = oldIds.get(k); oldIds.delete(k); }
  }
  const plan = putPlan(ws, { weekStart: ws, ...res, hash: shiftHash(ws), seed });
  if (!st.meta.onboarded) setMeta({ onboarded: true });
  return plan;
}

// ---------- Einzelne Termine ----------

/** Termine (oder Urlaub und Krankheit) ändern und die betroffenen, schon geplanten Wochen drumherum neu planen */
function changeDays(dates, change) {
  const cur = weekStart(today());
  const home = new Set(dates.map(weekStart));
  // Ein Termin am Rand der Woche kann auch den Schlaf der Nachbarwoche verschieben
  const weeks = new Set(dates.flatMap((d) => [weekStart(addDays(d, -1)), weekStart(d), weekStart(addDays(d, 1))]));
  const stale = new Map([...weeks].map((w) => [w, planIsStale(w)]));
  change();
  let planned = 0;
  for (const w of weeks) {
    if (!getPlan(w) || (!home.has(w) && (w < cur || stale.get(w)))) continue;
    if (!planIsStale(w)) continue;
    generatePlan(w, { around: stale.get(w) ? null : dates });
    if (home.has(w)) planned++;
  }
  return planned;
}

/** Termin anlegen/ändern. Gibt true zurück, wenn er schon in einem Wochenplan steht. */
export function saveEvent(id, data) {
  const old = id ? get('events', id) : null;
  const key = old ? id : uid();
  const dates = [...new Set([old?.date, data.date].filter(Boolean))];
  changeDays(dates, () => put('events', key, { id: key, ...data, deleted: false }));
  return !!getPlan(weekStart(data.date));
}

export function removeEvent(id) {
  const e = get('events', id);
  if (e) changeDays([e.date], () => remove('events', id));
}

/**
 * Urlaub oder Krankheit für mehrere Tage eintragen (oder mit `shift` einen solchen Tag wieder ändern).
 * Schon Eingeplantes macht Platz, auch von Hand Verschobenes. Gibt die Zahl der neu geplanten Wochen zurück.
 */
export function saveDays(dates, shift) {
  const t = today();
  return changeDays(dates, () => {
    for (const d of dates) {
      if (shift) put('shifts', d, { start: null, end: null, ...shift, deleted: false }); else remove('shifts', d);
      const rest = restOn(d), p = getPlan(weekStart(d));
      if (!rest || !p || d < t) continue;
      const gone = new Set(p.blocks.filter((b) => b.date === d && rest[b.kind] && !getCheck(d, b.id)?.done).map((b) => b.id));
      if (gone.size) putBlocks(p.weekStart, p.blocks.filter((b) => !gone.has(b.id) && !gone.has(b.parent)));
    }
  });
}

/** Termine zwischen zwei Tagen (einschließlich), nach Zeit sortiert */
export function eventsBetween(from, to) {
  return list('events').filter((e) => e.date >= from && e.date <= to)
    .sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
}

/** Symbol-Schlüssel eines festen Blocks (für einstellbare Emojis) */
function emojiKey(b) {
  if (b.kind === 'commute') return b.title === 'Heimweg' ? 'commuteHome' : 'commuteTo';
  return { prep: 'prep', shift: 'shift', winddown: 'winddown' }[b.kind] || null;
}

/** Geänderte Symbole in die Wochenpläne ab dieser Woche übernehmen (ohne neu zu planen) */
export function applyEmojis() {
  const E = getState().settings.emojis;
  const from = weekStart(today());
  for (const p of list('plans')) {
    if (!p.weekStart || p.weekStart < from) continue;
    let changed = false;
    const blocks = p.blocks.map((b) => {
      const k = emojiKey(b);
      if (!k || !E[k] || b.emoji === E[k]) return b;
      changed = true;
      return { ...b, emoji: E[k] };
    });
    if (changed) putBlocks(p.weekStart, blocks);
  }
}

/** Block ändern. Ein zugehöriger Dusch-Block wandert mit. */
export function updateBlock(ws, blockId, patch) {
  const p = getPlan(ws);
  if (!p) return;
  const cur = p.blocks.find((b) => b.id === blockId);
  if (!cur) return;
  const next = { ...cur, ...patch, locked: true };
  const blocks = p.blocks.map((b) => {
    if (b.id === blockId) return next;
    if (b.kind === 'shower' && b.parent === blockId) return { ...b, date: next.date, start: next.end, end: next.end + (b.end - b.start), locked: true };
    return b;
  });
  putBlocks(ws, blocks);
}

export function removeBlock(ws, blockId) {
  const p = getPlan(ws);
  if (!p) return;
  putBlocks(ws, p.blocks.filter((b) => b.id !== blockId && b.parent !== blockId));
}

/** Gibt es nach diesem Block eine Duschzeit? */
export function showerOf(plan, blockId) {
  return plan?.blocks.find((b) => b.kind === 'shower' && b.parent === blockId) || null;
}

/** Duschzeit nach einer Gewohnheit an- oder abwählen */
export function setShower(ws, blockId, on, dur = 20) {
  const p = getPlan(ws);
  if (!p) return;
  const b = p.blocks.find((x) => x.id === blockId);
  if (!b) return;
  let blocks = p.blocks.filter((x) => !(x.kind === 'shower' && x.parent === blockId));
  if (on) {
    blocks.push({ id: uid(), date: b.date, kind: 'shower', parent: b.id, start: b.end, end: b.end + dur, title: 'Duschen', emoji: '🚿', locked: true });
  }
  putBlocks(ws, blocks.map((x) => (x.id === blockId ? { ...x, locked: true } : x)));
}

/** Gelöschte Gewohnheit oder Aufgabe auch aus den Plänen nehmen: alles ab jetzt, was nicht erledigt ist */
export function unplan(refId) {
  const t = today(), n = nowMin();
  for (const p of list('plans')) {
    const gone = new Set(p.blocks.filter((b) => b.refId === refId && (b.date > t || (b.date === t && b.end > n)) && !getCheck(b.date, b.id)?.done).map((b) => b.id));
    if (gone.size) putBlocks(p.weekStart, p.blocks.filter((b) => !gone.has(b.id) && !gone.has(b.parent)));
  }
}

/**
 * Was aus einem Plan in den Kalender gehört (Google und .ics), gemäß den Einstellungen.
 * `remind` = Minuten vorher erinnern; bei Terminen rechtzeitig vor der freigehaltenen Zeit.
 */
export function calendarBlocks(plan) {
  const ex = getState().settings.export;
  const ahead = { routine: 10, task: 10, winddown: 0 };
  return plan.blocks
    .map((b) => (b.kind === 'sleep' ? { ...b, id: `${b.id}-bed`, kind: 'bedtime', title: 'Schlafenszeit', end: b.start + 15, emoji: '🌙' } : b))
    .filter((b) => ex[b.kind])
    .map((b) => ({ ...b, remind: b.kind === 'event' ? (b.buffer || 0) + 15 : ahead[b.kind] }));
}

/** Blöcke eines Tages. Der Schlafblock des Vortags liefert die Aufstehzeit. */
export function blocksOn(date) {
  const of = (d) => {
    const p = getPlan(weekStart(d));
    // Woche noch nicht geplant: wenigstens die eingetragenen Termine zeigen
    return p ? p.blocks.filter((b) => b.date === d) : eventsBetween(d, d).map(eventBlock);
  };
  // Der Tag geht bis 4 Uhr: Termine kurz nach Mitternacht zählen noch zum Abend davor
  const night = (b) => b.kind === 'event' && b.start < DAY_START;
  const late = of(addDays(date, 1)).filter(night).map((b) => ({ ...b, start: b.start + DAY, end: b.end + DAY, on: date }));
  return [...of(date).filter((b) => !night(b)), ...late];
}

export function nightOf(date) {
  const p = getPlan(weekStart(date));
  return p?.nights?.[date] || null;
}

// ---------- Check-ins ----------

const checkKey = (date, blockId) => `${date}|${blockId}`;

export function getCheck(date, blockId) { return get('checks', checkKey(date, blockId)); }

export function setCheck(block, patch) {
  const key = checkKey(block.date, block.id);
  put('checks', key, {
    date: block.date, blockId: block.id, kind: block.kind, refId: block.refId,
    title: block.title, mini: !!block.mini, ...patch,
  });
  if (block.kind === 'task' && block.refId && 'done' in patch) {
    const t = get('tasks', block.refId);
    if (t) put('tasks', t.id, { done: !!patch.done, doneAt: patch.done ? Date.now() : null });
  }
}

export function getDay(date) { return get('days', date) || {}; }
export function setDay(date, patch) { put('days', date, { date, ...patch }); }

/** Wo ist eine Aufgabe in der aktuellen/nächsten Woche eingeplant? */
export function taskSchedule(taskId) {
  const t = today();
  for (const ws of [weekStart(t), addDays(weekStart(t), 7)]) {
    const b = getPlan(ws)?.blocks.find((x) => x.kind === 'task' && x.refId === taskId);
    if (b) return b;
  }
  return null;
}
