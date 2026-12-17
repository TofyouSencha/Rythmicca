// Rest des Tages neu ordnen und Aufgaben gleich einplanen. node tests/reorder.test.mjs
import assert from 'node:assert/strict';

const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
globalThis.window = globalThis; globalThis.dispatchEvent ||= () => {};
const RealDate = Date;
let now = 0;
const at = (h, m = 0, d = 16) => { now = new RealDate(2026, 11, d, h, m).getTime(); };
at(17, 2); // Mittwoch
globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } };

const S = await import('../js/store.js'), L = await import('../js/logic.js'), T = await import('../js/time.js');
const { reorder, freeWindows, findStart } = await import('../js/reorder.js');

// ---------- Reine Rechnung ----------
{
  const it = (id, start, dur, o = {}) => ({ id, start, dur, shower: 0, placement: 'flex', prio: 1, state: 'missed', mini: null, ...o });
  const go = (items, w) => { const r = reorder(items, w, 15); return [Object.fromEntries([...r.placed].map(([k, v]) => [k, [v.start, v.dur, v.mini]])), r.left]; };
  // Kommendes bleibt stehen, Liegengebliebenes füllt die Lücke davor
  assert.deepEqual(go([it('a', 600, 30), it('b', 1140, 60, { state: 'next' })], [[1030, 1320]]), [{ b: [1140, 60, false], a: [1030, 30, false] }, []]);
  // Reicht das nicht, rückt alles der Reihe nach auf
  assert.deepEqual(go([it('a', 600, 90), it('b', 1080, 60, { state: 'next' })], [[1030, 1200]]), [{ a: [1030, 90, false], b: [1135, 60, false] }, []]);
  // Reicht es gar nicht: erst Mini-Version, dann fällt das Unwichtigste heraus
  assert.deepEqual(go([it('a', 600, 60, { prio: 0, mini: { dur: 15, shower: 0 } }), it('b', 700, 60, { prio: 4 })], [[1030, 1130]]), [{ a: [1030, 15, true], b: [1060, 60, false] }, []]);
  assert.deepEqual(go([it('a', 600, 60, { prio: 0 }), it('b', 700, 60, { prio: 4 })], [[1030, 1130]]), [{ b: [1030, 60, false] }, ['a']]);
  // Ein großer Brocken, der nie passt, verdrängt nichts Kleines
  assert.deepEqual(go([it('a', 600, 30, { prio: 0 }), it('b', 700, 180, { prio: 7 })], [[1030, 1130]]), [{ a: [1030, 30, false] }, ['b']]);
  assert.deepEqual(go([it('a', 600, 30)], []), [{}, ['a']]);
  assert.equal(findStart([[1000, 1200]], 60, 'evening'), 1080);
  assert.equal(findStart([[1000, 1200]], 60, 'lateEvening'), 1140);
  assert.equal(findStart([[400, 1200]], 60, 'beforeWork', { work: { start: 700, end: 1100 } }), 640);

  // Zufall: nie doppelt belegt, nie außerhalb, nichts geht verloren
  let x = 11; const R = (n) => { x = (x * 16807) % 2147483647; return x % n; };
  for (let k = 0; k < 4000; k++) {
    const w = []; let p = 600 + R(300); while (p < 1380) { const e = p + 10 + R(200); w.push([p, Math.min(e, 1400)]); p = e + 15 + R(120); }
    const items = Array.from({ length: 1 + R(7) }, (_, i) => it(`i${i}`, 300 + R(1000), 10 + R(100), { shower: R(3) ? 0 : 20, prio: R(6), state: ['next', 'next', 'missed', 'missed', 'now'][R(5)],
      placement: ['flex', 'evening', 'afterWork', 'lateEvening', 'beforeWork'][R(5)], mini: R(3) ? null : { dur: 5 + R(10), shower: 0 } }));
    const { placed, left } = reorder(items, w, 15, { work: R(2) ? { start: 700, end: 1000 } : null });
    assert.equal(placed.size + left.length, items.length);
    const spans = [...placed].map(([id, v]) => { const i = items.find((y) => y.id === id); return [v.start, v.start + v.dur + (v.mini ? i.mini.shower : i.shower)]; }).sort((a, b) => a[0] - b[0]);
    for (const [a, b] of spans) assert.ok(w.some(([s, e]) => a >= s && b <= e), 'liegt in einem freien Fenster');
    spans.forEach((v, i) => { if (i) assert.ok(v[0] - spans[i - 1][1] >= 15, 'Luft dazwischen'); });
    if (!left.length) continue;
    const win = Math.max(0, ...w.map(([s, e]) => e - s));
    if (!placed.size) assert.ok(items.every((i) => i.placement !== 'flex' || (i.mini ? i.mini.dur : i.dur + i.shower) > win - 5), 'leer nur, wenn wirklich nichts passt');
  }
}

// ---------- An echten Plänen ----------
const t = T.today(), ws = T.weekStart(t), thu = T.addDays(t, 1);
for (const r of S.list('routines')) S.remove('routines', r.id);
const habit = (id, o = {}) => S.put('routines', id, { id, name: id, emoji: '🔨', color: 'clay', perWeek: 2, minDur: 60, maxDur: 60, placement: 'flex', fallback: 'none', days: [], active: true, deleted: false, ...o });
const block = (id, refId, from, dur, o = {}) => ({ id, date: t, kind: 'routine', refId, title: refId, emoji: '🔨', color: 'clay', start: T.toMin(from), end: T.toMin(from) + dur, ...o });
habit('kupfern'); habit('sport', { minDur: 45, maxDur: 45, shower: { full: true, mini: false, dur: 20 }, mini: { name: '15 Min Mobility', dur: 15 } }); habit('kurs', { placement: 'fixed', time: '19:00', perWeek: 1 });
L.generatePlan(ws); L.generatePlan(T.addDays(ws, 7));
const base = () => L.getPlan(ws).blocks.filter((b) => !['routine', 'task', 'shower'].includes(b.kind));
const set = (...b) => { S.putBlocks(ws, [...base(), ...b]); for (const c of S.list('checks')) S.remove('checks', `${c.date}|${c.blockId}`); };
const view = (rows) => rows.map((r) => [r.b.id, r.state, r.to && r.to.date, r.to && T.hhmm(r.to.start), r.moved]);
const noClash = (d) => { const b = L.blocksOn(d).filter((x) => x.kind !== 'sleep'); b.forEach((x, i) => b.slice(i + 1).forEach((y) => assert.ok(x.end <= y.start || y.end <= x.start, `${d}: ${x.title} ${T.hhmm(x.start)} und ${y.title} ${T.hhmm(y.start)}`))); };

set(); assert.deepEqual(L.openRest(), [], 'nichts offen, kein Knopf');
set(block('k', 'kupfern', '14:00', 60), block('s', 'sport', '17:30', 45), { id: 'sh', date: t, kind: 'shower', parent: 's', start: T.toMin('18:15'), end: T.toMin('18:35'), title: 'Duschen' }, block('f', 'kurs', '19:00', 60, { fixed: true }));
assert.deepEqual(L.openRest().map((x) => [x.b.id, x.state]), [['k', 'missed'], ['s', 'next']], 'die feste Uhrzeit bleibt außen vor');
{
  const before = JSON.stringify(L.getPlan(ws)), rows = L.proposeRest();
  assert.equal(JSON.stringify(L.getPlan(ws)), before, 'der Vorschlag ändert noch nichts');
  const k = rows.find((r) => r.b.id === 'k'), s = rows.find((r) => r.b.id === 's');
  assert.deepEqual([s.moved, T.hhmm(s.to.start)], [false, '17:30'], 'Sport bleibt');
  assert.deepEqual([k.to.date, T.hhmm(k.to.start)], [t, '20:15'], 'Kupfern kommt nach dem Kurs');
  L.applyRest(rows); noClash(t);
  const b = L.blocksOn(t).find((x) => x.id === 'k');
  assert.deepEqual([b.start, b.locked], [k.to.start, false]);
  assert.deepEqual(view(L.proposeRest()).map((x) => x[4]), [false, false], 'danach gibt es nichts mehr zu tun');
}
// „Nicht heute“: Das Duschen wandert mit, am anderen Tag überschneidet sich nichts
{
  const rows = L.proposeRest({ off: new Set(['s', 'k']) });
  assert.ok(rows.every((r) => r.to && r.to.date > t && r.to.date <= T.addDays(ws, 6)), 'ein anderer Tag dieser Woche');
  L.applyRest(rows);
  const s = L.getPlan(ws).blocks.find((b) => b.id === 's'), sh = L.getPlan(ws).blocks.filter((b) => b.kind === 'shower');
  assert.equal(sh.length, 1); assert.deepEqual([sh[0].id, sh[0].date, sh[0].start], ['sh', s.date, s.end]);
  for (const d of T.weekDates(ws)) noClash(d);
}
// Was gerade läuft, bleibt. Außer man hat noch nicht angefangen: Dann rückt alles auf
at(18, 20); set(block('a', 'kupfern', '18:00', 60), block('b', 'sport', '19:15', 45));
assert.deepEqual(view(L.proposeRest()), [['b', 'next', t, '19:15', false]]);
assert.deepEqual(view(L.proposeRest({ begun: false })), [['a', 'now', t, '18:25', true], ['b', 'next', t, '19:40', true]]);
L.applyRest(L.proposeRest({ begun: false })); noClash(t);
// Wenig Zeit: Sport wird zur Mini-Version, mit dem Weg zurück zur vollen
at(21, 25); set(block('s', 'sport', '15:00', 45));
{
  const [r] = L.proposeRest();
  assert.deepEqual([r.to.mini, r.to.end - r.to.start], [true, 15]);
  L.applyRest([r]);
  const b = L.getPlan(ws).blocks.find((x) => x.id === 's');
  assert.deepEqual([b.title, b.mini, b.full], ['15 Min Mobility', true, { title: 'sport', dur: 45, shower: false }]);
  L.setMini(ws, 's', false);
  assert.deepEqual([L.getPlan(ws).blocks.find((x) => x.id === 's').title, L.getPlan(ws).blocks.find((x) => x.id === 's').mini], ['sport', false]);
}
// Schon im Bett sein sollen: Heute geht nichts mehr, Verpasstes ohne neuen Platz fällt aus und bleibt als „heute nicht“ stehen
at(23, 30); set(block('k', 'kupfern', '14:00', 60), ...T.weekDates(ws).filter((d) => d > t).map((d, i) => ({ ...block(`x${i}`, 'kupfern', '15:00', 60), date: d })));
{
  const rows = L.proposeRest();
  assert.deepEqual(view(rows), [['k', 'missed', null, null, true]]);
  L.applyRest(rows); assert.equal(L.getPlan(ws).blocks.find((b) => b.id === 'k').start, T.toMin('14:00'));
  assert.deepEqual([L.getCheck(t, 'k').skipped, L.getCheck(t, 'k').done], [true, false]); assert.deepEqual(L.openRest(), [], 'und wird nicht mehr angemahnt');
}
// Nach Mitternacht gilt noch der alte Tag
at(0, 30, 17); assert.equal(T.today(), t); S.remove('checks', `${t}|k`); assert.deepEqual(L.openRest().map((x) => x.state), ['missed']);
// Abgehakt, übersprungen, spontan, krank: nichts davon wird verschoben
at(17, 2); set(block('k', 'kupfern', '14:00', 60), block('s', 'sport', '15:30', 45), block('v', 'sport', '20:00', 45, { locked: true }));
assert.deepEqual(L.openRest().map((x) => x.b.id), ['k', 's'], 'von Hand gelegt und noch nicht dran: bleibt');
L.setCheck(L.getPlan(ws).blocks.find((b) => b.id === 'k'), { done: true }); L.setCheck(L.getPlan(ws).blocks.find((b) => b.id === 's'), { done: false, skipped: true });
assert.deepEqual(L.openRest(), []);
set(block('k', 'kupfern', '14:00', 60)); S.put('shifts', t, { type: 'sick', start: null, end: null, deleted: false }); assert.deepEqual(L.openRest(), []); S.remove('shifts', t);

// Auf einen anderen Tag und wieder zurück: lässt sich weiter abhaken, ohne alten Stand
set(block('k', 'kupfern', '20:00', 60));
{
  const k = () => L.getPlan(ws).blocks.find((b) => b.id === 'k');
  L.setCheck(k(), { done: true, flower: 'tulpe' }); L.updateBlock(ws, 'k', { date: thu }); assert.equal(L.getCheck(thu, 'k').done, true);
  L.updateBlock(ws, 'k', { date: t }); assert.deepEqual([L.getCheck(t, 'k')?.done, L.getCheck(t, 'k')?.flower, L.getCheck(thu, 'k')], [true, 'tulpe', null]);
  S.remove('checks', `${t}|k`); L.setCheck(k(), { done: true }); assert.deepEqual([L.getCheck(t, 'k')?.done, L.getCheck(t, 'k')?.flower], [true, null]);
}

// ---------- Aufgaben ----------
const task = (id, o = {}) => S.put('tasks', id, { id, title: id, dur: 30, due: null, important: false, done: false, createdAt: 1, ...o });
set(); task('brief');
{
  const before = L.getPlan(ws).blocks.map((b) => b.id), b = L.planTask('brief');
  assert.deepEqual([b.date, T.hhmm(b.start)], [t, '17:10'], 'nächste freie Lücke, ab jetzt');
  assert.deepEqual(L.getPlan(ws).blocks.map((x) => x.id).filter((x) => x !== b.id), before, 'sonst verschiebt sich nichts');
  assert.equal(L.planTask('brief'), null, 'nicht doppelt'); noClash(t);
  task('gross', { dur: 600 }); assert.equal(L.planTask('gross'), null, 'zu groß für jede Lücke');
  at(21, 50); task('spaet', { due: t }); assert.equal(L.planTask('spaet'), null, 'nie nach der Deadline');
  task('bald'); assert.equal(L.planTask('bald').date, thu);
  // Verpasste Aufgabe: geht auf morgen, auch über die Wochengrenze
  at(21, 50, 20); const so = T.today(); S.putBlocks(ws, [...base(), { id: 'tb', date: so, kind: 'task', refId: 'bald', title: 'bald', start: 900, end: 930 }]);
  const rows = L.proposeRest(); assert.equal(rows[0].to.date, T.addDays(so, 1)); L.applyRest(rows);
  assert.equal(L.getPlan(ws).blocks.some((b) => b.id === 'tb'), false); assert.equal(L.getPlan(T.addDays(ws, 7)).blocks.filter((b) => b.id === 'tb').length, 1); noClash(T.addDays(so, 1));
}
// Der Plus-Knopf darf Wochenpläne nicht als veraltet markieren
at(17, 2); S.setSettings({ quickAdd: true }); L.generatePlan(ws); S.setSettings({ quickAdd: false }); assert.equal(L.planIsStale(ws), false);
assert.ok(freeWindows([], { wake: 480, bed: 1350 }, { windDown: 30, morningSlack: 45, gap: 15 })[0][0] === 525);

console.log('✓ Rest des Tages und Einplanen: alle Prüfungen bestanden');
