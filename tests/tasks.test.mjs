// Aufgaben im Plan: nur einmal und nie nach der Deadline, dazu das Datumsformat. node tests/tasks.test.mjs
import assert from 'node:assert/strict';
const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const RD = Date; let base = new RD(2026, 11, 16, 12, 0).getTime();
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(base); } static now() { return base; } };
const S = await import('../js/store.js'), L = await import('../js/logic.js'), T = await import('../js/time.js');

const W = ['2026-12-14', '2026-12-21', '2026-12-28'];
const where = (id) => S.list('plans').flatMap((p) => p.blocks.filter((b) => b.refId === id)).map((b) => b.date).sort();
const task = (id, o = {}) => S.put('tasks', id, { id, title: id, dur: 60, due: null, important: true, done: false, createdAt: 1, ...o });
const at = (day, h) => { base = new RD(2026, 11, day, h, 0).getTime(); };
const block = (id, date, ref, o = {}) => ({ id, date, kind: 'task', refId: ref, title: ref, start: 840, end: 900, ...o });

// Drei Wochen planen: jede Aufgabe genau einmal, egal in welcher Reihenfolge
for (const order of [W, [...W].reverse()]) {
  for (const i of [1, 2, 3, 4, 5, 6]) task(`a${i}`, { important: i % 2 === 0, due: i === 3 ? '2026-12-24' : null });
  for (const w of order) L.generatePlan(w);
  for (const i of [1, 2, 3, 4, 5, 6]) assert.equal(where(`a${i}`).length, 1, `a${i} genau einmal`);
  assert.ok(where('a3')[0] <= '2026-12-24');
  for (const w of W) L.generatePlan(w, { reshuffle: true });
  for (const i of [1, 2, 3, 4, 5, 6]) assert.equal(where(`a${i}`).length, 1, `a${i} auch nach „Neu vorschlagen“`);
  for (const w of W) S.putBlocks(w, []);
}
for (const i of [1, 2, 3, 4, 5, 6]) S.remove('tasks', `a${i}`);

// Der gemeldete Fall: am 20., 22. und 28. geplant, Deadline 24.
task('karte', { due: '2026-12-24' });
S.putBlocks(W[0], [block('x', '2026-12-20', 'karte')]); S.putBlocks(W[1], [block('y', '2026-12-22', 'karte')]); S.putBlocks(W[2], [block('z', '2026-12-28', 'karte')]);
assert.equal(L.tidyTasks(), true); assert.deepEqual(where('karte'), ['2026-12-20']); assert.equal(L.tidyTasks(), false, 'danach ist Ruhe');
// Von Hand gelegt geht vor
S.putBlocks(W[1], [block('y', '2026-12-22', 'karte', { locked: true })]); L.tidyTasks(); assert.deepEqual(where('karte'), ['2026-12-22']);
// Nur nach der Deadline eingeplant: bekommt einen Platz davor
for (const w of W) S.putBlocks(w, []);
S.putBlocks(W[2], [block('z', '2026-12-28', 'karte')]); L.tidyTasks(); assert.equal(where('karte').length, 1); assert.ok(where('karte')[0] <= '2026-12-24');
// Deadline nachgetragen, auch wenn der Platz von Hand gewählt war
task('paket'); S.putBlocks(W[2], [block('p', '2026-12-29', 'paket', { locked: true })]);
assert.equal(L.applyDue('paket'), null, 'ohne Deadline bleibt alles'); S.put('tasks', 'paket', { due: '2026-12-23' });
const m = L.applyDue('paket'); assert.ok(m.to.date <= '2026-12-23'); assert.deepEqual(where('paket'), [m.to.date]);
// Von Hand hinter die Deadline gelegt: bleibt
S.putBlocks(W[2], [block('q', '2026-12-30', 'paket', { locked: true })]); S.putBlocks(W[0], S.get('plans', W[0]).blocks.filter((b) => b.refId !== 'paket')); S.putBlocks(W[1], S.get('plans', W[1]).blocks.filter((b) => b.refId !== 'paket'));
assert.equal(L.tidyTasks(), false); assert.deepEqual(where('paket'), ['2026-12-30']);
// Kleine Änderungen holen nichts aus einer anderen Woche
task('spaeter'); for (const w of W) S.putBlocks(w, []); S.putBlocks(W[1], [block('s', '2026-12-23', 'spaeter')]);
L.generatePlan(W[0], { around: ['2026-12-18'] }); assert.deepEqual(where('spaeter'), ['2026-12-23']);
// Erledigt: der Eintrag vom Tag bleibt, Doppeltes danach verschwindet
for (const w of W) S.putBlocks(w, []); at(20, 18); S.putBlocks(W[0], [block('x', '2026-12-20', 'karte')]); S.putBlocks(W[1], [block('y', '2026-12-22', 'karte')]);
L.toggleTask('karte', true); L.tidyTasks(); assert.deepEqual(where('karte'), ['2026-12-20']);

// ---------- Verpasst: Beim Planen gibt es einen neuen Platz ----------
{
  for (const x of S.list('tasks')) S.remove('tasks', x.id);
  for (const w of W) S.putBlocks(w, []);
  at(14, 8);
  const day = (id) => where(id).join();
  const setup = () => { S.putBlocks(W[0], [block('m', '2026-12-14', 'miete'), block('v', '2026-12-15', 'vorbei'), block('f', '2026-12-14', 'fertig')]); };
  task('miete'); task('vorbei', { due: '2026-12-16' }); task('fertig', { done: true, doneAt: base }); setup();
  at(17, 9);
  // Ein neuer Termin plant nur seinen Tag neu und rührt die verpasste Aufgabe nicht an
  L.generatePlan(W[0], { around: ['2026-12-18'] }); assert.equal(day('miete'), '2026-12-14');
  L.generatePlan(W[0], { reshuffle: true });
  assert.equal(where('miete').length, 1); assert.ok(day('miete') >= '2026-12-17', 'verpasst: neuer Platz ab heute');
  assert.equal(day('fertig'), '2026-12-14', 'Erledigtes bleibt stehen');
  assert.equal(day('vorbei'), ''); assert.ok(L.getPlan(W[0]).unplaced.some((u) => u.refId === 'vorbei' && u.reason), 'Deadline vorbei: Hinweis statt Stille');
  // Heute verpasst zählt auch, gerade Laufendes und Kommendes nicht
  S.putBlocks(W[0], [block('m', '2026-12-17', 'miete', { start: 420, end: 480 })]); L.generatePlan(W[0]); assert.notEqual(L.taskSchedule('miete').start, 420);
  S.putBlocks(W[0], [block('m', '2026-12-17', 'miete', { start: 520, end: 580 })]); L.generatePlan(W[0]); assert.equal(L.taskSchedule('miete').start, 520, 'läuft gerade');
  // Eine vergangene Woche bleibt, wie sie war
  setup(); at(22, 9); L.generatePlan(W[0]); assert.ok(L.getPlan(W[0]).blocks.some((b) => b.refId === 'miete' && b.date === '2026-12-14'));
}

// ---------- Datum: Tag, Monat, Jahr ----------
assert.equal(T.fmtDateNum('2026-12-04'), '04.12.2026');
const p = (x) => T.parseDate(x, '2026-12-18');
for (const x of ['24.12.2026', '24.12.26', '24.12.', '24.12', '24122026', '241226', '2412', '24-12-2026', '24/12/2026', ' 24. 12. 2026 ']) assert.equal(p(x), '2026-12-24', x);
assert.equal(p('3.1.'), '2027-01-03', 'ohne Jahr: das nächste Mal'); assert.equal(p('4.5.2027'), '2027-05-04', 'Tag zuerst'); assert.equal(p('29.2.'), null); assert.equal(p('29.2.2028'), '2028-02-29');
for (const x of ['12/24/2026', '31.2.2027', '', 'morgen', '24', '0.1.2027']) assert.equal(p(x), null, x);
console.log('✓ Aufgaben und Datumsformat');
