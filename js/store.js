// Zentraler Datenspeicher. Local-first: alles liegt im Browser (localStorage)
// und wird optional über Google Drive zwischen Geräten abgeglichen.
// Jeder Datensatz trägt einen Zeitstempel `_u`; beim Zusammenführen gewinnt
// pro Datensatz der jüngere. Gelöschtes bleibt als `deleted: true` erhalten,
// damit das Löschen auch auf dem anderen Gerät ankommt.

const KEY = 'rhythmus.v1';
const COLLECTIONS = ['shifts', 'routines', 'tasks', 'plans', 'checks', 'days', 'events'];

import { DEFAULT_SETTINGS } from './settings-defaults.js';
export { DEFAULT_SETTINGS };

function withDefaults(set = {}) {
  return {
    ...DEFAULT_SETTINGS, ...set,
    export: { ...DEFAULT_SETTINGS.export, ...(set.export || {}) },
    calColors: { ...DEFAULT_SETTINGS.calColors, ...(set.calColors || {}) },
    emojis: { ...DEFAULT_SETTINGS.emojis, ...(set.emojis || {}) },
  };
}

// Beispiel-Gewohnheiten für den ersten Start. Sie haben feste IDs und den Zeitstempel 0:
// So legt jedes neue Gerät dieselben drei an (keine Doppelten beim Abgleich), und jede
// echte Änderung von einem anderen Gerät gewinnt.
const SEED_DEFS = [
  { key: 'sport', name: 'Sport', emoji: '🏃', color: 'sage', minDur: 60, maxDur: 60, perWeek: 2, placement: 'beforeWork',
    mini: { name: '15 Min Mobility', dur: 15 }, shower: { full: true, mini: false, dur: 20 }, fallback: 'afterWork', order: 0 },
  { key: 'hobby', name: 'Hobby', emoji: '🎨', color: 'sand', minDur: 60, maxDur: 120, perWeek: 4, placement: 'flex',
    mini: null, order: 1 },
  { key: 'lesen', name: 'Lesen', emoji: '📖', color: 'dusk', minDur: 20, maxDur: 20, perWeek: 5, placement: 'bedtime',
    mini: null, order: 2 },
];
const SEED_FIELDS = ['name', 'emoji', 'color', 'minDur', 'maxDur', 'perWeek', 'placement', 'order'];
const norm = (n) => String(n || '').trim().toLowerCase();

function seed() {
  const routines = SEED_DEFS.map(({ key, ...o }) =>
    ({ id: `seed-${key}`, active: true, deleted: false, days: [], _u: 0, seed: true, ...o }));
  return {
    v: 1,
    settings: { ...DEFAULT_SETTINGS, _u: 0 },
    shifts: {},
    routines: Object.fromEntries(routines.map((x) => [x.id, x])),
    tasks: {},
    plans: {},
    checks: {},
    days: {},
    events: {},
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
      if (cleanupSeeds(s)) localStorage.setItem(KEY, JSON.stringify(s));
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

/** unveränderte Beispiel-Gewohnheit (neue Art: feste ID, Zeitstempel 0) */
function untouchedSeed(r) { return !!r.seed && !r._u && !r.deleted; }

/**
 * Räumt doppelte Beispiel-Gewohnheiten auf. Ältere App-Versionen haben auf jedem neuen
 * Gerät drei Beispiele mit zufälligen IDs angelegt; beim Abgleich kamen sie dann zu den
 * echten Gewohnheiten dazu. Erkennbar sind sie daran, dass sie zusammen angelegt und nie
 * verändert wurden (gleicher Zeitstempel, genau die Beispielwerte). Ein solcher Satz wird
 * entfernt, wenn es daneben schon Gewohnheiten mit mindestens zwei der Beispielnamen gibt.
 * Gibt die Zahl der entfernten Einträge zurück.
 */
function cleanupSeeds(s) {
  const all = Object.values(s.routines || {}).filter((r) => !r.deleted);
  const isSeedLike = (r) => SEED_DEFS.some((d) => SEED_FIELDS.every((f) => norm(r[f]) === norm(d[f])));
  const batches = new Map();
  for (const r of all) {
    if (!isSeedLike(r)) continue;
    const k = untouchedSeed(r) ? 'seed' : `u${r._u}`;
    if (!batches.has(k)) batches.set(k, []);
    batches.get(k).push(r);
  }
  const seedNames = new Set(SEED_DEFS.map((d) => norm(d.name)));
  const gone = new Set();
  let removed = 0;
  // neueste Sätze zuerst prüfen: Gibt es nur Beispiel-Sätze, bleibt der älteste stehen
  const order = [...batches.entries()].filter(([, b]) => b.length >= 2)
    .sort((a, b) => (b[1][0]._u || 0) - (a[1][0]._u || 0));
  for (const [, batch] of order) {
    const ids = new Set(batch.map((r) => r.id));
    const others = all.filter((r) => !ids.has(r.id) && !gone.has(r.id));
    const matches = new Set(others.map((r) => norm(r.name)).filter((n) => seedNames.has(n)));
    if (matches.size < 2) continue;
    const now = Date.now();
    for (const r of batch) {
      s.routines[r.id] = { ...r, deleted: true, _u: now };
      gone.add(r.id);
      removed++;
    }
  }
  if (removed) console.info(`Rhythmicca: ${removed} doppelte Beispiel-Gewohnheiten entfernt`);
  return removed;
}

/** Wird vom Sync aufgerufen: führt Daten von außen ein */
export function absorb(remote) {
  // Erster Abgleich dieses Geräts: Gibt es online schon Gewohnheiten, gelten die –
  // die unveränderten Beispiele von hier werden nicht dazugemischt.
  if (!state.meta?.synced && remote && Object.values(remote.routines || {}).some((r) => !r.deleted)) {
    for (const [k, r] of Object.entries(state.routines)) if (untouchedSeed(r)) delete state.routines[k];
  }
  state = merge(state, remote);
  cleanupSeeds(state);
  state.meta = { ...state.meta, synced: true };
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
