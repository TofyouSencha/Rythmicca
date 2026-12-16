// Daten dürfen beim Planen, Sichern, Übertragen und Abgleichen nie verloren gehen.
// Läuft mit einem nachgestellten localStorage und Google Drive: node tests/data.test.mjs
import assert from 'node:assert/strict';

const mem = new Map([['rhythmus.token', JSON.stringify({ access: 'x', exp: Date.now() + 9e6 })], ['rhythmus.googleLinked', '1']]);
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.window = globalThis;
globalThis.document ??= {};
globalThis.dispatchEvent ??= () => true;

const S = await import('../js/store.js');
const L = await import('../js/logic.js');
const T = await import('../js/time.js');
const G = await import('../js/google.js');

const ws = T.addDays(T.weekStart(T.today()), 7);
const later = (o, n = 1000) => ({ ...o, _u: (o._u || 0) + n });
for (let i = 0; i < 7; i++) S.put('shifts', T.addDays(ws, i), { type: 'off', start: null, end: null });
S.put('routines', 'lesen', { id: 'lesen', name: 'Lesen', emoji: '📖', color: 'sage', minDur: 20, maxDur: 20, perWeek: 4, placement: 'flex', days: [], mini: null, active: true });
S.put('tasks', 'steuer', { id: 'steuer', title: 'Steuer', dur: 30, important: true, done: false });
L.generatePlan(ws);
const of = (id) => S.get('plans', ws).blocks.filter((b) => b.refId === id);

// Abgehakt bleibt beim neuen Vorschlag stehen und zählt zum Wochenziel
const done = of('lesen')[0];
L.setCheck(done, { done: true });
for (let i = 0; i < 5; i++) L.generatePlan(ws);
assert.ok(of('lesen').some((b) => b.id === done.id && b.start === done.start), 'Abgehaktes bleibt im Plan');
assert.equal(of('lesen').length, 4);

// Kalender-Export überschreibt keine neuere Änderung vom anderen Gerät
const phone = S.snapshot();
phone.plans[ws] = later({ ...phone.plans[ws], blocks: phone.plans[ws].blocks.slice(1) });
S.setExported(ws);
S.absorb(phone);
assert.equal(S.get('plans', ws).blocks.length, phone.plans[ws].blocks.length, 'Plan vom Handy gewinnt');

// Sicherung laden führt zusammen, statt zu ersetzen
const backup = S.snapshot();
S.put('tasks', 'neu', { id: 'neu', title: 'Nach der Sicherung', dur: 15, done: false });
backup.tasks.alt = { id: 'alt', title: 'Nur in der Sicherung', dur: 15, done: false, _u: 5 };
S.importData(backup);
assert.ok(S.get('tasks', 'neu') && S.get('tasks', 'alt'));

// Löschen nimmt Geplantes mit, Erledigtes bleibt
assert.ok(of('steuer').length);
S.remove('tasks', 'steuer'); L.unplan('steuer');
assert.equal(of('steuer').length, 0);
S.remove('routines', 'lesen'); L.unplan('lesen');
assert.ok(of('lesen').every((b) => b.id === done.id));

// Abgleich: hochgeladen wird nur, wenn es etwas Neues gibt
let drive = null, uploads = 0, changes = 0;
S.subscribe((why) => { if (why === 'sync') changes++; });
globalThis.fetch = async (url, o = {}) => {
  if (/calendar/.test(url)) return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => ({ id: 'cal', items: [] }) };
  if (o.method === 'PATCH' || o.method === 'POST') { uploads++; drive = JSON.parse(o.method === 'PATCH' ? o.body : o.body.split('\r\n\r\n')[2].split('\r\n--')[0]); }
  const data = /alt=media/.test(url) ? drive : o.method ? { id: 'f' } : { files: drive ? [{ id: 'f' }] : [] };
  return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => structuredClone(data), text: async () => JSON.stringify(data) };
};
assert.ok(await G.syncNow()); assert.equal(uploads, 1); // erster Abgleich
changes = 0;
assert.ok(await G.syncNow()); assert.equal(uploads, 1); assert.equal(changes, 0); // nichts Neues
S.put('tasks', 'hier', { id: 'hier', title: 'Von hier', dur: 15, done: false });
assert.ok(await G.syncNow()); assert.equal(uploads, 2); assert.equal(drive.tasks.hier.title, 'Von hier');
drive.tasks.dort = { id: 'dort', title: 'Vom Handy', dur: 15, done: false, _u: Date.now() };
assert.ok(await G.syncNow()); assert.equal(uploads, 2); assert.equal(changes, 1); assert.equal(S.get('tasks', 'dort').title, 'Vom Handy');

// Automatische Übertragung in den Kalender: merkt sich den Zeitpunkt an der richtigen Woche
S.setSettings({ autoCalendar: true, calendarId: 'cal' });
L.generatePlan(ws);
await new Promise((ok) => { G.scheduleCalendarSync(ws, (w) => { S.setExported(w); ok(); }, 0); });
assert.deepEqual(Object.keys(S.getState().plans), [ws]);
assert.ok(S.get('plans', ws).exportedAt);

console.log('✓ Daten: alle Prüfungen bestanden');
process.exit(0);
