// Mehrere Gewohnheiten vor dem Schlafen am selben Abend. node tests/abend.test.mjs
import assert from 'node:assert/strict';

const RealDate = Date; let now = new RealDate(2026, 11, 15, 12, 0).getTime(); // Dienstag
globalThis.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(now); } static now() { return now++; } };
const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.window ||= globalThis; globalThis.dispatchEvent ||= () => true; globalThis.addEventListener ||= () => {};
globalThis.document ||= { addEventListener() {}, visibilityState: 'visible' };
const P = await import('../js/planner.js'), T = await import('../js/time.js'), S = await import('../js/store.js'), L = await import('../js/logic.js');
const { DEFAULT_SETTINGS } = await import('../js/settings-defaults.js');

const W = '2026-12-14', days = T.weekDates(W), s = { ...DEFAULT_SETTINGS, bedStack: true };
const habit = (id, o = {}) => ({ id, name: id, emoji: '📖', color: 'sage', minDur: 20, maxDur: 20, perWeek: 7, placement: 'bedtime', days: [], mini: null, active: true, ...o });
const plan = (o) => P.planWeek({ weekStart: W, settings: s, shifts: {}, routines: [], tasks: [], events: [], seed: 3, ...o });
const evening = (p, d, ids = ['lesen', 'schreiben', 'tee']) => p.blocks.filter((b) => b.date === d && b.kind === 'routine' && ids.includes(b.refId)).sort((a, b) => a.start - b.start);
const clash = (bs) => bs.filter((b) => !['sleep', 'winddown'].includes(b.kind)).flatMap((a, i, all) => all.slice(i + 1).filter((b) => a.date === b.date && a.start < b.end && b.start < a.end).map((b) => `${a.date} ${a.title}/${b.title}`));
/** Lückenlos hintereinander, das Letzte endet mit der Schlafenszeit */
const inRow = (p, d, n) => { const e = evening(p, d); assert.equal(e.length, n, `${d}: ${e.map((b) => b.title)}`); e.forEach((b, i) => assert.equal(b.end, e[i + 1]?.start ?? p.nights[d].bed)); };

// Jeden Abend beides, ohne Überschneidung. Ausgeschaltet bleibt es bei einer, mit einem Hinweis, wo es geht
{
  const two = [habit('lesen'), habit('schreiben')], p = plan({ routines: two });
  for (const d of days) inRow(p, d, 2);
  assert.deepEqual([clash(p.blocks), p.unplaced], [[], []]);
  const off = plan({ routines: two, settings: { ...s, bedStack: false } });
  for (const d of days) assert.equal(evening(off, d).length, 1);
  assert.match(off.unplaced[0].reason, /Einstellungen → Schlaf/);
  for (const d of days) inRow(plan({ routines: [...two, habit('tee', { minDur: 10, maxDur: 10 })] }), d, 3);
}
// Zusammen länger als das Abschalten: Der Abend macht dafür Platz, auch neben anderen Gewohnheiten
{
  const p = plan({ routines: [habit('hobby', { placement: 'lateEvening', minDur: 60, maxDur: 90 }), habit('lesen', { minDur: 30, maxDur: 45 }), habit('schreiben', { minDur: 30, maxDur: 30 })] });
  for (const d of days) inRow(p, d, 2);
  assert.deepEqual(clash(p.blocks), []); assert.ok(!p.blocks.some((b) => b.kind === 'winddown'), 'der ganze Ausklang ist gefüllt');
  assert.equal(p.blocks.filter((b) => b.refId === 'hobby').length, 7);
}
// Kurze: Davor bleibt noch Zeit zum Abschalten, genau bis zur ersten Gewohnheit
{
  const p = plan({ routines: [habit('lesen', { minDur: 10, maxDur: 10 }), habit('schreiben', { minDur: 10, maxDur: 10 })] });
  for (const d of days) { const w = p.blocks.find((b) => b.kind === 'winddown' && b.date === d); assert.equal(w.end, evening(p, d)[0].start); assert.equal(p.nights[d].bed - w.start, 30); }
}
// Spätschicht bis 22 Uhr: 45 Minuten zu Hause reichen für zweimal 20. Für zweimal 30 nicht, dann nur eine
{
  const shifts = Object.fromEntries(days.map((d) => [d, { type: 'late', start: '13:30', end: '22:00' }])), two = (m) => [habit('lesen', { minDur: m, maxDur: m }), habit('schreiben', { minDur: m, maxDur: m })];
  const p = plan({ shifts, routines: two(20) }); for (const d of days) { inRow(p, d, 2); assert.ok(evening(p, d)[0].start >= 22 * 60 + 15); }
  const q = plan({ shifts, routines: two(30) }); for (const d of days) assert.equal(evening(q, d).length, 1);
  assert.match(q.unplaced[0].reason, /Abend ist dafür zu kurz/);
}
// Viele Zufallswochen mit Schichten und Terminen: nie übereinander, nie vor der Heimkehr, nie nach der Schlafenszeit
{
  let x = 11; const rnd = () => { x = (x * 16807) % 2147483647; return x / 2147483647; }, pick = (a) => a[Math.floor(rnd() * a.length)];
  let both = 0;
  for (let i = 0; i < 250; i++) {
    const shifts = Object.fromEntries(days.map((d) => [d, pick([{ type: 'off' }, { type: 'early', start: '07:00', end: '15:30' }, { type: 'late', start: '13:30', end: '22:00' }, { type: 'late', start: '15:30', end: '24:00' }])]));
    const events = rnd() < 0.5 ? [{ id: 'e', title: 'T', date: pick(days), start: pick(['18:00', '20:00', '21:30']), end: pick(['22:00', '23:30']), buffer: pick([0, 30]) }] : [];
    const len = () => pick([10, 20, 30, 45]), h = (id, pl) => { const a = len(); return habit(id, { placement: pl, minDur: a, maxDur: a + pick([0, 15]), perWeek: 1 + Math.floor(rnd() * 7) }); };
    const p = plan({ settings: { ...s, windDown: pick([0, 15, 30, 60]) }, shifts, events, seed: i + 1, routines: [h('lesen', 'bedtime'), h('schreiben', 'bedtime'), h('a', 'lateEvening'), h('b', 'flex')] });
    const mine = p.blocks.filter((b) => ['lesen', 'schreiben'].includes(b.refId));
    assert.deepEqual(clash(p.blocks.filter((b) => ['routine', 'task', 'commute'].includes(b.kind))), [], `Woche ${i}`);
    for (const b of mine) { assert.ok(b.end <= p.nights[b.date].bed && b.end > b.start); const home = p.blocks.find((c) => c.date === b.date && c.title === 'Heimweg'); assert.ok(!home || b.start >= home.end); }
    for (const w of p.blocks.filter((b) => b.kind === 'winddown')) assert.ok(!mine.some((b) => b.date === w.date && b.start < w.end && w.start < b.end), `Abschalten, Woche ${i}`);
    for (const d of days) if (evening(p, d).length === 2) both++;
  }
  assert.ok(both > 300, `oft beides: ${both}`);
}

// In der App: Der Schalter ergänzt nur, was fehlt, und nimmt es wieder heraus
{
  for (const r of S.list('routines')) S.remove('routines', r.id);
  S.put('routines', 'lesen', habit('lesen', { order: 0 })); S.put('routines', 'schreiben', habit('schreiben', { order: 1 })); S.put('routines', 'hobby', habit('hobby', { placement: 'flex', minDur: 60, maxDur: 60, perWeek: 4, order: 2 }));
  for (const w of [W, T.addDays(W, 7)]) L.generatePlan(w);
  const coming = days.filter((d) => d >= T.today()), before = JSON.stringify(L.getPlan(W).blocks.filter((b) => b.kind === 'routine').map((b) => [b.id, b.date, b.start]).sort());
  assert.equal(L.planIsStale(W), false); assert.equal(evening(L.getPlan(W), coming[0]).length, 1);
  const hash = L.getPlan(W).hash; S.setSettings({ bedStack: false }); assert.equal(L.planIsStale(W), false); assert.ok(!hash.includes('bedStack'), 'Pläne von vorher bleiben gültig');
  assert.equal(L.setBedStack(true), 2);
  for (const d of coming) inRow(L.getPlan(W), d, 2);
  for (const d of T.weekDates(T.addDays(W, 7))) inRow(L.getPlan(T.addDays(W, 7)), d, 2);
  const now2 = L.getPlan(W).blocks.filter((b) => b.kind === 'routine').map((b) => JSON.stringify([b.id, b.date, b.start]));
  for (const b of JSON.parse(before)) assert.ok(now2.includes(JSON.stringify(b)), 'was schon stand, bleibt stehen');
  assert.equal(L.planIsStale(W), false); assert.equal(L.planIsStale(T.addDays(W, 7)), false);
  const [a] = evening(L.getPlan(W), days[1]); L.setCheck(a, { done: true, flower: 'rose' });
  L.setBedStack(false);
  for (const d of coming.slice(1)) assert.equal(evening(L.getPlan(W), d).length, 1, d);
  assert.ok(evening(L.getPlan(W), days[1]).some((b) => b.id === a.id), 'Geschafftes bleibt'); assert.equal(L.planIsStale(W), false);
  // Der Abend ist schon verplant: Nur dort rückt anderes
  for (const w of [W, T.addDays(W, 7)]) L.generatePlan(w);
  S.put('routines', 'hobby', { placement: 'lateEvening', perWeek: 7, minDur: 90, maxDur: 90 }); L.generatePlan(T.addDays(W, 7), { reshuffle: false });
  L.setBedStack(true);
  const p = L.getPlan(T.addDays(W, 7)); for (const d of T.weekDates(T.addDays(W, 7))) inRow(p, d, 2);
  assert.deepEqual(clash(p.blocks), []); assert.equal(p.blocks.filter((b) => b.refId === 'hobby').length, 7);
}
console.log('✓ Mehrere Gewohnheiten vor dem Schlafen: alle Prüfungen bestanden');
