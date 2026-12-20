// Spontan Geschafftes und die Anordnung der Kacheln auf „Heute“. node tests/spontan.test.mjs
import assert from 'node:assert/strict';

const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
globalThis.window = globalThis; globalThis.dispatchEvent ||= () => {};
const RealDate = Date;
let now = new RealDate(2026, 11, 16, 17, 2).getTime(); // Mittwoch, 17:02
globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } };

const S = await import('../js/store.js'), L = await import('../js/logic.js'), T = await import('../js/time.js');
const { merge } = await import('../js/merge.js');
const { planted, blockOf } = await import('../js/garden.js');
const { VIEWS, defaultTiles, tileLayout, fillIn, shownColumns, flowRows, isShown } = await import('../js/tiles.js');

const t = T.today(), ws = T.weekStart(t);
for (const r of S.list('routines')) S.remove('routines', r.id);
const habit = (id, o = {}) => S.put('routines', id, { id, name: id, emoji: '🔨', color: 'clay', perWeek: 2, minDur: 60, maxDur: 60, placement: 'flex', fallback: 'none', days: [], active: true, deleted: false, ...o });
habit('kupfern');
habit('sport', { minDur: 45, maxDur: 45, mini: { name: '15 Min Mobility', dur: 15 } });

// ---------- Noch kein Wochenplan ----------
{
  const b = L.addSpontan('kupfern');
  assert.deepEqual([b.date, b.start, b.end], [t, 16 * 60, 17 * 60], 'endet jetzt, auf 5 Minuten gerundet');
  assert.equal(L.getPlan(ws), null, 'es entsteht nebenbei kein Plan');
  assert.deepEqual(L.blocksOn(t).map((x) => [x.id, x.spontan]), [[b.id, true]], 'steht trotzdem auf „Heute“');
  assert.equal(planted([t]).length, 1, 'zählt in der Landschaft, auch ohne ausgesuchte Blume');
  assert.equal(blockOf(`${t}|${b.id}`).spontan, true);
  L.generatePlan(ws);
  const all = L.getPlan(ws).blocks.filter((x) => x.refId === 'kupfern');
  assert.equal(all.filter((x) => x.id === b.id).length, 1, 'der neue Plan übernimmt den Eintrag');
  assert.equal(all.length, 2, 'und er zählt zum Wochenziel');
  L.generatePlan(ws, { reshuffle: true });
  assert.equal(L.getPlan(ws).blocks.filter((x) => x.id === b.id).length, 1);
  assert.equal(L.blocksOn(t).filter((x) => x.id === b.id).length, 1, 'nicht doppelt');
  assert.ok(L.strengths().kupfern.value > 0);
  L.removeSpontan(b);
  assert.equal(L.blocksOn(t).some((x) => x.id === b.id), false);
  assert.equal(L.getCheck(t, b.id), null);
}

// ---------- Mit Wochenplan ----------
{
  L.generatePlan(ws);
  const planned = () => L.getPlan(ws).blocks.filter((x) => x.kind === 'routine' && x.refId === 'sport');
  assert.equal(planned().length, 2);
  for (const x of planned()) if (x.date === t) L.updateBlock(ws, x.id, { date: T.addDays(t, 1) });
  assert.equal(L.openToday('sport'), null);
  let b = L.addSpontan('sport');
  const spare = L.spareFor(b);
  assert.ok(spare && spare.id !== b.id && spare.date > t, 'ein Mal zu viel: Das nächste darf entfallen');
  L.removeBlock(ws, spare.id);
  assert.equal(L.spareFor(b), null, 'jetzt passt es wieder');
  // Mini-Version, andere Uhrzeit
  L.setCheck(b, { mini: true, done: true });
  b = L.changeSpontan(b, { start: 12 * 60, end: 12 * 60 + L.usualDur('sport', true) });
  const p = L.getPlan(ws).blocks.find((x) => x.id === b.id), c = L.getCheck(t, b.id);
  assert.deepEqual([p.start, p.end, c.mini, c.done, c.spontan.start], [720, 735, true, true, 720]);
  assert.equal(L.calendarBlocks(L.getPlan(ws)).filter((x) => x.id === b.id).length, 1, 'kommt auch in den Kalender');
  // Nur Spontanes ist noch keine geschaffte Woche
  S.putBlocks(ws, L.getPlan(ws).blocks.filter((x) => x.kind !== 'routine' || x.id === b.id));
  assert.equal(L.weekDone(ws), false);
  L.removeSpontan(b);
  assert.equal(L.getPlan(ws).blocks.some((x) => x.id === b.id), false);
  assert.equal(L.usualDur('kupfern', true), 15, 'ohne eigene Mini-Version 15 Minuten');
}

// ---------- Heute schon eingeplant: kein zweiter Block ----------
{
  L.generatePlan(ws);
  const x = L.getPlan(ws).blocks.find((y) => y.refId === 'kupfern');
  L.updateBlock(ws, x.id, { date: t, start: 20 * 60, end: 21 * 60 });
  assert.equal(L.openToday('kupfern').id, x.id);
  L.setCheck(L.openToday('kupfern'), { done: true });
  assert.equal(L.openToday('kupfern'), null);
}

// ---------- Nach Mitternacht und kurz nach 4 Uhr ----------
{
  const before = now;
  now = new RealDate(2026, 11, 17, 1, 30).getTime();
  const b = L.addSpontan('kupfern');
  assert.deepEqual([b.date, b.start, b.end], [t, 24 * 60 + 30, 25 * 60 + 30], 'gehört noch zum Tag davor');
  L.removeSpontan(b);
  now = new RealDate(2026, 11, 17, 4, 10).getTime();
  const e = L.addSpontan('kupfern');
  assert.deepEqual([e.date, e.start, e.end], [T.addDays(t, 1), 240, 250], 'beginnt nie vor dem Tag');
  L.removeSpontan(e);
  now = before;
}

// ---------- Abgleich: Das andere Gerät hat die Woche neu geplant ----------
{
  now += 60_000;
  const copy = (x) => JSON.parse(JSON.stringify(x));
  habit('lesen', { perWeek: 0 });
  const b = L.addSpontan('lesen');
  const phone = copy(S.getState());
  const pc = copy(phone);
  delete pc.checks[`${t}|${b.id}`];
  const later = pc.plans[ws]._u + 5000;
  pc.plans[ws] = { ...pc.plans[ws], blocks: pc.plans[ws].blocks.filter((x) => x.id !== b.id).map(({ _u, ...x }) => x), gone: {}, generatedAt: later, _b: later, _u: later };
  const m = merge(phone, pc);
  assert.equal(m.plans[ws].blocks.some((x) => x.id === b.id), false, 'der neuere Plan kennt den Eintrag nicht');
  mem['rhythmus.v1'] = JSON.stringify(m);
  const S2 = await import('../js/store.js?neu');
  const back = S2.getState().plans[ws].blocks.filter((x) => x.id === b.id);
  assert.deepEqual(back.map((x) => [x.spontan, x.start, x.refId]), [[true, b.start, 'lesen']], 'das Häkchen bringt ihn zurück');
}

// ---------- Kacheln ----------
{
  for (const [view, { tiles }] of Object.entries(VIEWS)) {
    const all = Object.keys(tiles).sort();
    for (const n of [1, 2, 3]) {
      const std = defaultTiles(view, n);
      assert.deepEqual(std.flat().sort(), all, `${view}: Standard für ${n} Spalten ist vollständig`);
      for (const saved of [null, [], 'kaputt', [['habits', 'habits', 'gibtsnicht'], 5, ['sky']], [[], [], [], ['now']]]) {
        const l = tileLayout(std, saved);
        assert.equal(l.length, std.length);
        assert.deepEqual(l.flat().sort(), all, 'nichts fehlt, nichts doppelt');
      }
      assert.deepEqual(tileLayout(std, null), std);
    }
  }
  const std = (n) => defaultTiles('today', n);
  assert.deepEqual(tileLayout(std(1), [['evening', 'habits', 'now', 'tasks', 'sky', 'timeline']])[0], ['evening', 'habits', 'now', 'morning', 'tasks', 'sky', 'caffeine', 'timeline'], 'Neues steht hinter seinem Nachbarn');
  const html = Object.fromEntries(std(1)[0].map((k) => [k, 'x']));
  assert.equal(shownColumns(std(3), html).length, 3);
  assert.deepEqual(shownColumns(std(3), { sky: 'x', evening: 'x' }), [['sky'], ['evening']], 'am Anfang ohne Plan zwei Spalten');
  assert.equal(shownColumns(std(1), { sky: 'x', evening: 'x' }).length, 1);
  // Ausgeblendetes behält seinen Platz, auch wenn drumherum umsortiert wird
  assert.deepEqual(fillIn([['c', 'a']], [['a', 'b', 'c']]), [['c', 'a', 'b']]);
  assert.deepEqual(fillIn([['a'], ['d']], [['a'], ['b', 'd']]), [['a'], ['b', 'd']]);
  const T3 = { a: {}, w: { optional: true } };
  assert.deepEqual([isShown(T3, null, 'a'), isShown(T3, { a: false }, 'a'), isShown(T3, {}, 'w'), isShown(T3, { w: true }, 'w')], [true, false, false, true], 'Zusatz-Widgets sind anfangs aus');
  assert.deepEqual(flowRows(['shifts', 'events', 'calendar', 'plan', 'meadow'], VIEWS.week.tiles), [['shifts', 'events'], ['calendar'], ['plan'], ['meadow']]);
  // Anordnen macht keinen Plan veraltet
  const stale = L.planIsStale(ws);
  S.setSettings({ tiles1: [['habits', 'now']], tilesWeek2: [['events']], tilesOnHabits1: { sport: false } });
  assert.equal(L.planIsStale(ws), stale);
}
console.log('✓ Spontan Geschafftes und Kacheln: alle Prüfungen bestanden');

// ---------- Nachgetragen: zählt für den Tag, an dem es geplant war, nicht für heute ----------
{
  const day = T.addDays(T.today(), -1), w = T.weekStart(day), b = { id: 'nachtrag', date: day, kind: 'routine', refId: 'sport', title: 'sport', start: 600, end: 645 };
  const p = L.getPlan(w); S.put('plans', w, { ...p, weekStart: w, blocks: [...(p?.blocks || []), b] });
  const heute = planted([T.today()]).length, woche = planted([day]).length;
  L.setCheck(b, { done: true, skipped: false, mini: true, flower: 'tulpe' });
  assert.equal(planted([T.today()]).length, heute, 'auf „Heute“ kommt nichts dazu');
  assert.equal(planted([day]).length, woche + 1);
  const x = planted([day]).find((f) => f.key === `${day}|nachtrag`);
  assert.deepEqual([x.date, x.flower], [day, 'tulpe']); assert.equal(L.getCheck(day, 'nachtrag').mini, true);
}
