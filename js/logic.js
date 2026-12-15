// Abgeleitete Daten und Aktionen, die mehrere Ansichten brauchen.

import { getState, put, list, get, setMeta } from './store.js';
import { planWeek } from './planner.js';
import { addDays, weekStart, today, nowMin, weekDates } from './time.js';

export const PLACEMENTS = {
  beforeWork: 'Vor der Arbeit',
  afterWork: 'Nach der Arbeit',
  evening: 'Abends',
  bedtime: 'Vor dem Schlafen',
  flex: 'Flexibel',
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

export function shiftHash(ws) {
  const st = getState();
  return weekDates(addDays(ws, -1)).concat([addDays(ws, 7)]).map((d) => {
    const s = st.shifts[d];
    return s && !s.deleted ? `${s.type}${s.start || ''}${s.end || ''}` : '-';
  }).join('|') + '|' + JSON.stringify(planningSettingsKey(st.settings));
}

function planningSettingsKey(s) {
  const { export: _e, calendarId: _c, theme: _t, _u, ...rest } = s;
  return rest;
}

export function getPlan(ws) {
  return get('plans', ws);
}

export function planIsStale(ws) {
  const p = getPlan(ws);
  return !!p && p.hash !== shiftHash(ws);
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

/**
 * Plan (neu) erzeugen. Gesperrte (manuell angepasste) Blöcke und alles, was schon
 * vorbei ist, bleibt erhalten.
 */
export function generatePlan(ws, { reshuffle = false } = {}) {
  const st = getState();
  const old = getPlan(ws);
  const t = today();
  const notBefore = { date: t, min: Math.ceil((nowMin() + 10) / 15) * 15 };
  const keepBlocks = (old?.blocks || []).filter((b) =>
    (b.kind === 'routine' || b.kind === 'task') &&
    (b.locked || b.date < t || (b.date === t && b.end <= notBefore.min)));
  const seed = reshuffle ? Math.floor(Math.random() * 1e9) : (old?.seed ?? 1);
  const res = planWeek({
    weekStart: ws,
    settings: st.settings,
    shifts: Object.fromEntries(Object.entries(st.shifts).filter(([, v]) => !v.deleted)),
    routines: list('routines'),
    tasks: list('tasks'),
    keepBlocks,
    notBefore,
    feel: feelStats(),
    seed,
  });
  const plan = put('plans', ws, {
    weekStart: ws, ...res, hash: shiftHash(ws), generatedAt: Date.now(), seed, exportedAt: null,
  });
  if (!st.meta.onboarded) setMeta({ onboarded: true });
  return plan;
}

export function updateBlock(ws, blockId, patch) {
  const p = getPlan(ws);
  if (!p) return;
  let blocks = p.blocks.map((b) => (b.id === blockId ? { ...b, ...patch, locked: true } : b));
  blocks.sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
  put('plans', ws, { blocks, exportedAt: null });
}

export function removeBlock(ws, blockId) {
  const p = getPlan(ws);
  if (!p) return;
  put('plans', ws, { blocks: p.blocks.filter((b) => b.id !== blockId), exportedAt: null });
}

export function addBlock(ws, block) {
  const p = getPlan(ws);
  if (!p) return;
  const blocks = [...p.blocks, { ...block, locked: true }].sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
  put('plans', ws, { blocks, exportedAt: null });
}

/** Blöcke eines Tages. Der Schlafblock des Vortags liefert die Aufstehzeit. */
export function blocksOn(date) {
  const p = getPlan(weekStart(date));
  return p ? p.blocks.filter((b) => b.date === date) : [];
}

export function nightOf(date) {
  const p = getPlan(weekStart(date));
  return p?.nights?.[date] || null;
}

// ---------- Check-ins ----------

export function checkKey(date, blockId) { return `${date}|${blockId}`; }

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
