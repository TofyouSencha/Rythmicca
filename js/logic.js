// Abgeleitete Daten und Aktionen, die mehrere Ansichten brauchen.

import { getState, put, putPlan, putBlocks, remove, list, get, setMeta, joinRoutines } from './store.js';
import { spontanBlock } from './merge.js';
import { planWeek, goalOf, computeSleep, eventBlock, hitsEvent, restOf, fixedOn, occursOn, occurrences, yieldsToWork } from './planner.js';
import { strength } from './strength.js';
import { DEFAULT_SHOWER } from './settings-defaults.js';
import { addDays, weekStart, today, nowMin, weekDates, toMin, hhmm, fmtDateShort, uid, DAY, DAY_START, WEEKDAYS } from './time.js';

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
  const { export: _e, calendarId: _c, theme: _t, _u, _f, vacationHabits: _vh, vacationTasks: _vt, weather: _w, tiles1: _1, tiles2: _2, tiles3: _3, calColors: _cc, autoCalendar: _a, geminiModel: _g, emojis: _em, timeFormat: _tf, place: _p, ...rest } = s;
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
  return occurrences(list('events'), a, b)
    .map((e) => [e.id, e.date, e.start, e.end, e.buffer, e.title, e.emoji, e.note, ...(e.overWork ? ['w'] : [])].join('~')).sort().join('|');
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
  const events = eventsBetween(addDays(ws, -1), addDays(ws, 7));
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
    // Läuft gerade, oder die feste Uhrzeit ist gleich da: nicht mehr wegplanen
    if (b.date === t && b.start < (b.fixed ? notBefore.min : nowMin() + 1)) {
      const r = b.kind === 'routine' && get('routines', b.refId);
      return b.kind === 'task' || (!!r?.active && (r.placement !== 'fixed' || (toMin(r.time) === b.start && fixedOn(r, t))));
    }
    return b.locked || (replan && !replan.has(b.date));
  });
  // Spontan geschafft, als es noch keinen Plan gab
  for (const b of spontanOn(weekDates(ws))) if (!kept.some((k) => k.id === b.id)) kept.push(b);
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

/** Mehrere Termine auf einmal schreiben: [[id, Datensatz], …]. Neu geplant werden nur Tage, an denen sich etwas ändert. */
function writeEvents(writes) {
  const dates = new Set();
  const days = list('plans').filter((p) => p.weekStart >= weekStart(today())).flatMap((p) => weekDates(p.weekStart));
  const at = (e, d) => (e && !e.deleted && occursOn(e, d) ? JSON.stringify([e.start, e.end, e.buffer, e.title, e.emoji, e.note, !!e.overWork]) : '');
  for (const [id, next] of writes) {
    const old = get('events', id);
    for (const e of [old, next]) if (e && !e.deleted && !e.repeat) dates.add(e.date);
    if (old?.repeat || next.repeat) for (const d of days) if (at(old, d) !== at(next, d)) dates.add(d);
  }
  return changeDays([...dates], () => { for (const [id, e] of writes) put('events', id, e); });
}

/** Ab wann eine Serie noch änderbar ist: heute, oder morgen, wenn der heutige Termin schon begonnen hat */
function openFrom(e) {
  const t = today();
  return occursOn(e, t) && toMin(e.start) <= nowMin() ? addDays(t, 1) : t;
}

/** Serie mit dem Tag vor `from` enden lassen. Was war, bleibt in den Wochenplänen stehen. */
function endBefore(e, from) {
  const until = [e.repeat.until, addDays(from, -1)].filter(Boolean).sort()[0];
  const ended = { ...e, repeat: { ...e.repeat, until } };
  return nextOf(ended, e.date) ? ended : { ...e, deleted: true };
}

/** Nächster Tag, an dem ein Termin stattfindet, ab `from` (einschließlich), oder null */
export function nextOf(e, from = today()) {
  const start = e.date > from ? e.date : from;
  for (let i = 0; i < 400; i++) { const d = addDays(start, i); if (occursOn(e, d)) return d; }
  return null;
}

/** "Jeden Tag", "Jede Woche: Di, Do", "Alle 2 Wochen: Mo bis Sa, 31. Jan" */
export function repeatText(e) {
  const r = e.repeat;
  if (!r) return '';
  const all = !r.days?.length || r.days.length === 7;
  const head = all && r.every === 1 ? 'Jeden Tag' : `${EVERY[r.every]}${all ? '' : `: ${[...r.days].sort().map((i) => WEEKDAYS[i]).join(', ')}`}`;
  return head + (r.until ? ` bis ${fmtDateShort(r.until)}` : '');
}

/**
 * Termin oder Serie anlegen/ändern. Gibt true zurück, wenn er schon in einem Wochenplan steht.
 * Läuft eine Serie schon, endet sie und eine neue beginnt: Änderungen gelten nur nach vorn.
 * `instead` = { id, date }: Der neue Termin ersetzt diesen einen Tag einer Serie.
 */
export function saveEvent(id, data, { instead = null } = {}) {
  const old = id ? get('events', id) : null;
  const key = old ? id : uid();
  const rec = { overWork: false, ...data, id: key, repeat: data.repeat || null, deleted: false };
  const writes = [];
  if (instead) writes.push([instead.id, withSkip(get('events', instead.id), instead.date)]);
  const from = old ? openFrom(old) : today();
  if (rec.repeat) {
    // Der Takt ("alle 2 Wochen") hängt am ursprünglichen Beginn
    rec.repeat = { ...rec.repeat, anchor: old?.repeat && old.date === data.date ? old.repeat.anchor : weekStart(data.date) };
    if (rec.date < from) rec.date = from;
  }
  const same = old?.repeat && rec.repeat && ['title', 'emoji', 'start', 'end', 'buffer', 'note', 'overWork'].every((k) => (old[k] || '') === (rec[k] || ''))
    && old.date === data.date && old.repeat.every === rec.repeat.every && String(old.repeat.days) === String(rec.repeat.days);
  if (same) writes.push([key, { ...rec, date: old.date }]); // nur Ende oder ausgelassene Tage
  else if (old && old.date < from && (old.repeat || rec.repeat)) {
    if (old.repeat) writes.push([id, endBefore(old, from)]);
    const k = uid();
    writes.push([k, { ...rec, id: k }]);
  } else writes.push([key, rec]);
  const planned = writeEvents(writes);
  return rec.repeat ? planned > 0 : !!getPlan(weekStart(data.date));
}

const withSkip = (e, date) => ({ ...e, repeat: { ...e.repeat, skip: [...new Set([...(e.repeat.skip || []), date])].sort() } });

/** Einen einzelnen Tag einer Serie auslassen */
export function skipEvent(id, date) {
  const e = get('events', id);
  if (e?.repeat) writeEvents([[id, withSkip(e, date)]]);
}

/** Termin löschen. Von einer laufenden Serie bleibt stehen, was schon war. */
export function removeEvent(id) {
  const e = get('events', id);
  if (!e) return;
  const from = e.repeat && openFrom(e);
  writeEvents([[id, e.repeat && e.date < from ? endBefore(e, from) : { ...e, deleted: true }]]);
}

// ---------- Gewohnheiten mit fester Uhrzeit, Doppelte ----------

/** Wochenpläne ab dieser Woche neu planen. Gibt ihre Anzahl zurück. */
export function replanAll() {
  const weeks = list('plans').map((p) => p.weekStart).filter((w) => w && w >= weekStart(today())).sort();
  for (const w of weeks) generatePlan(w);
  return weeks.length;
}

/** Doppelte Gewohnheit auflösen: `goneId` geht in `keepId` auf, mit allen Haken und allem Feedback */
export function joinHabits(keepId, goneId) {
  joinRoutines(keepId, goneId);
  replanAll();
}

/**
 * Aus einer Gewohnheit mit fester Uhrzeit wird ein Termin, der sich wiederholt. Einzeln angeklickte
 * Tage werden einzelne Termine. Haken und Feedback bleiben für den Rückblick erhalten.
 */
export function habitToEvent(r) {
  const t = today(), start = toMin(r.time), end = start + r.minDur;
  const doneToday = list('checks').some((c) => c.refId === r.id && c.date === t && c.done);
  const from = end <= nowMin() || doneToday ? addDays(t, 1) : t;
  const base = { title: r.name, emoji: r.emoji, start: r.time, end: hhmm(end), buffer: 0, note: '', overWork: false, deleted: false };
  const writes = [];
  const add = (o) => { const id = uid(); writes.push([id, { ...base, ...o, id }]); };
  const every = Number(r.every ?? 1);
  if (every >= 1) {
    add({ date: from, repeat: { every, days: r.days?.length === 7 ? [] : [...(r.days || [])].sort(), until: null,
      skip: (r.skip || []).filter((d) => d >= from), anchor: r.anchor || weekStart(from) } });
  }
  for (const d of r.dates || []) if (d >= from) add({ date: d, repeat: null });
  remove('routines', r.id);
  unplan(r.id);
  writeEvents(writes);
  // Der Hinweis "fällt aus" gehört zur Gewohnheit, die es nicht mehr gibt
  for (const p of list('plans')) if (p.weekStart >= weekStart(t) && p.unplaced?.some((u) => u.refId === r.id)) generatePlan(p.weekStart);
  return writes.length;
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

/** Termine zwischen zwei Tagen (einschließlich), nach Zeit sortiert. Serien aufgelöst; `all` = auch, was wegen Arbeit ausfällt */
export function eventsBetween(from, to, { all = false } = {}) {
  const st = getState();
  return occurrences(list('events'), from, to).filter((e) => all || !yieldsToWork(e, st.shifts, st.settings))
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
  // Auf einen anderen Tag verschoben: Häkchen, Gefühl und Blume wandern mit
  const c = next.date !== cur.date && getCheck(cur.date, blockId);
  if (c) { put('checks', checkKey(next.date, blockId), { ...c, date: next.date }); remove('checks', checkKey(cur.date, blockId)); }
}

export function removeBlock(ws, blockId) {
  const p = getPlan(ws);
  if (!p) return;
  const b = p.blocks.find((x) => x.id === blockId);
  if (b?.kind === 'routine') remove('checks', checkKey(b.date, blockId));
  putBlocks(ws, p.blocks.filter((b) => b.id !== blockId && b.parent !== blockId));
}

/** Heute reicht die Mini-Version. `on` = false: doch wieder die volle Einheit */
export function setMini(ws, blockId, on) {
  const b = getPlan(ws)?.blocks.find((x) => x.id === blockId), r = b && get('routines', b.refId);
  if (!r?.mini || !!b.mini === on) return;
  const sh = { ...DEFAULT_SHOWER, ...r.shower };
  updateBlock(ws, blockId, on
    ? { mini: true, title: r.mini.name, end: b.start + r.mini.dur, full: { title: b.title, dur: b.end - b.start, shower: !!showerOf(getPlan(ws), blockId) } }
    : { mini: false, title: b.full?.title || r.name, end: b.start + (b.full?.dur || r.minDur), full: null });
  setShower(ws, blockId, on ? sh.mini : b.full ? b.full.shower : sh.full, sh.dur);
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
    // Woche noch nicht geplant: wenigstens die eingetragenen Termine und spontan Geschafftes zeigen
    return p ? p.blocks.filter((b) => b.date === d) : [...eventsBetween(d, d).map(eventBlock), ...spontanOn([d])].sort((a, b) => a.start - b.start);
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
  const key = checkKey(block.date, block.id), cur = getCheck(block.date, block.id);
  // Voll oder Mini: so wie beim Abhaken angegeben, davor wie geplant
  const mini = !!(cur?.done && patch.done !== false ? cur : block).mini;
  // Nicht mehr erledigt: Die Blume verschwindet. Neu erledigt: Der Zeitpunkt bestimmt ihren Platz.
  const extra = 'done' in patch && !patch.done ? { flower: null, doneAt: null } : patch.done && !cur?.done ? { doneAt: Date.now() } : {};
  put('checks', key, {
    date: block.date, blockId: block.id, kind: block.kind, refId: block.refId,
    title: block.title, mini, ...extra, ...patch,
    ...(block.spontan ? { spontan: { start: block.start, end: block.end, emoji: block.emoji, color: block.color } } : {}),
  });
  if (block.kind === 'task' && block.refId && 'done' in patch) {
    const t = get('tasks', block.refId);
    if (t) toggleTask(t.id, !!patch.done);
  }
}

/** Aufgabe abhaken oder wieder öffnen. Wieder offen: Was für sie gepflanzt war, verschwindet. */
export function toggleTask(id, done) {
  put('tasks', id, done ? { done: true, doneAt: Date.now() } : { done: false, doneAt: null, flower: null });
}

/** Ist jede geplante Gewohnheit dieser Woche abgehakt? */
export function weekDone(ws) {
  const b = (getPlan(ws)?.blocks || []).filter((x) => x.kind === 'routine');
  return b.some((x) => !x.spontan) && b.every((x) => getCheck(x.date, x.id)?.done);
}

// ---------- Spontan Geschafftes ----------

/** Spontane Einträge an diesen Tagen, gebaut aus ihren Häkchen */
export function spontanOn(dates) {
  return list('checks').filter((c) => c.spontan && c.done && dates.includes(c.date)).map(spontanBlock);
}

export const findSpontan = (id) => { const c = list('checks').find((x) => x.spontan && x.blockId === id); return c ? spontanBlock(c) : null; };

/** Übliche Dauer einer Gewohnheit. Ohne eigene Mini-Version sind es 15 Minuten. */
export const usualDur = (refId, mini) => { const r = get('routines', refId); return mini ? r?.mini?.dur || 15 : r?.minDur || 30; };

/** Heute eingeplant und noch nicht abgehakt: Dann wird dieser Block abgehakt, statt einen zweiten anzulegen */
export const openToday = (refId) => blocksOn(today()).find((b) => b.kind === 'routine' && b.refId === refId && !getCheck(b.date, b.id)?.done) || null;

/** Nicht geplant und trotzdem geschafft: ein fester, schon abgehakter Block, der jetzt endet */
export function addSpontan(refId) {
  const r = get('routines', refId), date = today(), ws = weekStart(date);
  if (!r) return null;
  const end = Math.max(DAY_START + 5, Math.round(nowMin() / 5) * 5), start = Math.max(DAY_START, end - usualDur(refId, false));
  const b = { id: uid(), date, kind: 'routine', refId, title: r.name, emoji: r.emoji, color: r.color, start, end, spontan: true, locked: true };
  const p = getPlan(ws);
  if (p) putBlocks(ws, [...p.blocks, b]);
  setCheck(b, { done: true, skipped: false, mini: false });
  return b;
}

/** Uhrzeit oder Dauer eines spontanen Eintrags ändern. Gibt den neuen Block zurück. */
export function changeSpontan(b, patch) {
  const next = { ...b, ...patch }, ws = weekStart(b.date), p = getPlan(ws);
  if (p) putBlocks(ws, p.blocks.map((x) => (x.id === b.id ? { ...x, ...patch } : x)));
  setCheck(next, {});
  return next;
}

export function removeSpontan(b) {
  const ws = weekStart(b.date), p = getPlan(ws);
  remove('checks', checkKey(b.date, b.id));
  if (p) putBlocks(ws, p.blocks.filter((x) => x.id !== b.id && x.parent !== b.id));
}

/**
 * Durch den spontanen Eintrag steht die Gewohnheit diese Woche öfter im Plan als gewünscht:
 * das nächste noch offene Mal, das dafür entfallen kann. Sonst null.
 */
export function spareFor(b) {
  const ws = weekStart(b.date), r = get('routines', b.refId), t = today(), n = nowMin();
  if (!r?.active || r.placement === 'fixed') return null;
  const all = (getPlan(ws)?.blocks || []).filter((x) => x.kind === 'routine' && x.refId === b.refId);
  const done = all.filter((x) => getCheck(x.date, x.id)?.done).length;
  const open = all.filter((x) => !getCheck(x.date, x.id)?.done && (x.date > t || (x.date === t && x.end > n)));
  const rest = weekDates(ws).filter((d) => restOn(d)?.routine).length;
  return open.length && done + open.length > goalOf(r, rest) ? open[0] : null;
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
