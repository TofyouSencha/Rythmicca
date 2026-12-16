// Urlaub, Krankheit und Stärke einer Gewohnheit: node tests/habits.test.mjs
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const T = await import('../js/time.js');
const S = await import('../js/store.js');
const L = await import('../js/logic.js');
const { strength, levelOf } = await import('../js/strength.js');
const { goalOf } = await import('../js/planner.js');

// ---------- Urlaub und Krankheit ----------
for (const r of S.list('routines')) S.remove('routines', r.id);
const ws = T.addDays(T.weekStart(T.today()), 7), day = (i) => T.addDays(ws, i);
const habit = (id, o) => S.put('routines', id, { id, name: id, emoji: '🌿', color: 'sage', minDur: 30, maxDur: 30, perWeek: 7, placement: 'flex', days: [], mini: null, active: true, ...o });
habit('taeglich'); habit('kurs', { placement: 'fixed', time: '18:00', every: 1, perWeek: 7 });
S.put('tasks', 'steuer', { id: 'steuer', title: 'Steuer', dur: 30, important: true, done: false });
for (let i = 0; i < 7; i++) S.put('shifts', day(i), { type: 'off', start: null, end: null });
L.generatePlan(ws);
const on = (i, kind) => L.getPlan(ws).blocks.filter((b) => b.date === day(i) && (!kind || b.kind === kind));
const steuer = () => L.getPlan(ws).blocks.find((b) => b.refId === 'steuer');
assert.equal(steuer().date, day(0));
// etwas von Hand verschoben: macht bei Krankheit trotzdem Platz
L.updateBlock(ws, on(1, 'routine')[0].id, { start: 900, end: 930 });

assert.equal(L.saveDays([day(0), day(1), day(2)], { type: 'sick' }), 1);
assert.equal(L.planIsStale(ws), false, 'der Plan ist schon angepasst');
for (const i of [0, 1, 2]) {
  assert.equal(on(i, 'routine').length + on(i, 'task').length, 0, 'krank: nichts geplant');
  assert.ok(on(i, 'sleep').length, 'der Schlaf bleibt');
}
assert.ok(steuer().date > day(2), 'die Aufgabe wandert auf einen gesunden Tag');
const daily = () => L.getPlan(ws).blocks.filter((b) => b.refId === 'taeglich').length;
assert.equal(daily(), 4);
assert.equal(goalOf({ perWeek: 7 }, 3), 4);
assert.equal(goalOf({ perWeek: 3 }, 0), 3);
assert.match(L.getPlan(ws).unplaced.find((u) => u.refId === 'kurs').reason, /Mo \(krank\)/);
// wieder gesund
L.saveDays([day(2)], { type: 'off' });
assert.ok(on(2, 'routine').length, 'nach der Besserung wird wieder geplant');

// Urlaub: Gewohnheiten ja, Aufgaben nein – beides einstellbar
L.saveDays(Array.from({ length: 7 }, (_, i) => day(i)), { type: 'vacation' });
assert.equal(daily(), 7);
assert.equal(steuer(), undefined);
assert.match(L.getPlan(ws).unplaced.find((u) => u.refId === 'steuer').reason, /ruhen/);
S.setSettings({ vacationHabits: false, vacationTasks: true });
assert.equal(L.planIsStale(ws), true);
L.generatePlan(ws);
assert.equal(daily(), 0);
assert.ok(steuer());
// In Wochen ohne Urlaub ändern die Urlaubsregeln nichts
L.saveDays(Array.from({ length: 7 }, (_, i) => day(i)), { type: 'off' });
L.generatePlan(ws);
S.setSettings({ vacationHabits: true, vacationTasks: false });
assert.equal(L.planIsStale(ws), false);

// Gewöhnliche Woche: Passt eine Aufgabe nicht, steht der Grund dabei
S.put('tasks', 'gross', { id: 'gross', title: 'Umzug', dur: 2000, done: false });
L.generatePlan(ws);
assert.match(L.getPlan(ws).unplaced.find((u) => u.refId === 'gross').reason, /kleinere Schritte/);

// ---------- Stärke ----------
const start = '2026-01-05', days = (n, f) => new Set(Array.from({ length: n }, (_, i) => i).filter(f).map((i) => T.addDays(start, i)));
const run = (n, f, o = {}) => strength({ perWeek: 7, done: days(n, f), planned: days(n, () => true), counts: () => true, to: T.addDays(start, n - 1), ...o }).value;
assert.equal(strength({ perWeek: 3, done: new Set(), planned: days(9, () => true), counts: () => true, to: T.addDays(start, 9) }), null);
const full = run(60, () => true);
assert.ok(full > 0.9, 'zwei Monate täglich: fest verwurzelt');
assert.equal(levelOf(full), 'Fest verwurzelt');
assert.ok(full - run(60, (i) => i !== 50) < 0.06, 'ein verpasster Tag kostet kaum etwas');
assert.ok(run(60, (i) => i < 46) > 0.4, 'nach zwei Wochen Pause ist noch viel da');
assert.ok(run(60, (i) => i % 7 < 3, { perWeek: 3 }) > 0.7, 'zählt ist das Wochenziel, nicht jeder Tag');
// Krank: die Stärke bleibt stehen
const sick = days(60, (i) => i >= 40 && i < 50);
assert.ok(Math.abs(run(60, (i) => i < 40 || i >= 50, { counts: (d) => !sick.has(d) }) - run(50, () => true)) < 1e-9);
// Der heutige Tag zählt erst, wenn er geschafft ist
assert.equal(run(30, (i) => i < 29), run(29, () => true));
// Feste Termine: Nur die Tage, an denen sie dran waren
const weekly = { perWeek: 1, fixed: true, planned: days(84, (i) => i % 7 === 1) };
assert.ok(run(84, (i) => i % 7 === 1, weekly) > run(84, (i) => i % 14 === 1, weekly));
for (let k = 0; k < 300; k++) { const v = run(40, (i) => (i * 7919 + k * 31) % 5 < 2, { perWeek: 1 + (k % 7) }); assert.ok(v >= 0 && v <= 1); }

console.log('✓ Urlaub, Krankheit und Stärke: alle Prüfungen bestanden');
process.exit(0);
