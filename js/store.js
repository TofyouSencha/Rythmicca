// Zentraler Datenspeicher. Local-first: alles liegt im Browser (localStorage)
// und wird optional über Google Drive zwischen Geräten abgeglichen.
// Jeder Datensatz trägt einen Zeitstempel `_u`; beim Zusammenführen gewinnt
// pro Datensatz der jüngere. Gelöschtes bleibt als `deleted: true` erhalten,
// damit das Löschen auch auf dem anderen Gerät ankommt.

import { uid } from './time.js';

const KEY = 'rhythmus.v1';
const COLLECTIONS = ['shifts', 'routines', 'tasks', 'plans', 'checks', 'days'];

import { DEFAULT_SETTINGS } from './settings-defaults.js';
export { DEFAULT_SETTINGS };

function withDefaults(set = {}) {
  return {
    ...DEFAULT_SETTINGS, ...set,
    export: { ...DEFAULT_SETTINGS.export, ...(set.export || {}) },
    calColors: { ...DEFAULT_SETTINGS.calColors, ...(set.calColors || {}) },
  };
}

function seed() {
  const now = Date.now();
  const r = (o) => ({ id: uid(), active: true, deleted: false, days: [], _u: now, ...o });
  const routines = [
    r({ name: 'Sport', emoji: '🏃', color: 'sage', minDur: 60, maxDur: 60, perWeek: 2, placement: 'beforeWork',
        mini: { name: '15 Min Mobility', dur: 15 }, shower: { full: true, mini: false, dur: 20 }, fallback: 'afterWork', order: 0 }),
    r({ name: 'Hobby', emoji: '🎨', color: 'sand', minDur: 60, maxDur: 120, perWeek: 4, placement: 'flex',
        mini: null, order: 1 }),
    r({ name: 'Lesen', emoji: '📖', color: 'dusk', minDur: 20, maxDur: 20, perWeek: 5, placement: 'bedtime',
        mini: null, order: 2 }),
  ];
  return {
    v: 1,
    settings: { ...DEFAULT_SETTINGS, _u: 0 },
    shifts: {},
    routines: Object.fromEntries(routines.map((x) => [x.id, x])),
    tasks: {},
    plans: {},
    checks: {},
    days: {},
    meta: { onboarded: false },
  };
}

let state = load();
const listeners = new Set();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      s.settings = withDefaults(s.settings);
      for (const c of COLLECTIONS) s[c] ||= {};
      // Bestehendes "Sport" bekommt einmalig die Dusch-Option (volle Einheit an, Mini aus)
      for (const r of Object.values(s.routines)) {
        const sporty = /sport|training|laufen|gym|fitness/i.test(r.name || '');
        if (r.shower === undefined && sporty) r.shower = { full: true, mini: false, dur: 20 };
        // ... und eine Ausweichzeit "direkt nach der Arbeit", wenn es vorher zu knapp ist
        if (r.fallback === undefined && sporty && r.placement === 'beforeWork') r.fallback = 'afterWork';
      }
      s.meta ||= {};
      return s;
    }
  } catch (e) { console.warn('Konnte Daten nicht laden', e); }
  return seed();
}

let saveTimer = null;
function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => localStorage.setItem(KEY, JSON.stringify(state)), 50);
}

export function getState() { return state; }

export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }

function emit(reason) {
  persist();
  for (const fn of listeners) fn(reason);
}

/** Datensatz anlegen/ändern */
export function put(collection, key, patch) {
  const prev = state[collection][key] || {};
  state[collection][key] = { ...prev, ...patch, _u: Date.now() };
  emit(collection);
  return state[collection][key];
}

export function remove(collection, key) {
  if (!state[collection][key]) return;
  state[collection][key] = { ...state[collection][key], deleted: true, _u: Date.now() };
  emit(collection);
}

export function setSettings(patch) {
  state.settings = { ...state.settings, ...patch, _u: Date.now() };
  emit('settings');
}

export function setMeta(patch) {
  state.meta = { ...state.meta, ...patch };
  emit('meta');
}

/** nicht gelöschte Einträge einer Sammlung */
export function list(collection) {
  return Object.values(state[collection]).filter((x) => !x.deleted);
}

export function get(collection, key) {
  const x = state[collection][key];
  return x && !x.deleted ? x : null;
}

// ---------- Zusammenführen (Sync) ----------

export function merge(local, remote) {
  if (!remote) return local;
  const out = { ...local };
  out.settings = (remote.settings?._u || 0) > (local.settings?._u || 0)
    ? withDefaults(remote.settings)
    : local.settings;
  for (const c of COLLECTIONS) {
    const a = local[c] || {}, b = remote[c] || {};
    const m = { ...a };
    for (const [k, v] of Object.entries(b)) {
      if (!m[k] || (v._u || 0) > (m[k]._u || 0)) m[k] = v;
    }
    out[c] = m;
  }
  out.meta = { ...remote.meta, ...local.meta, onboarded: !!(local.meta?.onboarded || remote.meta?.onboarded) };
  return out;
}

/** Wird vom Sync aufgerufen: führt Daten von außen ein */
export function absorb(remote) {
  state = merge(state, remote);
  emit('sync');
}

/** Für Export/Sync: nur die synchronisierbaren Daten (ohne lokale Meta-Infos wie Login) */
export function snapshot() {
  const { meta, ...rest } = state;
  return { ...rest, meta: { onboarded: meta?.onboarded } };
}

export function replaceAll(data) {
  const s = seed();
  state = merge({ ...s, routines: {} }, data);
  state.meta.onboarded = true;
  emit('import');
}

export function resetAll() {
  state = seed();
  emit('import');
}

/** Zuletzt benutzte Schichtzeiten (für Schnellauswahl) */
export function recentShiftTimes(type, limit = 4) {
  const seen = new Map();
  const entries = Object.entries(state.shifts)
    .filter(([, s]) => !s.deleted && s.type === type)
    .sort((a, b) => (b[1]._u || 0) - (a[1]._u || 0));
  for (const [, s] of entries) {
    const k = `${s.start}–${s.end}`;
    if (!seen.has(k)) seen.set(k, { start: s.start, end: s.end });
    if (seen.size >= limit) break;
  }
  return [...seen.values()];
}
