// Abgeleitete Daten und Aktionen, die mehrere Ansichten brauchen.

import { getState, put, list, get, setMeta } from './store.js';
import { planWeek } from './planner.js';
import { addDays, weekStart, today, nowMin, weekDates, uid } from './time.js';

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

export function shiftHash(ws) {
  const st = getState();
  return weekDates(addDays(ws, -1)).concat([addDays(ws, 7)]).map((d) => {
    const s = st.shifts[d];
    return s && !s.deleted ? `${s.type}${s.start || ''}${s.end || ''}` : '-';
  }).join('|') + '|' + JSON.stringify(planningSettingsKey(st.settings));
}

function planningSettingsKey(s) {
  const { export: _e, calendarId: _c, theme: _t, _u, calColors: _cc, autoCalendar: _a, geminiModel: _g, emojis: _em, ...rest } = s;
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
  const kept = (old?.blocks || []).filter((b) =>
    (b.kind === 'routine' || b.kind === 'task') &&
    (b.locked || b.date < t || (b.date === t && b.end <= notBefore.min)));
  const keptIds = new Set(kept.map((b) => b.id));
  // Duschen gehört zu seiner Gewohnheit und bleibt mit ihr zusammen
  const keepBlocks = [...kept, ...(old?.blocks || []).filter((b) => b.kind === 'shower' && keptIds.has(b.parent))];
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

/** Symbol-Schlüssel eines festen Blocks (für einstellbare Emojis) */
export function emojiKey(b) {
  if (b.kind === 'commute') return b.title === 'Heimweg' ? 'commuteHome' : 'commuteTo';
  return { prep: 'prep', shift: 'shift', winddown: 'winddown' }[b.kind] || null;
}

/** Geänderte Symbole in die Wochenpläne ab dieser Woche übernehmen (ohne neu zu planen) */
export function applyEmojis() {
  const E = getState().settings.emojis || {};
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
    if (changed) put('plans', p.weekStart, { blocks });
  }
}

const byTime = (a, b) => a.date.localeCompare(b.date) || a.start - b.start;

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
  }).sort(byTime);
  put('plans', ws, { blocks, exportedAt: null });
}

export function removeBlock(ws, blockId) {
  const p = getPlan(ws);
  if (!p) return;
  put('plans', ws, { blocks: p.blocks.filter((b) => b.id !== blockId && b.parent !== blockId), exportedAt: null });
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
  blocks = blocks.map((x) => (x.id === blockId ? { ...x, locked: true } : x)).sort(byTime);
  put('plans', ws, { blocks, exportedAt: null });
}

export function addBlock(ws, block) {
  const p = getPlan(ws);
  if (!p) return;
  const blocks = [...p.blocks, { ...block, locked: true }].sort(byTime);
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
