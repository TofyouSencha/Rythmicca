// Der Tag wechselt um 4 Uhr, nicht um Mitternacht: node tests/daystart.test.mjs
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const RealDate = Date;
let now = 0;
globalThis.Date = class extends RealDate {
  constructor(...a) { if (a.length) super(...a); else super(now); }
  static now() { return now; }
};
const at = (y, m, d, h, min = 0) => { now = new RealDate(y, m - 1, d, h, min).getTime(); };

const T = await import('../js/time.js');
const S = await import('../js/store.js');
const L = await import('../js/logic.js');

for (const [when, day, min] of [
  [[2026, 12, 16, 23, 59], '2026-12-16', 1439], [[2026, 12, 17, 0, 0], '2026-12-16', 1440], [[2026, 12, 17, 3, 59], '2026-12-16', 1679],
  [[2026, 12, 17, 4, 0], '2026-12-17', 240], [[2027, 1, 1, 1, 30], '2026-12-31', 1530], // Jahreswechsel
  [[2027, 3, 28, 1, 30], '2027-03-27', 1530], [[2027, 3, 28, 4, 10], '2027-03-28', 250], // Sommerzeit beginnt
  [[2027, 10, 31, 3, 30], '2027-10-30', 1650], [[2027, 10, 31, 4, 10], '2027-10-31', 250], // und endet
]) { at(...when); assert.equal(T.today(), day, when.join()); assert.equal(T.nowMin(), min, when.join()); }

// Spätschicht bis 00:30: Um 00:15 läuft sie noch, nach der Nacht von Sonntag auf Montag gilt noch die alte Woche
at(2026, 12, 20, 12);
const sun = '2026-12-20', ws = '2026-12-14';
S.put('shifts', sun, { type: 'late', start: '16:00', end: '00:30' });
S.put('events', 'feier', { id: 'feier', title: 'Feier', date: '2026-12-21', start: '01:00', end: '02:00', buffer: 0 });
L.generatePlan(ws);
at(2026, 12, 21, 0, 15);
assert.equal(T.weekStart(T.today()), ws);
const running = () => L.blocksOn(T.today()).filter((b) => b.start <= T.nowMin() && b.end > T.nowMin()).map((b) => b.title);
assert.deepEqual(running(), ['Spätschicht']);
at(2026, 12, 21, 1, 30); // Termin kurz nach Mitternacht gehört zum Abend davor …
assert.deepEqual(running().filter((x) => x === 'Feier'), ['Feier']);
at(2026, 12, 21, 12); // … und steht am nächsten Tag nicht noch einmal
assert.equal(L.blocksOn(T.today()).some((b) => b.title === 'Feier'), false);

// Nachts neu planen legt nichts auf den Rest der Nacht
at(2026, 12, 17, 0, 30);
const plan = L.generatePlan(ws);
assert.ok(plan.blocks.filter((b) => ['routine', 'task'].includes(b.kind)).every((b) => b.date > '2026-12-16'), 'nichts mehr am alten Tag');

console.log('✓ Tageswechsel um 4 Uhr: alle Prüfungen bestanden');
process.exit(0);
