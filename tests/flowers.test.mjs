// Blumen und Bäume: Bilder passen zur Liste, gepflanzt ist genau, was geschafft ist. node tests/flowers.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const { FLOWERS, TREES, MINIS, GRASSES, BUD, SAPLING } = await import('../flowers/flowers.js');
const S = await import('../js/store.js');
const L = await import('../js/logic.js');
const T = await import('../js/time.js');
const G = await import('../js/garden.js');

// ---------- Bilder (gelten auch für ausgetauschte) ----------
for (const [max, all] of [[26, [...FLOWERS, BUD]], [64, [...TREES, SAPLING]], [16, [...MINIS, ...GRASSES]]]) {
  for (const f of all) {
    const b = fs.readFileSync(new URL(`../flowers/${f.id}.png`, import.meta.url));
    assert.equal(b.toString('latin1', 1, 4), 'PNG', `${f.id}: kein PNG`);
    const w = b.readUInt32BE(16), h = b.readUInt32BE(20);
    assert.ok(w <= max && h <= max, `${f.id}: ${w} x ${h} Pixel, höchstens ${max} x ${max}`);
    assert.equal(w, h, `${f.id}: muss quadratisch sein, sonst wird es verzerrt`);
  }
}
// Größenverhältnisse auf Himmel und Wiese: Baum deutlich größer als Blume, Blume größer als Klee, bei gleich großen Bildpunkten
{
  const size = (f) => +G.bed([{ key: 'x', flower: f.id, tree: TREES.includes(f), title: 'x' }], 2).match(/--s:([\d.]+)px/)[1];
  assert.deepEqual([TREES[0], FLOWERS[0], MINIS[0], GRASSES[0]].map(size), [128, 52, 32, 32]);
  // Einzeln gezeigt: auf jedem Bildschirm ungefähr so groß wie gewünscht und auf ganzen Gerätepixeln
  for (const dpr of [1, 1.25, 1.5, 2, 2.625, 3]) for (const [f, box] of [[TREES[0], 84], [TREES[0], 26], [FLOWERS[0], 52], [FLOWERS[0], 26], [MINIS[0], 64], [MINIS[0], 36]]) {
    globalThis.devicePixelRatio = dpr;
    const html = G.sprite(f, box), s = +html.match(/--s:([\d.]+)px/)[1];
    assert.ok(s > box * 0.65 && s < box * 1.35, `${f.id} bei ${dpr}: ${s} statt ${box}`);
    assert.ok(html.includes('fine') || Number.isInteger(+((s * dpr) / (TREES.includes(f) ? 64 : MINIS.includes(f) ? 16 : 26)).toFixed(6)), `${f.id} bei ${dpr}: unscharf`);
  }
  delete globalThis.devicePixelRatio;
}
const all = [...FLOWERS, ...TREES, ...MINIS, ...GRASSES, BUD, SAPLING];
assert.equal(new Set(all.map((f) => f.id)).size, all.length, 'jede id nur einmal');

// ---------- Gewohnheiten: genau, was die Liste als erledigt zeigt ----------
const t = T.today(), ws = T.weekStart(t), week = T.weekDates(ws);
const pause = () => new Promise((r) => setTimeout(r, 3));
const block = (id, date, refId, o = {}) => ({ id, date, kind: 'routine', refId, title: refId, start: 600, end: 660, ...o });
const plan = (blocks) => S.putPlan(ws, { weekStart: ws, blocks, nights: {} });
const A = block('a', t, 'sport'), B = block('b', t, 'lesen'), C = block('c', week[6] === t ? week[0] : week[6], 'sport');
plan([A, B, C]);
const keys = (d = [t]) => G.planted(d).map((c) => c.key);
L.setCheck(B, { done: true, flower: 'tulpe' }); await pause();
L.setCheck(A, { done: true });
assert.deepEqual(keys(), [`${t}|b`, `${t}|a`], 'in der Reihenfolge des Pflanzens');
L.setCheck(A, { done: true, flower: 'kornblume', feeling: 'good' });
assert.deepEqual(keys(), [`${t}|b`, `${t}|a`], 'Blume und Gefühl ändern den Platz nicht');
L.setCheck(B, { done: false });
assert.deepEqual(keys(), [`${t}|a`]);
L.setCheck(B, { done: true });
assert.equal(L.getCheck(t, 'b').flower, null, 'neu abgehakt, neu aussuchen');

// Nur die Mini-Version gemacht: bleibt am Häkchen, auch wenn danach Gefühl oder Notiz dazukommen
L.setCheck(A, { done: true, mini: true, flower: 'gluecksklee' });
L.setCheck(A, { done: true, feeling: 'ok' });
assert.deepEqual([L.getCheck(t, 'a').mini, G.planted([t]).find((c) => c.key === `${t}|a`).flower, G.plantOf('gluecksklee').name], [true, 'gluecksklee', 'Glücksklee']);
L.setCheck(A, { done: false }); L.setCheck(A, { done: true });
assert.equal(L.getCheck(t, 'a').mini, false, 'neu abgehakt gilt wieder der Plan');
const M = { ...A, mini: true };
L.setCheck(A, { done: false }); L.setCheck(M, { done: true });
assert.equal(L.getCheck(t, 'a').mini, true, 'als Mini geplant');
L.setCheck(M, { done: true, mini: false }); L.setCheck(M, { done: true, note: 'x' });
assert.equal(L.getCheck(t, 'a').mini, false, 'doch die volle Einheit');
L.setCheck(A, { done: false }); L.setCheck(B, { done: false }); await pause();
L.setCheck(A, { done: true, mini: true, flower: 'kornblume', feeling: 'good' }); await pause();
L.setCheck(B, { done: true });

// Handy und PC haben getrennt geplant: Häkchen finden zum neuen Block, nichts zählt doppelt
const pc = JSON.parse(JSON.stringify(S.snapshot()));
pc.checks = {};
pc.plans[ws] = { ...pc.plans[ws], generatedAt: Date.now() + 50, _u: Date.now() + 50, blocks: [block('A2', t, 'sport'), block('B2', t, 'lesen'), C] };
S.absorb(pc);
assert.deepEqual(keys().sort(), [`${t}|A2`, `${t}|B2`]);
assert.equal(L.getCheck(t, 'A2').flower, 'kornblume');
assert.equal(L.getCheck(t, 'A2').feeling, 'good');
assert.equal(L.getCheck(t, 'A2').mini, true, 'Mini bleibt Mini');
// Und der Bestand mit überzähligen Häkchen (Stand v1.16) räumt sich auf
const old = JSON.parse(JSON.stringify(S.snapshot()));
old.checks = { [`${t}|alt1`]: { date: t, blockId: 'alt1', kind: 'routine', refId: 'sport', title: 'sport', done: true, _u: Date.now() }, [`${t}|alt2`]: { date: t, blockId: 'alt2', kind: 'routine', refId: 'weg', title: 'weg', done: true, _u: Date.now() } };
S.absorb(old);
assert.deepEqual(keys().sort(), [`${t}|A2`, `${t}|B2`], 'zwei erledigt, zwei gepflanzt');
const before = JSON.stringify(S.snapshot());
S.absorb(JSON.parse(before));
assert.equal(JSON.stringify(S.snapshot()), before, 'nochmal abgleichen ändert nichts');

// Verschoben wandert das Häkchen mit, aus dem Plan entfernt ist es weg
const other = week.find((d) => d !== t && d !== C.date);
L.updateBlock(ws, 'B2', { date: other });
assert.deepEqual([keys(), keys([other])], [[`${t}|A2`], [`${other}|B2`]]);
L.removeBlock(ws, 'B2');
assert.deepEqual(keys([other]), []);

// ---------- Aufgaben: Blume, wichtige ein Baum ----------
S.put('tasks', 'k', { id: 'k', title: 'Klein', dur: 30, important: false, done: false });
S.put('tasks', 'w', { id: 'w', title: 'Wichtig', dur: 30, important: true, done: false });
assert.equal(keys().length, 1, 'offene Aufgaben pflanzen nichts');
L.toggleTask('k', true); await pause(); L.toggleTask('w', true);
let got = G.planted([t]).filter((c) => c.kind === 'task');
assert.deepEqual(got.map((c) => [c.key, c.tree, G.plantOf(c.flower, c.tree).id]), [['task|k', false, 'knospe'], ['task|w', true, 'setzling']]);
S.put('tasks', 'w', { flower: 'eiche' });
S.remove('tasks', 'w'); S.remove('tasks', 'k');
got = G.planted([t]).filter((c) => c.kind === 'task');
assert.deepEqual(got.map((c) => c.flower), ['eiche'], 'aufgeräumt: Ausgesuchtes bleibt stehen');
S.put('tasks', 'n', { id: 'n', title: 'Neu', done: false }); L.toggleTask('n', true); S.put('tasks', 'n', { flower: 'tulpe' }); L.toggleTask('n', false);
assert.equal(S.get('tasks', 'n').flower, null);
// Über den Wochenplan abgehakt zählt sie nur einmal
L.setCheck({ id: 'tb', date: t, kind: 'task', refId: 'n', title: 'Neu' }, { done: true });
assert.equal(G.planted([t]).filter((c) => c.key === 'task|n').length, 1);

// ---------- Ganze Woche geschafft: ein Baum ----------
assert.equal(L.weekDone(ws), false);
assert.ok(!keys(week).includes(`week|${ws}`));
L.setCheck(C, { done: true });
assert.equal(L.weekDone(ws), true);
assert.ok(G.planted(week).some((c) => c.kind === 'week' && c.tree));
assert.ok(!keys().some((k) => k.startsWith('week')), 'steht nur in der Wochenwiese');
L.setDay(ws, { weekTree: 'birke' });
assert.equal(G.planted(week).find((c) => c.kind === 'week').flower, 'birke');
L.setCheck(C, { done: false, skipped: true });
assert.ok(!keys(week).includes(`week|${ws}`));
plan([]);
assert.equal(L.weekDone(ws), false, 'ohne geplante Gewohnheiten kein Baum');

assert.equal(G.plantOf('gibt-es-nicht-mehr').id, 'knospe');
assert.equal(G.plantOf('tulpe', true).id, 'setzling');

// Plätze: immer im Bild und nie genau übereinander
const spots = Array.from({ length: 60 }, (_, i) => G.spot(i));
for (const [i, [x, y]] of spots.entries()) {
  assert.ok(x >= 0 && x < 1 && y >= 0 && y < 1);
  for (const [u, v] of spots.slice(0, i)) assert.ok(Math.hypot(x - u, y - v) > 0.05);
}

// Rückblick: gezählt wird genau das Gepflanzte, der Wochenbaum im Monat seines Sonntags
{
  const { harvest, planted, plantOf } = await import('../js/garden.js'), L = await import('../js/logic.js'), S = await import('../js/store.js'), T = await import('../js/time.js');
  const sum = (l) => l.reduce((s, x) => s + x.n, 0), days = (a, n) => Array.from({ length: n }, (_, i) => T.addDays(a, i));
  for (const id of Object.keys(S.getState().plans)) S.remove('plans', id);
  for (const c of S.list('checks')) S.remove('checks', `${c.date}|${c.blockId}`);
  for (const x of S.list('tasks')) S.put('tasks', x.id, { done: false });
  const put = (date, flower) => { const ws = T.weekStart(date), b = { id: `h-${date}`, date, kind: 'routine', refId: 'lesen', title: 'Lesen', start: 600, end: 630 }; const p = S.get('plans', ws); S.put('plans', ws, { weekStart: ws, nights: {}, deleted: false, ...p, blocks: [...(p?.blocks || []), b] }); L.setCheck(b, { done: true, flower }); };
  put('2026-06-29', 'tulpe'); put('2026-07-01', 'tulpe'); put('2026-07-02', null); // Woche 29.6.–5.7. liegt in zwei Monaten
  const week = harvest(days('2026-06-29', 7)), juni = harvest(days('2026-06-01', 30)), juli = harvest(days('2026-07-01', 31));
  assert.equal(sum(week), planted(days('2026-06-29', 7)).length, 'Woche: so viel wie auf der Wiese');
  assert.deepEqual(week.map((x) => [x.plant.id, x.n]).slice(0, 1), [['tulpe', 2]], 'Häufiges zuerst');
  assert.equal(week.at(-1).plant, plantOf(null), 'Unausgesuchtes zuletzt');
  const tree = L.weekDone('2026-06-29') ? 1 : 0; assert.equal(tree, 1, 'die Woche ist ganz geschafft');
  assert.deepEqual([sum(juni), sum(juli)], [1, 2 + tree], 'der Wochenbaum zählt nur einmal, im Juli');
  assert.deepEqual(harvest(days('2026-03-01', 31)), []);
}
console.log('✓ Blumen und Bäume: alle Prüfungen bestanden');
