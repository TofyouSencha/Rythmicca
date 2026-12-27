// Wiederkehrende Termine, doppelte Gewohnheiten und der App-Kalender: node tests/events.test.mjs
import assert from 'node:assert/strict';

// Uhr: Mittwoch, 16.12.2026, 12:00 – lässt sich vorstellen
const RealDate = Date;
let now = new RealDate(2026, 11, 16, 12, 0).getTime();
globalThis.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(now); } static now() { return now++; } };
const clock = (d, h, m = 0) => { now = new RealDate(2026, 11, d, h, m).getTime(); };

const mem = new Map([['rhythmus.token', JSON.stringify({ access: 'x', exp: now + 9e9 })], ['rhythmus.googleLinked', '1']]);
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.window = globalThis;
globalThis.document ??= {};
globalThis.dispatchEvent ??= () => true;
const T = await import('../js/time.js');
const S = await import('../js/store.js');
const L = await import('../js/logic.js');
const P = await import('../js/planner.js');
const G = await import('../js/google.js');

const { planted } = await import('../js/garden.js');
for (const r of S.list('routines')) S.remove('routines', r.id);
const ws = '2026-12-14', next = '2026-12-21', day = (i) => T.addDays(ws, i);
for (let i = 0; i < 14; i++) S.put('shifts', day(i), { type: 'off', start: null, end: null });
S.put('shifts', day(3), { type: 'late', start: '13:30', end: '22:00' }); // Do
S.put('shifts', day(7), { type: 'late', start: '13:30', end: '22:00' }); // Mo
const habit = (id, o) => S.put('routines', id, { id, name: id, emoji: '🌿', color: 'sage', minDur: 30, maxDur: 30, perWeek: 7, placement: 'flex', days: [], mini: null, active: true, deleted: false, ...o });
habit('sport');
L.generatePlan(ws); L.generatePlan(next);
const on = (title, w = ws) => S.get('plans', w).blocks.filter((b) => b.title === title).map((b) => b.date);
const series = (title) => S.list('events').filter((e) => e.title === title);

// ---------- Regeln einer Serie ----------
const ev = (o) => ({ id: 's', title: 'x', date: '2026-12-16', start: '17:00', end: '17:30', buffer: 0, ...o });
const days = (repeat, from = ws, to = '2027-01-10') => P.occurrences([ev({ repeat })], from, to).map((e) => e.date);
assert.equal(days({ every: 1, days: [] }).length, 26, 'jeden Tag, nicht vor dem Beginn');
assert.deepEqual(days({ every: 1, days: [1], until: '2026-12-29' }), ['2026-12-22', '2026-12-29']);
assert.deepEqual(days({ every: 2, days: [2, 4], skip: ['2026-12-18'] }), ['2026-12-16', '2026-12-30', '2027-01-01']);
assert.deepEqual(P.occurrences([ev({})], ws, next).map((e) => [e.id, e.date]), [['s', '2026-12-16']], 'ein einzelner Termin bleibt, wie er ist');
assert.deepEqual(days({ every: 1, days: [] }, '2027-03-27', '2027-03-30').length, 4, 'auch über die Zeitumstellung');

// ---------- Jeden Tag um 17 Uhr essen ----------
const essen = { title: 'Essen', emoji: '🍽️', date: '2026-12-16', start: '17:00', end: '17:30', buffer: 0, note: '', repeat: { every: 1, days: [], until: null, skip: [] } };
assert.equal(L.saveEvent(null, essen), true);
const free = [2, 4, 5, 6].map(day), free2 = [8, 9, 10, 11, 12, 13].map(day);
assert.deepEqual(on('Essen'), free, 'ab heute jeden Tag; bei der Arbeit fällt es aus');
assert.deepEqual(on('Essen', next), free2, 'auch in der schon geplanten nächsten Woche');
assert.ok(!L.planIsStale(ws) && !L.planIsStale(next));
const blocks = S.get('plans', ws).blocks;
for (const e of blocks.filter((b) => b.title === 'Essen')) {
  assert.ok(!blocks.some((b) => b.kind === 'routine' && b.date === e.date && b.start < e.end && b.end > e.start), 'Gewohnheiten machen Platz');
}
assert.equal(new Set(blocks.map((b) => b.id)).size, blocks.length, 'jede Kennung nur einmal');
const ids = blocks.filter((b) => b.title === 'Essen').map((b) => b.id);
L.generatePlan(ws);
assert.deepEqual(S.get('plans', ws).blocks.filter((b) => b.title === 'Essen').map((b) => b.id), ids, 'Kennungen bleiben gleich (für den Google Kalender)');
// Wechselt die Schicht, kommt der Termin zurück
L.saveDays([day(3)], { type: 'off' });
assert.ok(on('Essen').includes(day(3)));
L.saveDays([day(3)], { type: 'late', start: '13:30', end: '22:00' });
assert.ok(!on('Essen').includes(day(3)));
assert.equal(L.blocksOn('2027-01-20').filter((b) => b.title === 'Essen').length, 1, 'auch ohne Wochenplan sichtbar');

// einen Tag auslassen, einen anderen verlegen
const id = series('Essen')[0].id;
L.skipEvent(id, day(4));
assert.deepEqual(on('Essen'), [2, 5, 6].map(day));
L.saveEvent(null, { ...essen, repeat: null, title: 'Essen bei Oma', date: day(5), start: '18:00', end: '20:00' }, { instead: { id, date: day(5) } });
assert.deepEqual([on('Essen'), on('Essen bei Oma')], [[day(2), day(6)], [day(5)]]);

// Zwei Tage später die Uhrzeit ändern: Vergangenes bleibt, Künftiges wandert
clock(18, 9);
assert.equal(L.saveEvent(id, { ...S.get('events', id), start: '18:00', end: '18:30' }), true);
const at = (w) => S.get('plans', w).blocks.filter((b) => b.title === 'Essen').map((b) => [b.date, b.start]);
assert.deepEqual(at(ws), [[day(2), 1020], [day(6), 1080]]);
assert.ok(at(next).every(([, s]) => s === 1080) && at(next).length === 6);
assert.equal(series('Essen').length, 2);
assert.equal(S.get('events', id).repeat.until, '2026-12-17');
// Enddatum setzen ändert dieselbe Serie, Löschen beendet sie
const cur = series('Essen').find((e) => e.id !== id);
L.saveEvent(cur.id, { ...cur, repeat: { ...cur.repeat, until: day(9) } });
assert.deepEqual(on('Essen', next), [day(8), day(9)]);
assert.equal(series('Essen').length, 2);
L.removeEvent(cur.id);
assert.deepEqual([on('Essen'), on('Essen', next)], [[day(2)], []], 'was war, bleibt');
// "alle 2 Wochen" behält beim Ändern seinen Takt
L.saveEvent(null, { ...essen, title: 'Kurs', date: '2026-12-18', repeat: { every: 2, days: [4], until: null, skip: [] } });
clock(22, 9);
const kurs = series('Kurs')[0];
L.saveEvent(kurs.id, { ...kurs, start: '19:00', end: '20:00' });
assert.deepEqual(L.eventsBetween('2026-12-14', '2027-01-20').filter((e) => e.title === 'Kurs').map((e) => [e.date, e.start]),
  [['2026-12-18', '17:00'], ['2027-01-01', '19:00'], ['2027-01-15', '19:00']]);
for (const e of S.list('events')) S.remove('events', e.id);

// ---------- Aus der Gewohnheit "Essen" wird ein Termin ----------
clock(22, 12);
habit('essen', { name: 'Essen', placement: 'fixed', time: '17:00', every: 1, anchor: null, dates: [], skip: [day(10)] });
L.replanAll();
assert.ok(S.get('plans', next).unplaced.some((u) => u.refId === 'essen') || on('Essen', next).length);
const past = S.get('plans', next).blocks.find((b) => b.refId === 'essen');
L.setCheck(past, { done: true, feeling: 'good' });
assert.equal(past.date, day(8));
assert.equal(L.habitToEvent(S.get('routines', 'essen')), 1);
assert.equal(S.get('routines', 'essen'), null);
const kinds = S.get('plans', next).blocks.filter((b) => b.title === 'Essen').map((b) => [b.date, b.kind]);
assert.deepEqual(kinds, [[day(8), 'routine'], ...[9, 11, 12, 13].map((i) => [day(i), 'event'])], 'Abgehaktes bleibt, der Rest sind Termine');
assert.ok(S.list('checks').some((c) => c.refId === 'essen' && c.feeling === 'good'));
assert.ok(!S.get('plans', next).unplaced.some((u) => u.refId === 'essen'));
for (const e of S.list('events')) S.remove('events', e.id);

// Kurz vor oder während der festen Uhrzeit neu geplant: Der heutige Termin bleibt stehen
habit('tee', { name: 'Tee', placement: 'fixed', time: '15:00', every: 1, anchor: null });
L.generatePlan(next);
for (const [h, m] of [[14, 55], [15, 10], [16, 0]]) { clock(22, h, m); L.generatePlan(next); assert.ok(on('Tee', next).includes(day(8)), `${h}:${m}`); }
S.remove('routines', 'tee'); L.unplan('tee');
clock(22, 12);

// ---------- Dieselbe Gewohnheit auf zwei Geräten angelegt ----------
const twin = (o) => ({ id: 'a', name: 'Essen', emoji: '🍽️', color: 'sage', minDur: 30, maxDur: 30, perWeek: 7, placement: 'fixed', time: '17:00', every: 1, anchor: null, dates: [], skip: [], days: [], mini: null, active: true, deleted: false, _u: now, ...o });
const essens = () => S.list('routines').filter((r) => r.name.trim().toLowerCase() === 'essen');
S.put('routines', 'a', twin());
L.generatePlan(next);
const mine = S.get('plans', next).blocks.find((b) => b.refId === 'a');
L.setCheck(mine, { done: true, feeling: 'good' });
const phone = S.snapshot();
phone.routines = { ...phone.routines, b: twin({ id: 'b', name: 'essen ', emoji: '🍝', _u: now + 5000 }) };
phone.checks = { ...phone.checks, x: { date: day(6), blockId: 'x', kind: 'routine', refId: 'b', done: true, _u: now } };
S.absorb(JSON.parse(JSON.stringify(phone)));
assert.deepEqual(essens().map((r) => r.id), ['b'], 'nur eine bleibt, die zuletzt geänderte');
assert.equal(S.list('checks').filter((c) => c.refId === 'b').length, 2, 'Haken von beiden Geräten');
assert.ok(S.get('plans', next).blocks.some((b) => b.id === mine.id && b.refId === 'b'));
assert.ok(!S.get('plans', next).blocks.some((b) => b.refId === 'a'));
L.replanAll();
assert.equal(on('Essen', next).filter((d) => d === mine.date).length + on('essen ', next).filter((d) => d === mine.date).length, 1, 'an keinem Tag doppelt');
// Auch spätere Haken eines Geräts, das noch nichts davon weiß, kommen an
const late = S.snapshot();
late.checks = { ...late.checks, y: { date: day(12), blockId: 'y', kind: 'routine', refId: 'a', done: true, _u: now } };
S.absorb(JSON.parse(JSON.stringify(late)));
assert.equal(S.list('checks').find((c) => c.date === day(12) && c.done)?.refId, 'b');
// Andere Uhrzeit: könnte Absicht sein, also nicht von allein zusammenführen
S.put('routines', 'c', twin({ id: 'c', time: '12:00' }));
S.absorb(JSON.parse(JSON.stringify(S.snapshot())));
assert.equal(essens().length, 2);
assert.equal(S.twinOf(' ESSEN', 'b').id, 'c');
L.joinHabits('b', 'c');
assert.deepEqual(essens().map((r) => r.id), ['b']);
// Ausdrücklich doppelt gewollt
S.put('routines', 'd', twin({ id: 'd', twin: true }));
S.absorb(JSON.parse(JSON.stringify(S.snapshot())));
assert.equal(essens().length, 2);

// ---------- Nur ein Kalender ----------
let calls = [], status = 503, drive = { meta: {} };
globalThis.fetch = async (url, o = {}) => {
  const u = String(url), m = o.method || 'GET';
  const res = (s, b = {}) => ({ ok: s < 400, status: s, headers: { get: () => 'application/json' }, json: async () => b, text: async () => JSON.stringify(b) });
  if (u.includes('/drive/v3/files?')) return res(200, { files: [{ id: 'f' }] });
  if (u.includes('/drive/v3/files/')) { if (m === 'GET') return res(200, drive); drive = JSON.parse(o.body); return res(200); }
  if (/calendars\/[^/]+$/.test(u)) return u.endsWith('/weg') ? res(status) : res(200, { summary: 'Rhythmicca' });
  if (u.endsWith('/calendars')) { calls.push('neu'); return res(200, { id: 'neu1' }); }
  return res(200, { items: [] });
};
S.setSettings({ calendarId: 'weg' });
drive = JSON.parse(JSON.stringify(S.snapshot()));
const plan = { weekStart: next, blocks: [] };
await assert.rejects(G.exportWeek(plan));
globalThis.fetch = ((f) => async (...a) => f(...a))(globalThis.fetch);
assert.deepEqual(calls, [], 'Störung bei Google: kein zweiter Kalender');
status = 404;
// Ein anderes Gerät hat ihn schon ersetzt
drive.settings = { ...drive.settings, calendarId: 'vom-handy', _u: now + 1e6, _f: undefined };
await G.exportWeek(plan);
assert.deepEqual([calls, S.getState().settings.calendarId], [[], 'vom-handy']);
now += 2e6;
S.setSettings({ calendarId: 'weg' });
await Promise.all([G.exportWeek(plan), G.exportWeek(plan)]);
assert.deepEqual([calls, S.getState().settings.calendarId], [['neu'], 'neu1'], 'wirklich gelöscht: genau einer neu');

// Handy und PC einigen sich auf einen anderen Kalender: Im alten bleibt nichts Künftiges stehen, Fremdes und Vergangenes schon
{
  const keep = globalThis.fetch, W = T.weekStart(T.today()), cals = { alt: new Map(), neu: new Map(), fremd: new Map() }, order = [];
  let down = false;
  globalThis.fetch = async (url, o = {}) => {
    const u = new URL(String(url)), m = o.method || 'GET', [, cal, , id] = u.pathname.match(/calendars\/([^/]+)(\/events\/?(.*))?$/) || [];
    const res = (s, b = {}) => ({ ok: s < 400, status: s, headers: { get: () => 'application/json' }, text: async () => JSON.stringify(b) });
    if (!cal) return keep(url, o);
    if (cal === 'verschwunden') return res(404);
    const c = cals[cal];
    if (!u.pathname.includes('/events')) return res(200, { summary: 'Rhythmicca' });
    if (m === 'DELETE') { if (down) return res(400); order.push(`${cal}-`); c.delete(id); return res(200); }
    if (m === 'GET') { const [k, v] = u.searchParams.get('privateExtendedProperty').split('='); return res(200, { items: [...c.values()].filter((e) => e.extendedProperties?.private?.[k] === v) }); }
    const e = JSON.parse(o.body); order.push(`${cal}+`); c.set(e.id || id, { ...e, id: e.id || id }); return res(200);
  };
  const wait = async (f) => { for (let i = 0; i < 400 && !f(); i++) await new Promise((r) => setTimeout(r, 25)); };
  const sync = async (f) => { G.scheduleCalendarSync(W, () => {}, 0); await wait(f); await new Promise((r) => setTimeout(r, 60)); };
  for (const p of S.list('plans')) S.remove('plans', p.weekStart);
  const ex = S.getState().settings.export; S.setSettings({ calendarId: 'alt', autoCalendar: true, export: { ...Object.fromEntries(Object.keys(ex).map((k) => [k, false])), taskRest: false, event: true, winddown: true } }); mem.delete('rhythmus.calUsed'); mem.delete('rhythmus.calSynced');
  L.saveEvent(null, { title: 'Kino', emoji: '📅', date: T.addDays(W, 5), start: '19:00', end: '21:00', buffer: 0, note: '', repeat: null });
  L.generatePlan(W); L.generatePlan(T.addDays(W, 7));
  await sync(() => Object.keys(JSON.parse(mem.get('rhythmus.calSynced') || '{}')).length === 2);
  const n = cals.alt.size; assert.ok(n > 0);
  cals.alt.set('privat', { id: 'privat', summary: 'Selbst eingetragen' });
  cals.alt.set('frueher', { id: 'frueher', extendedProperties: { private: { app: 'rhythmus', week: T.addDays(W, -7), blockId: 'f' } } });
  order.length = 0; S.setSettings({ calendarId: 'neu' });
  // Google streikt beim Aufräumen: Der alte Kalender bleibt vorgemerkt
  down = true; await sync(() => G.getStatus().state === 'error'); assert.deepEqual(JSON.parse(mem.get('rhythmus.calUsed')), ['alt', 'neu']); assert.equal(cals.neu.size, n);
  down = false; await sync(() => JSON.parse(mem.get('rhythmus.calUsed')).length === 1);
  assert.deepEqual([[...cals.alt.keys()].sort(), cals.neu.size, JSON.parse(mem.get('rhythmus.calUsed'))], [['frueher', 'privat'], n, ['neu']]);
  assert.ok(order.lastIndexOf('neu+') < order.indexOf('alt-'), 'erst neu eintragen, dann alt leeren');
  // Ohne Wechsel rührt niemand etwas an, und ein verschwundener Kalender hält den Abgleich nicht auf
  order.length = 0; await sync(() => false || true); assert.deepEqual(order, []);
  mem.set('rhythmus.calUsed', JSON.stringify(['verschwunden', 'neu'])); await sync(() => JSON.parse(mem.get('rhythmus.calUsed')).length === 1);
  assert.deepEqual([JSON.parse(mem.get('rhythmus.calUsed')), order, G.getStatus().state], [['neu'], [], 'ok']);
  S.setSettings({ autoCalendar: false, calendarId: 'neu1', export: ex }); globalThis.fetch = keep;
}

// Abgehakte Termine: Haken und Blume gehören zu genau diesem Tag und gehen mit, wenn der Termin wandert
{
  clock(16, 20);
  const flowers = (d) => planted([d]).filter((c) => c.kind === 'event').map((c) => c.flower);
  L.saveEvent(null, { title: 'Zahnarzt', emoji: '📅', date: day(2), start: '09:00', end: '10:00', buffer: 0, note: '', repeat: null });
  const z = S.list('events').find((e) => e.title === 'Zahnarzt'), zb = P.eventBlock(z);
  L.setCheck(zb, { done: true }); L.setCheck(zb, { flower: 'rose' });
  assert.deepEqual(flowers(day(2)), ['rose']); assert.equal(planted([day(1)]).some((c) => c.title === 'Zahnarzt'), false);
  L.saveEvent(z.id, { ...z, start: '09:30' }); assert.deepEqual(flowers(day(2)), ['rose'], 'andere Uhrzeit: bleibt');
  L.saveEvent(z.id, { ...S.get('events', z.id), date: day(1) });
  assert.deepEqual([flowers(day(1)), flowers(day(2))], [['rose'], []], 'anderer Tag: Die Blume geht mit');
  const e = S.get('events', z.id), check = L.removeEvent(z.id); assert.deepEqual(flowers(day(1)), [], 'gelöscht'); assert.equal(check.flower, 'rose');
  L.restoreEvent(e, check); assert.deepEqual(flowers(day(1)), ['rose'], 'Rückgängig bringt auch die Blume zurück');
  L.removeEvent(z.id);

  // Serie: jeder Tag für sich
  L.saveEvent(null, { title: 'Yoga', emoji: '📅', date: day(0), start: '08:00', end: '08:30', buffer: 0, note: '', overWork: true, repeat: { every: 1, days: [], until: null, skip: [] } });
  const y = S.list('events').find((x) => x.title === 'Yoga'), on = (d) => P.eventBlock({ ...y, id: `${y.id}@${d}`, series: y.id, date: d });
  for (const d of [day(1), day(2)]) L.setCheck(on(d), { done: true, flower: 'rose' });
  assert.ok(!L.getCheck(day(0), on(day(0)).id)); assert.equal(flowers(day(1)).length + flowers(day(2)).length, 2);
  L.saveEvent(null, { ...y, title: 'Yoga im Park', date: day(2), repeat: null }, { instead: { id: y.id, date: day(2) } });
  const one = S.list('events').find((x) => x.title === 'Yoga im Park');
  assert.ok(L.getCheck(day(2), `ev-${one.id}`)?.done && !L.getCheck(day(2), on(day(2)).id), 'nur diesen geändert: Haken geht mit'); assert.equal(flowers(day(2)).length, 1);
  L.skipEvent(y.id, day(1)); assert.deepEqual(flowers(day(1)), [], 'ausgelassen: auch der Haken ist weg');
  assert.equal(L.weekDone(ws), false, 'Termine zählen nicht als Gewohnheit');
  assert.equal(S.list('checks').filter((c) => c.kind === 'event').every((c) => c.refId), true);
}

console.log('✓ Serientermine, Doppelte und Kalender: alle Prüfungen bestanden');
process.exit(0);
