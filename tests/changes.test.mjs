// Umbenennen lässt den Plan in Ruhe, der Wecker steht auch vor einer ungeplanten Woche da, Vertipptes zählt nicht,
// Gleichzeitiges teilt sich die Breite. node tests/changes.test.mjs
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.window ||= { addEventListener() {}, dispatchEvent() {} };
globalThis.document ||= { addEventListener() {}, visibilityState: 'visible' };
const S = await import('../js/store.js'), L = await import('../js/logic.js'), T = await import('../js/time.js');
const ws = T.weekStart(T.today()), n1 = T.addDays(ws, 7), n2 = T.addDays(ws, 14), t = T.today();
const shift = (d, type, start = null, end = null) => S.put('shifts', d, { type, start, end, deleted: false });
for (let i = 0; i < 21; i++) { const d = T.addDays(ws, i), k = i % 7; k < 3 ? shift(d, 'early', '07:00', '15:30') : k < 5 ? shift(d, 'late', '13:30', '22:00') : shift(d, 'off'); }

// ---------- Umbenennen ----------
S.put('routines', 'kurs', { id: 'kurs', name: 'Kurs', emoji: '🧘', color: 'sage', minDur: 60, maxDur: 60, perWeek: 1, placement: 'fixed', time: '18:00', every: 1, days: [1], dates: [], skip: [], active: true, shower: { full: true, mini: false, dur: 20 }, mini: null });
const shape = () => [ws, n1].map((w) => L.getPlan(w).blocks.map((b) => [b.id, b.date, b.kind, b.start, b.end].join()).join('|')).join('#');
const kurs = () => [ws, n1].flatMap((w) => L.getPlan(w).blocks.filter((b) => b.refId === 'kurs' && b.kind === 'routine'));
const change = (patch) => { const old = S.get('routines', 'kurs'); S.put('routines', 'kurs', { ...old, ...patch }); L.habitChanged('kurs', old); };
for (let round = 0; round < 8; round++) {
  L.generatePlan(ws); L.generatePlan(n1);
  const before = shape();
  change({ name: `Yoga ${round}`, emoji: '🌸', color: round % 2 ? 'sage' : 'sky', gcalColor: '3', cal: false });
  assert.equal(shape(), before, 'nur Name, Symbol, Farbe: kein Block bewegt sich');
  assert.ok(kurs().length && kurs().every((b) => b.title === `Yoga ${round}` && b.emoji === '🌸'), 'der neue Name steht im Plan');
}
change({ anchor: ws }); // ohne Wirkung auf die Tage
const same = shape(); change({ skip: [T.addDays(n2, 1)] });
assert.equal(shape(), same, 'eine Ausnahme außerhalb der geplanten Wochen ändert nichts');
change({ time: '19:00' });
assert.ok(kurs().some((b) => b.date > t && b.start === 19 * 60), 'eine andere Uhrzeit steht gleich im Plan');
change({ days: [5] });
assert.ok(kurs().filter((b) => b.date >= n1).every((b) => T.weekdayIdx(b.date) === 5) && kurs().some((b) => b.date >= n1), 'andere Tage auch');
change({ minDur: 90, maxDur: 90 });
assert.ok(kurs().some((b) => b.date >= n1 && b.end - b.start === 90), 'und eine andere Dauer');
change({ shower: { full: false, mini: false, dur: 20 } });
assert.ok(!L.getPlan(n1).blocks.some((b) => b.kind === 'shower' && kurs().some((k) => k.id === b.parent)), 'ohne Duschen verschwindet es');
change({ active: false });
assert.ok(!kurs().some((b) => b.date >= n1), 'pausiert macht Platz');
change({ active: true });
assert.ok(kurs().some((b) => b.date >= n1), 'wieder aktiv steht sie wieder da');

// ---------- Wecker vor einer ungeplanten Woche ----------
for (const [type, a, b] of [['early', '06:00', '14:00'], ['late', '14:00', '22:00'], ['off'], ['vacation']]) for (const event of [false, true]) {
  shift(n2, type, a, b);
  S.put('events', 'frueh', { id: 'frueh', title: 'Zug', date: n2, start: '05:30', end: '06:00', buffer: 0, note: '', overWork: true, deleted: !event });
  S.remove('plans', n2);
  assert.equal(L.getPlan(n2) || null, null);
  const guess = L.wakeOn(n2);
  L.generatePlan(n2);
  assert.equal(guess, L.getPlan(n2).nights[n2].wake, `${type}${event ? ' mit Termin' : ''}: gleiche Zeit wie nach dem Planen`);
  assert.equal(L.wakeOn(n2), guess);
}
S.remove('plans', n2); S.remove('shifts', n2);
assert.equal(L.wakeOn(n2), null, 'ohne eingetragene Schicht wird nicht geraten');

// ---------- Vertippte Bettzeit ----------
S.setSettings({ bedtime: '22:30' });
const yest = T.addDays(t, -1), day = (v) => S.put('days', t, { date: t, bedActual: v });
for (const planned of [true, false]) {
  const w = T.weekStart(yest);
  if (planned) S.put('plans', w, { ...(L.getPlan(w) || { weekStart: w, blocks: [] }), blocks: [{ kind: 'sleep', date: yest, start: 1350, end: 1860 }], nights: { [yest]: { bed: 1350, wake: 420 } } }); else S.remove('plans', w);
  for (const [v, other] of [['12:00', '00:00'], ['10:30', '22:30'], ['11:15', '23:15']]) {
    assert.match(L.bedTypo(yest, v), new RegExp(`passt nicht zu dieser Nacht. Meintest du ${other}\\?`), `${v}, Plan ${planned}`);
    day(v); assert.equal(L.actualBed(yest), null, `${v} zählt nicht`);
  }
  for (const [v, m] of [['22:30', 1350], ['00:00', 1440], ['00:30', 1470], ['03:30', 1650], ['19:00', 1140]]) {
    assert.equal(L.bedTypo(yest, v), null, v); day(v); assert.equal(L.actualBed(yest), m, v);
  }
  for (const v of [null, '', 'Quatsch']) { assert.equal(L.bedTypo(yest, v), null); day(v); assert.equal(L.actualBed(yest), null); }
}
console.log('✓ Umbenennen, Wecker und Vertipptes: alle Prüfungen bestanden');
process.exit(0);
