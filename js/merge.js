// Zusammenführen zweier Datenstände (Handy und PC). Reine Funktionen ohne Seiteneffekte.
//
// Jeder Datensatz trägt `_u` (letzte Änderung). Darunter wird feiner verglichen:
//  - Einstellungen, Tage und Aufgaben Feld für Feld: `_f` = { Feld: Zeitstempel }
//  - Wochenpläne Block für Block: `_u` am Block, Entferntes in `gone` = { Block: Zeitstempel }
//  - alles andere (z. B. Schichten: Art, Beginn und Ende gehören zusammen) als Ganzes
// Ist `_u` neuer als alle feinen Zeitstempel, hat eine App-Version vor 1.14 geschrieben. Dann gilt `_u` für alles.

export const COLLECTIONS = ['shifts', 'routines', 'tasks', 'plans', 'checks', 'days', 'events'];
const BY_FIELD = new Set(['tasks', 'days']);
const NESTED = ['export', 'calColors', 'emojis']; // Gruppen in den Einstellungen, deren Teile einzeln zählen

const eq = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Neuer Zeitstempel: immer nach dem bisherigen, auch wenn die Uhr eines Geräts etwas vorgeht */
export const tick = (prev = 0) => Math.max(Date.now(), (prev || 0) + 1);

// ---------- Feld für Feld ----------

/** { theme, 'export.shift', … } – ohne die Zeitstempel selbst */
export function flat(rec) {
  const out = {};
  for (const [k, v] of Object.entries(rec || {})) {
    if (k === '_u' || k === '_f' || v === undefined) continue;
    if (NESTED.includes(k) && v && typeof v === 'object') for (const [n, w] of Object.entries(v)) out[`${k}.${n}`] = w;
    else out[k] = v;
  }
  return out;
}

function unflat(fields) {
  const out = {};
  for (const [k, v] of Object.entries(fields)) {
    const [group, name] = k.split('.');
    if (name) (out[group] ||= {})[name] = v; else out[k] = v;
  }
  return out;
}

/** Zeitstempel je Feld */
export function stamps(rec) {
  const u = rec?._u || 0, f = rec?._f;
  const fine = f && Math.max(0, ...Object.values(f)) >= u;
  return Object.fromEntries(Object.keys(flat(rec)).map((k) => [k, fine ? f[k] || 0 : u]));
}

/** `_f` steht nur dabei, wenn die Felder verschieden alt sind */
function build(fields, st) {
  const all = Object.values(st), u = Math.max(0, ...all);
  return { ...unflat(fields), _u: u, ...(all.some((t) => t !== u) ? { _f: st } : {}) };
}

/** Datensatz ändern: Nur Felder, die wirklich anders sind, bekommen einen neuen Zeitstempel */
export function patchFields(prev, patch) {
  const before = flat(prev), next = flat({ ...prev, ...patch });
  const st = stamps(prev), now = tick(prev?._u);
  let changed = false;
  for (const k of Object.keys(next)) if (!(k in before) || !eq(before[k], next[k])) { st[k] = now; changed = true; }
  return changed ? build(next, st) : prev;
}

function mergeFields(a, b) {
  const fa = flat(a), fb = flat(b), sa = stamps(a), sb = stamps(b);
  const fields = { ...fa }, st = { ...sa };
  for (const k of Object.keys(fb)) if (!(k in fa) || sb[k] > sa[k]) { fields[k] = fb[k]; st[k] = sb[k]; }
  return build(fields, st);
}

// ---------- Wochenpläne Block für Block ----------

/** `base` = Stand aller Blöcke ohne eigenen Zeitstempel */
function planInfo(p) {
  const last = Math.max(p.generatedAt || 0, p._b || 0, ...p.blocks.map((b) => b._u || 0), ...Object.values(p.gone || {}));
  const coarse = (p._u || 0) > last; // von einer älteren App-Version geschrieben
  const base = coarse ? p._u : p._b || p.generatedAt || 0;
  return { base, coarse, at: (b) => (coarse ? base : b._u || base), gone: p.gone || {} };
}

const byTime = (a, b) => a.date.localeCompare(b.date) || a.start - b.start;
const bare = ({ _u, ...b }) => b;

/**
 * Spontan Geschafftes: Uhrzeit und Aussehen stehen auch im Häkchen. Daraus lässt sich der Block wieder bauen,
 * wenn es noch keinen Wochenplan gibt oder ein anderes Gerät die Woche inzwischen neu geplant hat.
 */
export const spontanBlock = (c) => ({ id: c.blockId, date: c.date, kind: 'routine', refId: c.refId, title: c.title, ...c.spontan, spontan: true, locked: true });

/** Frisch geplante Woche: Alle Blöcke haben denselben Stand */
export function newPlan(prev, data) {
  const now = tick(prev?._u);
  return { ...data, blocks: data.blocks.map(bare), gone: {}, generatedAt: now, exportedAt: null, _u: now };
}

/** Blöcke eines Plans ändern. Geänderte bekommen einen Zeitstempel, entfernte kommen nach `gone`. */
export function patchBlocks(plan, blocks) {
  const now = tick(plan._u), { base } = planInfo(plan);
  const old = new Map(plan.blocks.map((b) => [b.id, b]));
  const gone = { ...plan.gone };
  let changed = false;
  const next = blocks.map((b) => {
    const o = old.get(b.id);
    old.delete(b.id);
    if (o && eq(bare(o), bare(b))) return o;
    changed = true;
    delete gone[b.id];
    return { ...b, _u: now };
  });
  for (const id of old.keys()) { gone[id] = now; changed = true; }
  return changed ? { ...plan, blocks: next.sort(byTime), gone, exportedAt: null, _b: base, _u: now } : plan;
}

function mergePlans(a, b) {
  if (!a.blocks || !b.blocks) return (b._u || 0) > (a._u || 0) ? b : a;
  // Der neuere Vorschlag ist die Grundlage; in den anderen werden nur spätere Handgriffe gesucht
  const [N, O] = (b.generatedAt || 0) > (a.generatedAt || 0) ? [b, a] : [a, b];
  const n = planInfo(N), o = planInfo(O);
  const blocks = new Map(N.blocks.map((x) => [x.id, n.coarse ? { ...x, _u: n.base } : x]));
  const gone = { ...N.gone };
  const bury = (id, t) => { blocks.delete(id); gone[id] = Math.max(gone[id] || 0, t); };
  const stamped = (x) => ({ ...x, _u: o.at(x) });

  if (N.generatedAt === O.generatedAt) {
    const inO = new Set(O.blocks.map((x) => x.id));
    // Fehlt ein Block drüben, wurde er dort entfernt (gemerkt in `gone`) oder hier ergänzt
    const removedAt = (p, other, id) => p.gone[id] ?? (p.base > other.base ? p.base : -1);
    for (const x of O.blocks) {
      const mine = blocks.get(x.id), t = mine ? n.at(mine) : removedAt(n, o, x.id);
      if (o.at(x) > t) { blocks.set(x.id, stamped(x)); delete gone[x.id]; } else if (!mine) gone[x.id] = t;
    }
    for (const x of N.blocks) if (!inO.has(x.id) && n.at(x) <= removedAt(o, n, x.id)) bury(x.id, removedAt(o, n, x.id));
    for (const [id, t] of Object.entries(o.gone)) if (!blocks.has(id)) gone[id] = Math.max(gone[id] || 0, t);
  } else {
    const since = N.generatedAt;
    const showers = (p, id) => p.filter((x) => x.kind === 'shower' && x.parent === id);
    for (const x of O.blocks) {
      const t = o.at(x);
      if (t <= since || !['routine', 'task'].includes(x.kind) || gone[x.id] >= t || (o.coarse && !x.locked)) continue;
      const mine = blocks.get(x.id);
      if (mine && n.at(mine) >= t) continue;
      const same = [...blocks.values()].filter((y) => y.kind === x.kind && y.refId === x.refId);
      // Von Hand verschoben, während woanders neu geplant wurde: ersetzt einen noch unberührten Platz derselben Gewohnheit
      const spot = mine || same.filter((y) => !y.locked && !y._u).sort((p, q) => (q.date === x.date) - (p.date === x.date) || byTime(p, q))[0];
      if (!spot && same.length) continue;
      // Steht die Gewohnheit an diesem Tag schon (z. B. abgehakt oder auch hier verschoben), bliebe sie sonst doppelt
      if (!mine && same.some((y) => y !== spot && y.date === x.date)) continue;
      if (spot) for (const y of [spot, ...showers([...blocks.values()], spot.id)]) bury(y.id, t);
      for (const y of [x, ...showers(O.blocks, x.id)]) { blocks.set(y.id, { ...y, _u: t }); delete gone[y.id]; }
    }
    for (const [id, t] of Object.entries(o.gone)) {
      const mine = blocks.get(id);
      if (t <= since || !mine || n.at(mine) >= t) continue;
      for (const y of [mine, ...showers([...blocks.values()], id)]) bury(y.id, t);
    }
  }
  const _b = N.generatedAt === O.generatedAt ? Math.max(n.base, o.base) : n.base;
  const list = [...blocks.values()].sort(byTime);
  const _u = Math.max(_b, ...list.map((x) => x._u || 0), ...Object.values(gone));
  const exportedAt = Math.max(0, ...[N, O].filter((p) => p._u === _u).map((p) => p.exportedAt || 0)) || null;
  return { ...N, blocks: list, gone, _b, _u, exportedAt };
}

// ---------- Alles zusammen ----------

/** Zeitstempel eines Datensatzes als Text: Gleich heißt gleicher Stand */
function mark(c, x) {
  if (!x) return '';
  const pairs = (o) => Object.entries(o).filter(([, t]) => t).map(([k, t]) => `${k}:${t}`).sort().join();
  if (c === 'plans' && x.blocks) {
    const i = planInfo(x);
    return [x._u, x.exportedAt || 0, pairs(Object.fromEntries(x.blocks.map((b) => [b.id, i.at(b)]))), pairs(i.gone)].join('|');
  }
  return c === 'settings' || BY_FIELD.has(c) ? pairs(stamps(x)) : String(x._u || 0);
}

/** Gleicher Stand? Vergleicht Zeitstempel statt Inhalte, die Reihenfolge ist egal. */
export function sameData(a, b) {
  return mark('settings', a.settings) === mark('settings', b.settings) && !!a.meta?.onboarded === !!b.meta?.onboarded && COLLECTIONS.every((c) => {
    const x = a[c] || {}, y = b[c] || {}, keys = Object.keys(x);
    return keys.length === Object.keys(y).length && keys.every((k) => k in y && mark(c, x[k]) === mark(c, y[k]));
  });
}

export function merge(local, remote) {
  if (!remote) return local;
  const out = { ...local };
  if (remote.settings) out.settings = mergeFields(local.settings, remote.settings);
  for (const c of COLLECTIONS) {
    const m = { ...local[c] };
    for (const [k, v] of Object.entries(remote[c] || {})) {
      const mine = m[k];
      if (!mine) m[k] = v;
      else if (mark(c, mine) === mark(c, v)) continue;
      else if (c === 'plans') m[k] = mergePlans(mine, v);
      else if (BY_FIELD.has(c)) m[k] = mergeFields(mine, v);
      else if ((v._u || 0) > (mine._u || 0)) m[k] = v;
    }
    out[c] = m;
  }
  out.meta = { ...remote.meta, ...local.meta, onboarded: !!(local.meta?.onboarded || remote.meta?.onboarded) };
  return out;
}
