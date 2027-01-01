// Abgeleitete Daten und Aktionen, die mehrere Ansichten brauchen.

import { getState, put, putPlan, putBlocks, remove, list, get, setMeta, joinRoutines, setSettings, setOutdated } from './store.js';
import { spontanBlock } from './merge.js';
import { planWeek, goalOf, computeSleep, sleepSpan, eventBlock, hitsEvent, restOf, fixedOn, occursOn, occurrences, yieldsToWork, showerFor, fallbackOf } from './planner.js';
import { freeWindows, workOf, findStart, reorder } from './reorder.js';
import { strength } from './strength.js';
import { DEFAULT_SHOWER } from './settings-defaults.js';
import { position } from './astro.js';
import { meteorNight } from './meteors.js';
import { addDays, weekStart, today, nowMin, weekDates, toMin, hhmm, fmt, fmtClock, fmtDateShort, uid, DAY, DAY_START, WEEKDAYS, weekdayIdx } from './time.js';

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

/**
 * Ein früher Dienst am Dienstag danach kann über den sanften Übergang schon die Sonntagnacht verschieben.
 * Nur dann steht er mit in der Prüfsumme: So bleiben alle anderen Pläne gültig.
 */
function sundayShift(ws) {
  const { shifts, settings: s } = getState();
  if (!s.gentleShift) return '';
  const span = sleepSpan(ws), sun = span[7], live = Object.fromEntries(span.map((d) => [d, shifts[d]?.deleted ? undefined : shifts[d]]));
  const ev = eventsBetween(span[0], span[9]).map(eventBlock);
  const a = computeSleep(span, live, s, ev)[sun].bed, b = computeSleep(span.slice(0, 9), live, s, ev.filter((e) => e.date < span[9]))[sun].bed;
  return a === b ? '' : `|S${a}`;
}

function shiftHash(ws) {
  const st = getState();
  const ev = eventsHash(ws);
  return weekDates(addDays(ws, -1)).concat([addDays(ws, 7)]).map((d) => {
    const s = st.shifts[d];
    return s && !s.deleted ? `${s.type}${s.start || ''}${s.end || ''}` : '-';
  }).join('|') + '|' + JSON.stringify(planningSettingsKey(st.settings)) + (ev ? `|E${ev}` : '')
    // Die Urlaubsregeln zählen nur in Wochen mit Urlaub
    + (weekDates(ws).some((d) => get('shifts', d)?.type === 'vacation') ? `|U${+st.settings.vacationHabits}${+st.settings.vacationTasks}` : '')
    + sundayShift(ws);
}

// Bis v1.30 fehlte in der Prüfsumme der Sonntag der Woche selbst. Er steht jetzt am Ende.
const sundayKey = (ws) => { const x = get('shifts', addDays(ws, 6)); return `|So${x ? `${x.type}${x.start || ''}${x.end || ''}` : '-'}`; };
const planHash = (ws) => shiftHash(ws) + sundayKey(ws);

/** Steht am Sonntag im Plan dieselbe Schicht wie im Schichtplan? */
function sundayFits(p) {
  const d = addDays(p.weekStart, 6), x = get('shifts', d), b = p.blocks?.find((o) => o.kind === 'shift' && o.date === d);
  return isShift(x) ? !!b && hhmm(b.start) === hhmm(toMin(x.start)) && hhmm(b.end) === hhmm(toMin(x.end)) : !b;
}
const isShift = (x) => !!(x && x.type !== 'off' && x.start && x.end);

function planningSettingsKey(s) {
  const { export: _e, calendarId: _c, theme: _t, _u, _f, vacationHabits: _vh, vacationTasks: _vt, weather: _w, meteors: _me, quickAdd: _q, caffeine: _caf, calColors: _cc, autoCalendar: _a, geminiModel: _g, emojis: _em, timeFormat: _tf, place: _p, workToSleep, bedStack, ...rest } = s;
  for (const k of Object.keys(rest)) if (k.startsWith('tiles')) delete rest[k]; // Anordnung der Kacheln
  return { ...rest, ...(workToSleep == null ? {} : { workToSleep }), ...(bedStack ? { bedStack } : {}) }; // noch nie eingestellt: ältere Pläne bleiben gültig
}

export function getPlan(ws) {
  return get('plans', ws);
}

export function planIsStale(ws) {
  const p = getPlan(ws);
  if (!p || p.hash === planHash(ws)) return false;
  return p.hash?.includes('|So') || p.hash !== shiftHash(ws) || !sundayFits(p); // Pläne von vor v1.31 bleiben gültig, wenn sie stimmen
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
 * vorbei ist, bleibt erhalten; nur verpasste Aufgaben bekommen einen neuen Platz. `around` = Liste von Tagen: Nur diese Tage (und Tage, an
 * denen sich dadurch der Schlaf ändert) werden neu geplant, der Rest der Woche bleibt stehen.
 */
export function generatePlan(ws, { reshuffle = false, around = null } = {}) {
  const st = getState();
  const old = getPlan(ws);
  const t = today();
  const notBefore = { date: t, min: Math.ceil((nowMin() + 10) / 15) * 15 };
  const shifts = Object.fromEntries(Object.entries(st.shifts).filter(([, v]) => !v.deleted));
  const events = eventsBetween(addDays(ws, -1), addDays(ws, 8));
  const evBlocks = events.map(eventBlock);
  const replan = around && old ? new Set(around) : null;
  if (replan) {
    const sl = computeSleep(sleepSpan(ws), shifts, st.settings, evBlocks);
    for (const d of weekDates(ws)) {
      const n = old.nights?.[d];
      if (!n || n.bed !== sl[d].bed || n.wake !== sl[d].wake) replan.add(d);
    }
  }
  const showerEnd = (b) => (old.blocks.find((x) => x.kind === 'shower' && x.parent === b.id) || b).end;
  const kept = (old?.blocks || []).filter((b) => {
    if (b.kind !== 'routine' && b.kind !== 'task') return false;
    if (!replan && ws >= weekStart(t) && missedTask(b)) return false; // nicht geschafft: bekommt einen neuen Platz
    if (b.date < t) return true;
    if (b.kind === 'task' && !b.locked && pastDue(b)) return false; // Deadline nachgetragen oder vorgezogen: bekommt einen neuen Platz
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
  // Jede Aufgabe steht nur einmal im Plan: Was schon in einer anderen Woche liegt, bleibt dort. Nur beim Planen
  // der ganzen Woche rückt eine Aufgabe aus einer späteren Woche hierher vor (tidyTasks nimmt sie dann dort heraus).
  const coming = comingPlans();
  const heldElsewhere = (id) => taskBlocks(id, coming).some((b) => upcoming(b) && !pastDue(b) && weekStart(b.date) !== ws && (replan || b.locked || b.date < ws));
  const seed = reshuffle ? Math.floor(Math.random() * 1e9) : (old?.seed ?? 1);
  const res = planWeek({
    weekStart: ws,
    settings: st.settings,
    shifts,
    events,
    routines: list('routines'),
    tasks: list('tasks').filter((x) => !heldElsewhere(x.id)),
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
  const plan = putPlan(ws, { weekStart: ws, ...res, hash: planHash(ws), seed });
  if (!st.meta.onboarded) setMeta({ onboarded: true });
  return tidyTasks() ? getPlan(ws) : plan;
}

// ---------- Aufgaben im Plan: nur einmal und nie nach der Deadline ----------

const upcoming = (b) => b.date > today() || (b.date === today() && b.end > nowMin());

/** Aufgabe noch offen, obwohl ihre Zeit vorbei ist? */
const missedTask = (b) => b.kind === 'task' && !upcoming(b) && !(get('tasks', b.refId)?.done ?? true);

/** Liegt der Block einer offenen Aufgabe nach ihrer Deadline? */
function pastDue(b) {
  const t = get('tasks', b.refId);
  return !!t?.due && !t.done && b.date > t.due;
}

/** Wochenpläne ab dieser Woche. Vergangene bleiben für immer gespeichert: Wer viele Aufgaben durchgeht, holt sie nur einmal. */
function comingPlans() {
  const from = weekStart(today());
  return list('plans').filter((p) => p.weekStart >= from);
}

/** Alle Blöcke einer Aufgabe ab dieser Woche, der früheste zuerst */
function taskBlocks(id, plans = comingPlans()) {
  return plans.flatMap((p) => p.blocks.filter((b) => b.kind === 'task' && b.refId === id))
    .sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
}

function dropBlocks(ids) {
  for (const p of list('plans')) if (p.blocks?.some((b) => ids.has(b.id))) putBlocks(p.weekStart, p.blocks.filter((b) => !ids.has(b.id)));
}

/**
 * Doppelt Eingeplantes und alles nach der Deadline aus den kommenden Wochen nehmen. Was von Hand hinter die
 * Deadline gelegt wurde, bleibt. Wer dadurch gar keinen Platz mehr hat, bekommt einen neuen. Gibt zurück, ob sich etwas geändert hat.
 */
export function tidyTasks() {
  const drop = new Set(), again = [], plans = comingPlans();
  for (const t of list('tasks')) {
    const all = taskBlocks(t.id, plans);
    if (t.done) {
      const day = today(t.doneAt || Date.now()), later = all.filter((b) => b.date > day);
      for (const b of later.length < all.length ? later : later.slice(1)) drop.add(b.id);
      continue;
    }
    const up = all.filter(upcoming), late = up.filter((b) => pastDue(b) && !b.locked);
    const ok = up.filter((b) => !late.includes(b)).sort((a, b) => pastDue(a) - pastDue(b) || !!b.locked - !!a.locked); // sonst der früheste
    for (const b of [...late, ...ok.slice(1)]) drop.add(b.id);
    if (late.length && !ok.length) again.push(t.id);
  }
  if (!drop.size) return false;
  dropBlocks(drop);
  for (const id of again) planTask(id);
  return true;
}

/** Aufgabe geändert: Liegt sie jetzt hinter ihrer Deadline, zieht sie davor um. Gibt { to } zurück (to null = keine Lücke), oder null. */
export function applyDue(id) {
  const late = taskBlocks(id).filter((b) => upcoming(b) && pastDue(b));
  if (!late.length) return null;
  dropBlocks(new Set(late.map((b) => b.id)));
  return { to: planTask(id) || taskBlocks(id).find(upcoming) || null };
}

/** Dauer einer Aufgabe geändert: am selben Platz, wenn es passt, sonst in der nächsten Lücke. Gibt { to } zurück, wenn sie umzieht. */
export function applyDur(id) {
  const t = get('tasks', id), b = taskBlocks(id).find(upcoming);
  if (!t || t.deleted || !b || b.end - b.start === t.dur) return null;
  const end = b.start + t.dur;
  if (b.locked || windowsOn(b.date, new Set([b.id])).free.some(([x, y]) => b.start >= x && end <= y)) {
    const ws = weekStart(b.date);
    putBlocks(ws, getPlan(ws).blocks.map((x) => (x.id === b.id ? { ...x, end } : x)));
    return null;
  }
  dropBlocks(new Set([b.id]));
  return { to: planTask(id) };
}

/**
 * Zeit zwischen Arbeit und Schlaf ändern und schon geplante Wochen ab dieser anpassen. Nur Tage mit neuen
 * Schlafzeiten werden neu geplant. Wochen, deren Plan schon vorher veraltet war, behalten ihren Hinweis.
 * Gibt die Zahl der angepassten Wochen zurück.
 */
export function setWorkToSleep(min) {
  const weeks = comingPlans().map((p) => p.weekStart).filter((w) => !planIsStale(w));
  setSettings({ workToSleep: min });
  for (const w of weeks) generatePlan(w, { around: [] });
  return weeks.length;
}

/**
 * Mehrere Gewohnheiten „vor dem Schlafen“ am selben Abend nacheinander planen, oder wieder nur eine. Schon geplante
 * Wochen passen sich an: Dazu kommt nur, was fehlt. Bloß an Abenden, an denen es so nicht passt, rückt auch anderes.
 * Gibt die Zahl der angepassten Wochen zurück.
 */
export function setBedStack(on) {
  const weeks = comingPlans().map((p) => p.weekStart).filter((w) => !planIsStale(w));
  const late = (b) => b.kind === 'routine' && get('routines', b.refId)?.placement === 'bedtime';
  setSettings({ bedStack: on });
  for (const w of weeks) {
    const evening = (d) => getPlan(w).blocks.filter((b) => b.date === d && late(b));
    generatePlan(w, { around: on ? [] : weekDates(w).filter((d) => evening(d).length > 1) });
    if (!on) continue;
    const short = getPlan(w).unplaced.filter((u) => u.missing && get('routines', u.refId)?.placement === 'bedtime').map((u) => u.refId);
    const tight = weekDates(w).filter((d) => d >= today() && short.some((id) => !evening(d).some((b) => b.refId === id)));
    if (short.length && tight.length) generatePlan(w, { around: tight });
  }
  return weeks.length;
}

// ---------- Einzelne Termine ----------

/** Termine (oder Urlaub und Krankheit) ändern und die betroffenen, schon geplanten Wochen drumherum neu planen */
function changeDays(dates, change) {
  const cur = weekStart(today());
  const home = new Set(dates.map(weekStart));
  // Ein Termin am Rand der Woche kann auch den Schlaf der Nachbarwoche verschieben
  const weeks = new Set(dates.flatMap((d) => [weekStart(addDays(d, -2)), weekStart(d), weekStart(addDays(d, 1))]));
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
  const days = comingPlans().flatMap((p) => weekDates(p.weekStart));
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
    if (old.repeat) for (const c of list('checks')) if (c.kind === 'event' && c.refId === id && c.date >= from) moveCheck(c.blockId, c.date, `ev-${rec.repeat ? `${k}@${c.date}` : k}`, c.date, { refId: k });
  } else writes.push([key, rec]);
  const planned = writeEvents(writes);
  // Schon abgehakt: Haken und Blume bleiben beim Termin, auch an einem anderen Tag
  const was = instead ? [`${instead.id}@${instead.date}`, instead.date] : old && !old.repeat && writes[0][0] === key ? [key, old.date] : null;
  if (was) moveCheck(`ev-${was[0]}`, was[1], `ev-${rec.repeat ? `${key}@${rec.date}` : key}`, rec.date, rec.repeat ? {} : { refId: key });
  return rec.repeat ? planned > 0 : !!getPlan(weekStart(data.date));
}

/** Haken eines Termins mitnehmen, wenn er den Tag oder seine Kennung wechselt */
function moveCheck(id, date, toId, toDate, patch = {}) {
  const c = getCheck(date, id);
  if (!c || (id === toId && date === toDate)) return;
  put('checks', checkKey(toDate, toId), { ...c, ...patch, date: toDate, blockId: toId, deleted: false });
  remove('checks', checkKey(date, id));
}

const withSkip = (e, date) => ({ ...e, repeat: { ...e.repeat, skip: [...new Set([...(e.repeat.skip || []), date])].sort() } });

/** Einen einzelnen Tag einer Serie auslassen */
export function skipEvent(id, date) {
  const e = get('events', id);
  if (e?.repeat) writeEvents([[id, withSkip(e, date)]]);
  if (getCheck(date, `ev-${id}@${date}`)) remove('checks', checkKey(date, `ev-${id}@${date}`));
}

/** Gerade gelöschten Termin zurückholen, samt Haken und Blume */
export function restoreEvent(e, check = null) {
  writeEvents([[e.id, { ...e, deleted: false }]]);
  if (check) put('checks', checkKey(check.date, check.blockId), { ...check, deleted: false });
}

/** Termin löschen. Von einer laufenden Serie bleibt stehen, was schon war. Gibt den Haken zurück, der mit wegfiel. */
export function removeEvent(id) {
  const e = get('events', id);
  if (!e) return;
  const from = e.repeat && openFrom(e);
  writeEvents([[id, e.repeat && e.date < from ? endBefore(e, from) : { ...e, deleted: true }]]);
  const check = !e.repeat && getCheck(e.date, `ev-${id}`);
  if (check) remove('checks', checkKey(e.date, `ev-${id}`));
  return check || null;
}

// ---------- Gewohnheiten mit fester Uhrzeit, Doppelte ----------

/** Wochenpläne ab dieser Woche neu planen. Gibt ihre Anzahl zurück. */
export function replanAll() {
  const weeks = comingPlans().map((p) => p.weekStart).sort();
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
  const base = { title: r.name, emoji: r.emoji, start: r.time, end: hhmm(end), buffer: 0, note: '', overWork: false, deleted: false, cal: r.cal == null ? null : calChoice('event', null, r.cal) };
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
  if (c) { put('checks', checkKey(next.date, blockId), { ...c, date: next.date, deleted: false }); remove('checks', checkKey(cur.date, blockId)); }
}

/** Block aus dem Plan nehmen. Gibt eine Funktion zurück, die das wieder rückgängig macht. */
export function removeBlock(ws, blockId) {
  const p = getPlan(ws);
  if (!p) return () => {};
  const b = p.blocks.find((x) => x.id === blockId), check = b?.kind === 'routine' && getCheck(b.date, blockId);
  if (check) remove('checks', checkKey(b.date, blockId));
  const gone = p.blocks.filter((b) => b.id === blockId || b.parent === blockId);
  putBlocks(ws, p.blocks.filter((b) => !gone.includes(b)));
  return () => { putBack(ws, gone); if (check) put('checks', checkKey(b.date, blockId), { ...check, deleted: false }); };
}

function putBack(ws, blocks) {
  const p = getPlan(ws), have = new Set(p?.blocks.map((b) => b.id));
  if (p) putBlocks(ws, [...p.blocks, ...blocks.filter((b) => !have.has(b.id))]);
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

/** Gelöschte Gewohnheit oder Aufgabe auch aus den Plänen nehmen: alles ab jetzt, was nicht erledigt ist. Gibt „Rückgängig“ zurück. */
export function unplan(refId) {
  const t = today(), n = nowMin(), undo = [];
  for (const p of list('plans')) {
    const gone = new Set(p.blocks.filter((b) => b.refId === refId && (b.date > t || (b.date === t && b.end > n)) && !getCheck(b.date, b.id)?.done).map((b) => b.id));
    if (!gone.size) continue;
    undo.push([p.weekStart, p.blocks.filter((b) => gone.has(b.id) || gone.has(b.parent))]);
    putBlocks(p.weekStart, p.blocks.filter((b) => !gone.has(b.id) && !gone.has(b.parent)));
  }
  return () => undo.forEach(([ws, blocks]) => putBack(ws, blocks));
}

/** Name, Symbol oder Farbe geändert: auch in den Wochenplänen ab dieser Woche */
export function relabel(refId) {
  const r = get('routines', refId), t = get('tasks', refId);
  if (!r && !t) return;
  for (const p of list('plans')) {
    if (p.weekStart < weekStart(today()) || !p.blocks.some((b) => b.refId === refId)) continue;
    putBlocks(p.weekStart, p.blocks.map((b) => {
      if (b.refId !== refId) return b;
      if (t) return b.kind === 'task' ? { ...b, title: t.title, important: !!t.important, emoji: t.important ? '⭐' : '•' } : b;
      if (b.kind !== 'routine') return b;
      return { ...b, title: b.mini ? r.mini?.name || b.title : r.name, emoji: r.emoji, color: r.color, ...(b.full ? { full: { ...b.full, title: r.name } } : {}) };
    }));
  }
}

const PLAN_FIELDS = ['perWeek', 'minDur', 'maxDur', 'placement', 'days', 'fallback', 'mini', 'shower', 'active'];

/** Feste Uhrzeit: Steht die Gewohnheit in allen geplanten Wochen noch genau so da wie vorher? */
function sameFixed(a, b) {
  if (a?.placement !== 'fixed' || b.placement !== 'fixed' || !a.active !== !b.active) return false;
  if (a.time !== b.time || a.minDur !== b.minDur || showerFor(a, false) !== showerFor(b, false)) return false;
  return comingPlans().flatMap((p) => weekDates(p.weekStart)).every((d) => fixedOn(a, d) === fixedOn(b, d));
}

/** Gewohnheit gespeichert: Pläne anpassen. `old` = Stand davor, oder null bei einer neuen. */
export function habitChanged(id, old) {
  const r = get('routines', id);
  if (sameFixed(old, r)) { relabel(id); return; } // nur Name, Symbol oder Farbe: Der Plan bleibt, wie er ist
  if (r.placement === 'fixed' || old?.placement === 'fixed') { replanAll(); return; } // feste Zeiten stehen gleich im Plan
  relabel(id);
  if (!r.active) { if (old?.active) unplan(id); return; } // pausiert: macht sofort Platz
  if (old && PLAN_FIELDS.every((k) => JSON.stringify(old[k] ?? null) === JSON.stringify(r[k] ?? null))) return;
  for (const p of comingPlans()) setOutdated(p.weekStart);
}

// Was in den Kalender kommt: Die Einstellungen legen es je Art fest (`export`). Gewohnheiten, Aufgaben und
// Termine können davon abweichen (`cal`: true oder false, sonst wie ihre Art).
const CAL_ITEMS = { routine: 'routines', task: 'tasks', event: 'events' };

/** Grundregel für eine Art. Weniger wichtige Aufgaben haben eine eigene, anfangs dieselbe wie wichtige. */
export function calDefault(kind, rec = null) {
  const ex = getState().settings.export;
  return kind === 'task' && !rec?.important ? ex.taskRest ?? ex.task : ex[kind];
}

/** Kommt diese Gewohnheit, Aufgabe oder dieser Termin in den Kalender? */
export const itemInCalendar = (kind, rec) => rec?.cal ?? calDefault(kind, rec);

/** Eine Auswahl, die der Grundregel entspricht, wird nicht eigens gemerkt: Der Eintrag folgt ihr dann weiter */
export const calChoice = (kind, rec, on) => (on === calDefault(kind, rec) ? null : on);

export function setItemCalendar(kind, id, on) {
  const rec = get(CAL_ITEMS[kind], id);
  if (rec) put(CAL_ITEMS[kind], id, { cal: calChoice(kind, rec, on) });
}

/** Grundregel ändern, `key` = Schlüssel in `export` */
export function setKindCalendar(key, on) {
  const ex = getState().settings.export;
  setSettings({ export: { ...ex, taskRest: ex.taskRest ?? ex.task, [key]: on } });
}

function inCalendar(b, plan) {
  if (b.kind === 'shower') { // gehört zu seiner Gewohnheit: nie allein im Kalender
    const p = plan.blocks.find((x) => x.id === b.parent);
    return calDefault('shower') && (!p || inCalendar(p, plan));
  }
  if (!CAL_ITEMS[b.kind]) return calDefault(b.kind);
  return itemInCalendar(b.kind, get(CAL_ITEMS[b.kind], b.refId) || b);
}

/**
 * Was aus einem Plan in den Kalender gehört (Google und .ics), gemäß den Einstellungen.
 * `remind` = Minuten vorher erinnern; bei Terminen rechtzeitig vor der freigehaltenen Zeit.
 */
export function calendarBlocks(plan) {
  const ahead = { routine: 10, task: 10, winddown: 0, meteor: 0 };
  return [...plan.blocks, ...weekDates(plan.weekStart).map(meteorBlock).filter(Boolean)]
    .map((b) => (b.kind === 'sleep' ? { ...b, id: `${b.id}-bed`, kind: 'bedtime', title: 'Schlafenszeit', end: b.start + 15, emoji: '🌙' } : b))
    .filter((b) => inCalendar(b, plan))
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

/** Nacht mit vielen Sternschnuppen ab dem Abend von `date`: { name, rate, from, to, dark }, sonst (oder abgeschaltet) null */
export function meteorsOn(date) {
  const { meteors, place } = getState().settings;
  return meteors === false ? null : meteorNight(date, position(place));
}

/** Der Hinweis darauf als Eintrag am Abend, sobald es dunkel ist, aber vor dem Schlafen. Er belegt keine Zeit im Plan. */
export function meteorBlock(date) {
  const m = meteorsOn(date);
  if (!m) return null;
  const at = new Date(m.dark), dark = Math.ceil((at.getHours() * 60 + at.getMinutes()) / 15) * 15 + (at.getHours() < 12 ? DAY : 0);
  const start = Math.max(17 * 60, Math.min(Math.max(dark, 18 * 60), (nightOf(date)?.bed ?? 24 * 60) - 30));
  return { id: `meteor-${date}`, kind: 'meteor', date, start, end: start + 30, title: 'Sternschnuppen', emoji: '🌠', sub: `${m.name} · am besten ${fmtClock(m.from)}–${fmtClock(m.to)}` };
}

/** Was die Woche an einem Tag zeigt: alles aus dem Plan außer dem Schlaf, dazu der Hinweis auf Sternschnuppen */
export function shownOn(date) {
  const m = meteorBlock(date), out = blocksOn(date).filter((b) => b.kind !== 'sleep');
  return m ? [...out, m].sort((a, b) => a.start - b.start) : out;
}

export function nightOf(date) {
  const p = getPlan(weekStart(date));
  return p?.nights?.[date] || null;
}

/**
 * Aufstehzeit an einem Tag, oder null. Ist seine Woche noch nicht geplant (sonntags für den Montag), rechnet die App
 * sie aus Schicht und Terminen aus wie beim Planen. Ohne eingetragene Schicht rät sie nicht.
 */
export function wakeOn(date) {
  const n = nightOf(date), ws = weekStart(date), st = getState();
  if (n?.wake != null) return n.wake;
  if (!get('shifts', date)) return null;
  const shifts = Object.fromEntries(Object.entries(st.shifts).filter(([, v]) => !v.deleted));
  return computeSleep(sleepSpan(ws), shifts, st.settings, eventsBetween(addDays(ws, -1), addDays(ws, 8)).map(eventBlock))[date].wake;
}

/** Eingetragene Bettzeit "HH:MM" in Minuten ab Mitternacht des Abends (vormittags zählt als nach Mitternacht) */
export const bedMinutes = (v) => { const m = v ? toMin(v) : NaN; return Number.isFinite(m) ? (m < DAY / 2 ? m + DAY : m) : null; };

/**
 * Schlaf in der Nacht nach diesem Tag, wie die Woche ihn zeigt: { planned, bed, end, wake, fits }, ohne Plan null.
 * bed ist die eingetragene Zeit, sobald die Nacht angefangen hat, sonst die geplante. Was keine Bettzeit sein kann
 * (leer, keine Zahl, mitten am Tag), wird nie gezeigt, sonst sähe der ganze Tag nach Schlaf aus: Dann gilt die
 * nächste brauchbare Angabe, zuletzt die Schlafenszeit aus den Einstellungen.
 */
export function shownNight(plan, date) {
  const n = plan?.nights?.[date];
  if (!n) return null;
  const num = (x) => typeof x === 'number' && Number.isFinite(x);
  const block = plan.blocks.find((b) => b.kind === 'sleep' && b.date === date);
  const wake = num(n.wake) ? n.wake : null;
  const planned = [n.bed, block?.start, bedMinutes(getState().settings.bedtime), 22.5 * 60]
    .find((x) => num(x) && x >= DAY / 2 && x < 1.5 * DAY && x > (wake ?? 0));
  if (planned == null) return null;
  const end = num(block?.end) && block.end > planned ? block.end : null;
  const fits = (m) => num(m) && m >= Math.max(DAY / 2, planned - 6 * 60) && m <= (end ?? planned + 9 * 60) + 3 * 60;
  const actual = date <= today() ? bedMinutes(getDay(addDays(date, 1)).bedActual) : null;
  return { planned, bed: fits(actual) ? actual : planned, end, wake, fits };
}

/** Hinweis, wenn das nicht die Bettzeit nach diesem Tag sein kann (12:00 statt 0:00 ist schnell vertippt), sonst null */
export function bedTypo(date, v) {
  const m = bedMinutes(v), s = getState().settings, usual = bedMinutes(s.bedtime) ?? 22.5 * 60;
  const fits = shownNight(getPlan(weekStart(date)), date)?.fits || ((x) => x >= Math.max(DAY / 2, usual - 6 * 60) && x <= usual + (s.sleepHours + 3) * 60);
  if (m == null || fits(m)) return null;
  const other = [m - DAY / 2, m + DAY / 2].find(fits);
  return `${fmt(m)} passt nicht zu dieser Nacht.${other ? ` Meintest du ${fmt(other)}?` : ''}`;
}

/** Eingetragene Bettzeit nach diesem Tag in Minuten, oder null. Offensichtlich Vertipptes zählt nicht. */
export function actualBed(date) {
  const v = getDay(addDays(date, 1)).bedActual;
  return bedTypo(date, v) ? null : bedMinutes(v);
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
  // Der Block war schon einmal an diesem Tag und ist zurück: ohne den alten, gelöschten Stand neu anfangen
  const fresh = !cur && getState().checks[key] ? { deleted: false, done: false, skipped: false, feeling: null, note: '', flower: null } : {};
  put('checks', key, {
    ...fresh, date: block.date, blockId: block.id, kind: block.kind, refId: block.refId,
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

// ---------- Unteraufgaben ----------
// Jede steht als eigene Angabe `sub_<Kennung>` in ihrer Aufgabe: { title, n, done, doneAt, flower }. Der Abgleich vergleicht
// Aufgaben Angabe für Angabe. So können Handy und PC verschiedene Schritte abhaken, ohne sich zu überschreiben.

/** Unteraufgaben einer Aufgabe in ihrer Reihenfolge */
export const subsOf = (t) => Object.entries(t || {}).filter(([k, s]) => s && k.startsWith('sub_')).map(([k, s]) => ({ ...s, id: k.slice(4) }))
  .sort((a, b) => a.n - b.n || a.id.localeCompare(b.id));

/** Große Aufgabe: wichtig oder in mehrere Schritte aufgeteilt. Dafür gibt es einen Baum. */
export const isBig = (t) => !!t?.important || subsOf(t).length > 1;

/** Aus dem Textfeld (ein Schritt je Zeile) werden die Angaben für `put`. Was schon da war, behält Haken und Gras, auch umbenannt. */
export function subPatch(t, text) {
  const lines = String(text || '').split('\n').map((x) => x.trim()).filter(Boolean), old = subsOf(t), left = new Set(old);
  const take = (s) => { if (s) left.delete(s); return s || null; };
  const same = lines.map((x) => take([...left].find((s) => s.title === x)));
  const found = same.map((s, i) => s || take(left.has(old[i]) ? old[i] : null));
  const out = Object.fromEntries([...left].map((s) => [`sub_${s.id}`, null]));
  lines.forEach((title, n) => {
    const { id = uid(), ...s } = found[n] || { done: false, doneAt: null, flower: null };
    out[`sub_${id}`] = { ...s, title, n };
  });
  return out;
}

function putSub(t, id, patch) {
  const s = t?.[`sub_${id}`];
  if (s) put('tasks', t.id, { [`sub_${id}`]: { ...s, ...patch } });
  return !!s;
}
export const setSubFlower = (taskId, id, flower) => putSub(getState().tasks[taskId], id, { flower });
/** Unteraufgabe abhaken. Gibt zurück, ob damit alle Schritte einer noch offenen Aufgabe geschafft sind. */
export function toggleSub(taskId, id, done) {
  const found = putSub(getState().tasks[taskId], id, done ? { done: true, doneAt: Date.now() } : { done: false, doneAt: null, flower: null });
  const t = getState().tasks[taskId];
  return found && done && !t.done && subsOf(t).every((s) => s.done);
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

// ---------- Rest des Tages neu ordnen ----------

const isOpen = (b) => {
  const c = getCheck(b.date, b.id);
  return b.kind === 'routine' ? !c?.done && !c?.skipped && !!get('routines', b.refId) : b.kind === 'task' && !!get('tasks', b.refId) && !get('tasks', b.refId).done;
};

/**
 * Was heute noch offen ist und sich verschieben lässt, dazu `state`: 'missed' = Zeit vorbei, 'now' = läuft laut
 * Plan gerade, 'next' = kommt noch. Feste Uhrzeiten und was von Hand gelegt wurde (und noch kommt), bleibt stehen.
 */
export function openRest() {
  const t = today(), n = nowMin(), rest = restOn(t);
  if (!getPlan(weekStart(t))) return [];
  return blocksOn(t).filter((b) => isOpen(b) && !b.spontan && !b.fixed && !rest?.[b.kind])
    .map((b) => ({ b, state: b.end <= n ? 'missed' : b.start <= n ? 'now' : 'next' }))
    // Verpasste Aufgabe, die schon einen neuen Platz hat: Dort bleibt sie
    .filter(({ b, state }) => state !== 'missed' || b.kind !== 'task' || !taskBlocks(b.refId).some((x) => x.id !== b.id && upcoming(x)))
    .filter(({ b, state }) => state !== 'next' || (!b.locked && get('routines', b.refId)?.placement !== 'bedtime'));
}

/** Freie Zeit an einem Tag nach heute, nach Plan */
function windowsOn(d, except = new Set()) {
  const s = getState().settings, t = today();
  // Ein Termin, der vor 4 Uhr beginnt, steht beim Vortag, kann aber bis in diesen Tag reichen
  const early = eventsBetween(d, d).map(eventBlock).filter((b) => b.start < DAY_START);
  const blocks = [...blocksOn(d), ...early].filter((b) => !except.has(b.id) && !except.has(b.parent));
  return { work: workOf(blocks), blocks, free: freeWindows(blocks, nightOf(d), s, d === t ? Math.ceil((nowMin() + 5) / 5) * 5 : null) };
}

/** Platz für eine Aufgabe ab `from`: der erste Tag mit Lücke, vor der Deadline. `busy` = { [Tag]: [[von, bis]] } */
function spotForTask(task, dur, from, busy = {}) {
  const s = getState().settings, last = addDays(weekStart(today()), 13);
  for (let d = from; d <= last && !(task.due && d > task.due); d = addDays(d, 1)) {
    if (!getPlan(weekStart(d)) || restOn(d)?.task) continue;
    const { blocks, work, free } = windowsOn(d);
    const used = blocks.filter((b) => b.kind === 'task' && b.refId !== task.id).reduce((a, b) => a + b.end - b.start, 0)
      + (busy[d] || []).reduce((a, [x, y, kind]) => a + (kind === 'task' ? y - x : 0), 0);
    if ((work ? s.taskMinShiftDay : s.taskMinFreeDay) - used < dur) continue;
    const start = findStart(without(free, busy[d], s.gap), dur, 'flex', { work, today: d === today() });
    if (start != null) return { date: d, start };
  }
  return null;
}

const without = (free, busy = [], gap) => busy.reduce((w, [a, b]) => w.flatMap(([x, y]) => [[x, Math.min(y, a - gap)], [Math.max(x, b + gap), y]]).filter(([x, y]) => y - x >= 5), free);

/** Platz für eine Gewohnheit an einem anderen Tag dieser Woche, am liebsten nicht direkt neben einem anderen Mal */
function spotForRoutine(b, len, busy) {
  const t = today(), ws = weekStart(t), r = get('routines', b.refId), s = getState().settings;
  const taken = (getPlan(ws)?.blocks || []).filter((x) => x.refId === b.refId && x.id !== b.id).map((x) => x.date);
  const near = (d) => taken.some((x) => x === addDays(d, 1) || x === addDays(d, -1));
  const spots = weekDates(ws).filter((d) => d > t && !taken.includes(d) && !restOn(d)?.routine).flatMap((d) => {
    const { work, free } = windowsOn(d), w = without(free, busy[d], s.gap);
    const start = findStart(w, len, r.placement, { work }) ?? (fallbackOf(r) ? findStart(w, len, fallbackOf(r), { work }) : null);
    return start == null ? [] : [{ date: d, start, score: (r.days?.includes(weekdayIdx(d)) ? 2 : 0) - (near(d) ? 1 : 0) }];
  });
  return spots.sort((x, y) => y.score - x.score || x.date.localeCompare(y.date))[0] || null;
}

/**
 * Vorschlag für den Rest des Tages, ohne etwas zu ändern. `off` = diese Blöcke heute nicht mehr,
 * `begun` = der gerade laufende Block ist wirklich im Gange und bleibt.
 * Gibt je Block { b, state, to: { date, start, end, mini } | null, moved, full } zurück; to null = kein Platz mehr.
 */
export function proposeRest({ off = new Set(), begun = true } = {}) {
  const t = today(), s = getState().settings, plan = getPlan(weekStart(t));
  const open = openRest().filter((x) => x.state !== 'now' || !begun);
  if (!open.length) return [];
  const size = new Map(open.map(({ b }) => [b.id, (showerOf(plan, b.id) ? showerOf(plan, b.id).end - showerOf(plan, b.id).start : 0)]));
  const { work, free } = windowsOn(t, new Set(open.map((x) => x.b.id)));
  const items = open.filter((x) => !off.has(x.b.id)).map(({ b, state }) => {
    const r = b.kind === 'routine' ? get('routines', b.refId) : null, task = r ? null : get('tasks', b.refId);
    return {
      id: b.id, start: b.start, dur: b.end - b.start, shower: size.get(b.id), state,
      placement: r ? (r.placement === 'fixed' ? 'flex' : r.placement) : 'flex',
      prio: (task?.important ? 4 : 0) + (task?.due && task.due <= t ? 3 : 0) + (state === 'missed' ? 0 : 1),
      mini: r?.mini && !b.mini && r.mini.dur < b.end - b.start ? { dur: r.mini.dur, shower: showerFor(r, true) } : null,
    };
  });
  const { placed } = reorder(items, free, s.gap, { work });
  const busy = {}; // was dieser Vorschlag an anderen Tagen schon belegt
  return open.map(({ b, state }) => {
    const p = placed.get(b.id);
    if (p) return { b, state, to: { date: t, start: p.start, end: p.start + p.dur, mini: p.mini || !!b.mini }, moved: p.start !== b.start || p.mini };
    const dur = b.end - b.start, len = dur + size.get(b.id);
    const spot = b.kind === 'task' ? spotForTask(get('tasks', b.refId), dur, addDays(t, 1), busy) : spotForRoutine(b, len, busy);
    if (spot) (busy[spot.date] ||= []).push([spot.start, spot.start + len, b.kind]);
    return { b, state, to: spot ? { date: spot.date, start: spot.start, end: spot.start + dur, mini: !!b.mini } : null, moved: true };
  });
}

/**
 * Vorschlag übernehmen. Was keinen neuen Platz findet, fällt aus: Eine verpasste Gewohnheit bleibt als
 * „heute nicht“ stehen, eine Aufgabe bleibt in der Liste.
 */
export function applyRest(rows) {
  const home = weekStart(today()), next = new Map([[home, [...getPlan(home).blocks]]]);
  for (const { b, state, to, moved } of rows) {
    if (!moved) continue;
    if (!to && state !== 'next' && b.kind === 'routine') { setCheck(b, { done: false, skipped: true, feeling: null }); continue; }
    const from = next.get(home), shower = from.find((x) => x.kind === 'shower' && x.parent === b.id);
    next.set(home, from.filter((x) => x.id !== b.id && x !== shower));
    if (!to) continue;
    const r = b.kind === 'routine' ? get('routines', b.refId) : null, small = to.mini && !b.mini;
    const block = { ...b, ...to, mini: r ? to.mini : b.mini, locked: false, alt: null,
      ...(small ? { title: r.mini.name, full: { title: b.title, dur: b.end - b.start, shower: !!shower } } : {}) };
    const rinse = small ? showerFor(r, true) : shower ? shower.end - shower.start : 0;
    const ws = weekStart(to.date);
    if (!next.has(ws)) next.set(ws, [...getPlan(ws).blocks]);
    next.get(ws).push(block, ...(rinse ? [{ ...(shower || { id: uid(), kind: 'shower', parent: b.id, title: 'Duschen', emoji: '🚿' }), date: to.date, start: to.end, end: to.end + rinse, locked: false }] : []));
    if (to.date !== b.date && getCheck(b.date, b.id)) remove('checks', checkKey(b.date, b.id)); // nur ein zurückgenommenes Häkchen
  }
  for (const [ws, blocks] of next) putBlocks(ws, blocks.sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start));
}

/** Eine Aufgabe in die nächste freie Lücke legen, ohne sonst etwas zu verschieben. Gibt den Block zurück oder null. */
export function planTask(id) {
  const t = get('tasks', id), spot = t && !taskBlocks(id).some(upcoming) && spotForTask(t, t.dur, today());
  if (!spot) return null;
  const ws = weekStart(spot.date), p = getPlan(ws);
  const b = { id: uid(), date: spot.date, kind: 'task', refId: id, start: spot.start, end: spot.start + t.dur, title: t.title, emoji: t.important ? '⭐' : '•', important: !!t.important };
  putBlocks(ws, [...p.blocks, b].sort((x, y) => x.date.localeCompare(y.date) || x.start - y.start));
  return b;
}

export function getDay(date) { return get('days', date) || {}; }
export function setDay(date, patch) { put('days', date, { date, ...patch }); }

/** Wo ist eine Aufgabe eingeplant? Der nächste Platz zählt, sonst der verpasste aus dieser Woche */
export function taskSchedule(taskId) {
  const bs = taskBlocks(taskId);
  return bs.find(upcoming) || bs[0] || null;
}
