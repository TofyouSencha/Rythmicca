// Zentraler Datenspeicher. Local-first: alles liegt im Browser (localStorage)
// und wird optional über Google Drive zwischen Geräten abgeglichen.
// Jeder Datensatz trägt einen Zeitstempel `_u`; beim Zusammenführen gewinnt die
// jüngere Änderung, je nach Art pro Feld, pro Block oder pro Datensatz (merge.js).
// Gelöschtes bleibt als `deleted: true` erhalten, damit das Löschen auch auf dem
// anderen Gerät ankommt.

const KEY = `${PREFIX}v1`;
const BY_FIELD = ['tasks', 'days']; // einzeln verglichene Felder

import { DEFAULT_SETTINGS } from './settings-defaults.js';
import { weekStart, today, DAY, DAY_START } from './time.js';
import { COLLECTIONS, merge, sameData, tick, flat, stamps, patchFields, patchBlocks, newPlan, spontanBlock } from './merge.js';
import { PREFIX } from './env.js';
import { encode, decode } from './archive.js';
export { DEFAULT_SETTINGS, merge, sameData };

function withDefaults(set = {}) {
  const out = {
    ...DEFAULT_SETTINGS, ...set,
    export: { ...DEFAULT_SETTINGS.export, ...(set.export || {}) },
    calColors: { ...DEFAULT_SETTINGS.calColors, ...(set.calColors || {}) },
    emojis: { ...DEFAULT_SETTINGS.emojis, ...(set.emojis || {}) },
  };
  // Neue, noch nie gewählte Einstellungen bekommen Zeitstempel 0: Jede echte Wahl eines anderen Geräts gewinnt
  const known = stamps(set), missing = Object.keys(flat(out)).filter((k) => !(k in known));
  if (missing.length && set._u) out._f = { ...Object.fromEntries(missing.map((k) => [k, 0])), ...known };
  return out;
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
    settings: withDefaults({ _u: 0 }),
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
  const raw = localStorage.getItem(KEY);
  try {
    if (raw) {
      let lost = false;
      const s = decode(raw, (ws, e) => { lost = true; console.warn('Woche nicht lesbar', ws, e); });
      if (lost) try { localStorage.setItem(`${KEY}-defekt`, raw); } catch { /* kein Platz */ }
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
      if (cleanupSeeds(s) + joinTwins(s) + settleChecks(s)) localStorage.setItem(KEY, encode(s));
      return s;
    }
  } catch (e) {
    console.warn('Konnte Daten nicht laden', e);
    try { localStorage.setItem(`${KEY}-defekt`, raw); } catch { /* kein Platz */ } // nicht überschreiben, was sich vielleicht noch retten lässt
  }
  return seed();
}

let saveTimer = null;
function save() {
  saveTimer = null;
  try { localStorage.setItem(KEY, encode(state)); }
  catch (e) { console.error('Speichern fehlgeschlagen', e); dispatchEvent(new Event('rhythmus:full')); }
}
function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 50);
}

export function getState() { return state; }

export function subscribe(fn) { listeners.add(fn); }

function emit(reason) {
  persist();
  for (const fn of listeners) fn(reason);
}

/** Datensatz anlegen/ändern */
export function put(collection, key, patch) {
  const prev = state[collection][key] || {};
  state[collection][key] = BY_FIELD.includes(collection) ? patchFields(prev, patch) : { ...prev, ...patch, _u: tick(prev._u) };
  emit(collection);
  return state[collection][key];
}

/** Viele Datensätze auf einmal ändern: [[Schlüssel, Änderung], …]. Gespeichert wird nur einmal. */
export function putMany(collection, pairs) {
  for (const [key, patch] of pairs) { const prev = state[collection][key] || {}; state[collection][key] = { ...prev, ...patch, _u: tick(prev._u) }; }
  emit(collection);
}

export function remove(collection, key) {
  if (state[collection][key]) put(collection, key, { deleted: true });
}

/** Neu geplante Woche speichern */
export function putPlan(ws, data) {
  state.plans[ws] = newPlan(state.plans[ws], data);
  emit('plans');
  return state.plans[ws];
}

/** Einzelne Blöcke einer Woche ändern, ergänzen oder weglassen */
export function putBlocks(ws, blocks) {
  if (!state.plans[ws]) return;
  state.plans[ws] = patchBlocks(state.plans[ws], blocks);
  emit('plans');
}

/** Plan passt nicht mehr zu den Gewohnheiten: Die Woche zeigt „Plan aktualisieren“. Nur ein Hinweis, also ohne Zeitstempel. */
export function setOutdated(ws) {
  if (state.plans[ws]) state.plans[ws] = { ...state.plans[ws], hash: 'geändert' };
  emit('meta');
}

/**
 * Merkt sich, wann eine Woche im Kalender gelandet ist. Absichtlich ohne neuen Zeitstempel: Sonst
 * würde der Eintrag beim Abgleich eine neuere Änderung vom anderen Gerät überschreiben.
 */
export function setExported(ws) {
  state.plans[ws] = { ...state.plans[ws], exportedAt: Date.now() };
  emit('export');
}

export function setSettings(patch) {
  state.settings = patchFields(state.settings, patch);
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

// ---------- Zusammenführen (Sync), Regeln in merge.js ----------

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

/** Andere Gewohnheit mit demselben Namen (oder undefined) */
export function twinOf(name, exceptId) {
  return norm(name) ? list('routines').find((r) => r.id !== exceptId && norm(r.name) === norm(name)) : undefined;
}

/** Gleicher Name und gleicher Rhythmus: Das ist dieselbe Gewohnheit, nur zweimal angelegt */
function twinKey(r) {
  const days = r.days?.length === 7 ? [] : [...(r.days || [])].sort();
  const n = Number(r.every ?? 1);
  return JSON.stringify([norm(r.name), r.placement, days, ...(r.placement === 'fixed'
    ? [r.time, n, n > 1 ? r.anchor : null, [...(r.dates || [])].sort(), [...(r.skip || [])].sort()]
    : [r.perWeek, r.minDur, r.maxDur])]);
}

/**
 * Wird eine Gewohnheit auf Handy und PC je einmal angelegt, hat sie zwei Kennungen, und der Abgleich hält
 * sie für zwei verschiedene. Die zuletzt geänderte bleibt, die andere verweist mit `into` auf sie. Beide
 * Geräte kommen zum selben Ergebnis. Absichtlich Doppeltes trägt `twin` und bleibt. Gibt die Anzahl zurück.
 */
function joinTwins(s) {
  const groups = new Map();
  for (const r of Object.values(s.routines)) {
    if (r.deleted || r.twin || !norm(r.name)) continue;
    const k = twinKey(r);
    groups.set(k, [...(groups.get(k) || []), r]);
  }
  let joined = 0;
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    const [keep, ...rest] = g.sort((a, b) => !!b.active - !!a.active || (b._u || 0) - (a._u || 0) || (a.id < b.id ? -1 : 1));
    for (const r of rest) { s.routines[r.id] = { ...r, deleted: true, into: keep.id, _u: tick(r._u) }; joined++; }
  }
  return joined + repoint(s);
}

/** Haken, Feedback und Geplantes einer zusammengeführten Gewohnheit gehören jetzt zur verbliebenen */
function repoint(s) {
  const to = new Map(Object.values(s.routines).filter((r) => r.deleted && r.into).map((r) => [r.id, r.into]));
  if (!to.size) return 0;
  const target = (id) => { for (let i = 0; to.has(id) && i < 20; i++) id = to.get(id); return id; };
  let n = 0;
  // ohne neue Zeitstempel: Jedes Gerät rechnet dasselbe aus
  for (const [k, c] of Object.entries(s.checks)) if (to.has(c.refId)) { s.checks[k] = { ...c, refId: target(c.refId) }; n++; }
  for (const [ws, p] of Object.entries(s.plans)) {
    const hit = [...(p.blocks || []), ...(p.unplaced || [])].filter((b) => to.has(b.refId));
    if (!hit.length) continue;
    const moved = new Set(hit.map((b) => b.id)), ids = new Set(hit.map((b) => target(b.refId)));
    const plan = { ...p, blocks: p.blocks.map((b) => (to.has(b.refId) ? { ...b, refId: target(b.refId) } : b)),
      unplaced: (p.unplaced || []).filter((u) => !to.has(u.refId) && !ids.has(u.refId)) };
    // Am selben Tag doppelt: eine genügt, Abgehaktes bleibt
    const extra = new Set(plan.blocks.filter((b) => moved.has(b.id) && !s.checks[`${b.date}|${b.id}`]?.done
      && plan.blocks.some((o) => o.kind === 'routine' && o.refId === b.refId && o.date === b.date && !moved.has(o.id))).map((b) => b.id));
    s.plans[ws] = extra.size ? patchBlocks(plan, plan.blocks.filter((b) => !extra.has(b.id) && !extra.has(b.parent))) : plan;
    n++;
  }
  return n;
}

/**
 * Planen Handy und PC dieselbe Woche getrennt, gewinnt beim Abgleich der neuere Plan. Häkchen aus dem anderen
 * zeigen dann auf Blöcke, die es nicht mehr gibt: In der Liste wären sie weg, gezählt würden sie weiter. Hier
 * bekommen sie den Block derselben Gewohnheit am selben Tag. Ist der auch schon abgehakt, bleibt nur ein Häkchen.
 * Liegt die Gewohnheit drüben an einem anderen Tag dieser Woche, rückt sie auf den Tag, an dem sie geschafft wurde.
 */
function settleChecks(s) {
  let n = 0;
  for (const [k, c] of Object.entries(s.checks)) {
    if (c.deleted || c.kind !== 'routine' || !c.date || !(c.done || c.skipped)) continue;
    const ws = weekStart(c.date);
    let blocks = s.plans[ws]?.blocks;
    if (!blocks || blocks.some((b) => b.id === c.blockId && b.date === c.date)) continue;
    const checkOf = (b) => { const x = s.checks[`${b.date}|${b.id}`]; return x && !x.deleted ? x : null; };
    const home = () => blocks.filter((b) => b.kind === 'routine' && b.refId === c.refId && b.date === c.date);
    let homes = home();
    if (!homes.length && c.done && ws >= weekStart(today())) {
      const b = blocks.find((x) => x.kind === 'routine' && x.refId === c.refId && x.date > c.date && !x.locked && !checkOf(x));
      if (b) {
        const dur = b.end - b.start, at = c.doneAt && new Date(c.doneAt), m = at ? at.getHours() * 60 + at.getMinutes() : b.end;
        const start = Math.max(0, Math.round(((m < DAY_START ? DAY : m) - dur) / 5) * 5); // endet, als sie abgehakt wurde
        s.plans[ws] = patchBlocks(s.plans[ws], blocks.filter((x) => x.parent !== b.id).map((x) => (x === b ? { ...b, date: c.date, start, end: start + dur } : x)));
        blocks = s.plans[ws].blocks;
        homes = home();
      }
    }
    if (!homes.length && c.done && c.spontan) { // war nie geplant: Der Eintrag kommt so zurück, wie er war
      s.plans[ws] = patchBlocks(s.plans[ws], [...blocks, spontanBlock(c)]);
      n++;
    }
    if (!homes.length) continue;
    const b = homes.find((h) => !checkOf(h)?.done) || homes[0];
    const key = `${b.date}|${b.id}`, has = checkOf(b);
    if (c.done || !has) {
      const rest = { flower: has?.flower || c.flower || null, feeling: has?.feeling || c.feeling || null, note: has?.note || c.note || '' };
      const next = has?.done ? { ...has, ...rest, ...(c.flower && !has.flower ? { mini: !!c.mini } : {}) } : { ...c, ...rest, blockId: b.id, title: b.title, mini: !!(c.done ? c : b).mini };
      if (!has || JSON.stringify(next) !== JSON.stringify(has)) s.checks[key] = { ...next, _u: tick(Math.max(c._u || 0, s.checks[key]?._u || 0)) };
    }
    s.checks[k] = { ...c, deleted: true, _u: tick(c._u) };
    n++;
  }
  return n;
}

/** Zwei Gewohnheiten von Hand zusammenführen */
export function joinRoutines(keepId, goneId) {
  const r = state.routines[goneId];
  if (!r || !get('routines', keepId) || keepId === goneId) return;
  state.routines[goneId] = { ...r, deleted: true, into: keepId, _u: tick(r._u) };
  repoint(state);
  emit('routines');
}

/** Daten von außen dazunehmen. Gibt true zurück, wenn sich hier etwas geändert hat. */
function take(data, { first = false } = {}) {
  const before = state;
  // Erster Abgleich dieses Geräts: Gibt es online schon Gewohnheiten, gelten die –
  // die unveränderten Beispiele von hier werden nicht dazugemischt.
  const keepOwn = !first || !Object.values(data.routines || {}).some((r) => !r.deleted);
  const mine = keepOwn ? state : { ...state, routines: Object.fromEntries(Object.entries(state.routines).filter(([, r]) => !untouchedSeed(r))) };
  state = merge(mine, data);
  state.settings = withDefaults(state.settings);
  cleanupSeeds(state);
  joinTwins(state);
  settleChecks(state);
  return !sameData(before, state);
}

/** Wird vom Sync aufgerufen. Meldet sich nur, wenn wirklich etwas Neues dabei war. */
export function absorb(remote) {
  const first = !state.meta?.synced;
  const changed = take(remote, { first });
  state.meta = { ...state.meta, synced: true };
  if (changed || first) emit('sync');
}

// Beim Schließen oder Neuladen sofort speichern, nicht erst nach der Wartezeit
globalThis.addEventListener?.('pagehide', () => { if (saveTimer) { clearTimeout(saveTimer); save(); } });

// Zweites Fenster derselben App: Änderungen übernehmen, statt sie beim nächsten Speichern zu überschreiben
globalThis.addEventListener?.('storage', (e) => {
  if (e.key !== KEY || !e.newValue) return;
  const data = decode(e.newValue);
  if ((data.meta?.resetAt || 0) > (state.meta?.resetAt || 0)) state = { ...data, settings: withDefaults(data.settings) };
  else if (!take(data)) return;
  emit('sync');
});

/** Für Export/Sync: nur die synchronisierbaren Daten (ohne lokale Meta-Infos wie Login) */
export function snapshot() {
  const { meta, ...rest } = state;
  return { ...rest, meta: { onboarded: meta?.onboarded } };
}

/** Nur, womit die App etwas anfangen kann: Ein kaputter Eintrag in einer Datei soll nicht alles lahmlegen */
function usable(data) {
  const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x), day = /^\d{4}-\d{2}-\d{2}$/;
  const fits = {
    shifts: (x, k) => day.test(k) && (x.deleted || ['early', 'late', 'off', 'vacation', 'sick'].includes(x.type)), days: (x, k) => day.test(k),
    routines: (x) => x.deleted || (typeof x.name === 'string' && x.minDur > 0),
    tasks: (x) => x.deleted || (typeof x.title === 'string' && x.dur > 0),
    events: (x) => x.deleted || (day.test(x.date) && !!x.start && !!x.end),
    checks: (x) => x.deleted || day.test(x.date),
    plans: (x, k) => x.deleted || (day.test(k) && x.weekStart === k && Array.isArray(x.blocks) && x.blocks.every((b) => isObj(b) && day.test(b.date) && Number.isFinite(b.start) && Number.isFinite(b.end))),
  };
  return { ...data, settings: isObj(data.settings) ? data.settings : {}, meta: isObj(data.meta) ? data.meta : {},
    ...Object.fromEntries(COLLECTIONS.map((c) => [c, Object.fromEntries(Object.entries(isObj(data[c]) ? data[c] : {}).filter(([k, x]) => isObj(x) && fits[c](x, k)))])) };
}

/** Sicherung laden: wird mit den vorhandenen Daten zusammengeführt, neuere Einträge gewinnen */
export function importData(data) {
  take(usable(data), { first: true });
  state.meta = { ...state.meta, onboarded: true };
  localStorage.removeItem(`${PREFIX}shot`); // der Vorrat fürs nächste Öffnen (js/app.js) zeigt noch den alten Stand
  emit('import');
}

export function resetAll() {
  state = seed();
  state.meta.resetAt = Date.now();
  localStorage.removeItem(`${PREFIX}shot`);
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
