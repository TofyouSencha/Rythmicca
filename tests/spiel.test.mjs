// Das Spiel: Korb, Insel, Boden, Tiere und Speicherung. node tests/spiel.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const S = await import('../js/store.js');
const L = await import('../js/logic.js');
const T = await import('../js/time.js');
const P = await import('../js/spiel.js');
const KEY = 'rhythmus.spiel';
const t = T.today(), noon = (d) => Date.parse(`${d}T12:00`);
const fresh = () => import(`../js/spiel.js?${Math.random()}`); // wie nach dem Neustart der App
const done = (id, o = {}) => S.put('tasks', id, { id, title: `Aufgabe ${id}`, dur: 30, important: false, done: true, doneAt: noon(t), createdAt: 1, ...o });
const left = (m = P) => m.board().basket.flatMap((g) => g.items.map((x) => x.key)).sort();

// ---------- Nur in der Beta ----------
assert.equal(P.gameOn(), false, 'in der Hauptversion gibt es kein Spiel');
assert.match(fs.readFileSync(new URL('../js/app.js', import.meta.url), 'utf8'), /\.\.\.\(BETA \? \{ spiel:/);

// ---------- Korb: die letzten 14 Tage ----------
done('alt', { doneAt: noon(T.addDays(t, -14)) });
done('gerade', { doneAt: noon(T.addDays(t, -13)), flower: 'tulpe' });
done('heute', { flower: 'tulpe' });
done('baum', { important: true, flower: 'eiche' });
done('offen', { done: false, doneAt: null });
assert.deepEqual(left(), ['task|baum', 'task|gerade', 'task|heute'], 'nur Geschafftes, nichts von vor dem Start');
assert.deepEqual(P.board().basket.map((g) => [g.plant.id, g.items.length]), [['eiche', 1], ['tulpe', 2]], 'nach Arten, Bäume zuerst');
assert.equal(P.board().basket[1].items[0].key, 'task|gerade', 'das Älteste kommt zuerst dran');
assert.equal(JSON.parse(mem.get(KEY)).start, T.addDays(t, -13));

// ---------- Pflanzen, umsetzen, zurücknehmen ----------
const before = JSON.stringify(S.snapshot());
assert.deepEqual(P.place('task|heute', 3, 4), []);
assert.equal(P.place('task|gerade', 3, 4), null, 'ein Feld, eine Pflanze');
assert.equal(P.place('task|gerade', 10, 0), null, 'nicht neben die Insel');
assert.equal(P.place('task|gerade', 0.5, 0), null);
assert.deepEqual(left(), ['task|baum', 'task|gerade']);
P.place('task|heute', 5, 5);
assert.deepEqual([...P.board().placed.keys()], ['5,5'], 'umgesetzt, nicht verdoppelt');
assert.equal((await fresh()).board().placed.get('5,5').title, 'Aufgabe heute', 'steht auch nach dem Neustart');
P.take('task|heute');
assert.equal(P.board().placed.size, 0);
assert.equal(JSON.stringify(S.snapshot()), before, 'das Spiel ändert deine Daten nicht');

// ---------- Haken weg: Pflanze weg. Haken wieder da: Pflanze wieder da ----------
P.place('task|heute', 5, 5);
L.toggleTask('heute', false);
assert.equal(P.board().placed.size, 0);
L.toggleTask('heute', true);
assert.equal(P.board().placed.get('5,5').key, 'task|heute');
L.toggleTask('heute', false);
P.place('task|gerade', 5, 5); // inzwischen vergeben
L.toggleTask('heute', true);
assert.equal(P.board().placed.get('5,5').key, 'task|gerade');
assert.ok(left().includes('task|heute'), 'sie liegt dann wieder im Korb');

// ---------- Boden ----------
const G = (list) => [...P.ground(new Map(list.map(([kind, c, r]) => [`${c},${r}`, { kind, c, r }]))).values()];
const n = (g, v) => g.filter((x) => x === v).length;
assert.equal(n(G([['grass', 4, 4]]), 1), 1);
assert.equal(n(G([['mini', 4, 4]]), 1), 1);
assert.equal(n(G([['flower', 4, 4]]), 1), 5);
assert.equal(n(G([['tree', 4, 4]]), 2), 9);
assert.equal(n(G([['tree', 0, 0]]), 2), 4, 'am Rand ist Schluss');
assert.deepEqual([n(G([['tree', 4, 4], ['flower', 5, 4]]), 2), n(G([['flower', 5, 4], ['tree', 4, 4]]), 2)], [9, 9], 'Waldboden bleibt Waldboden');

// ---------- Tiere ----------
const kinds = ['tulpe', 'klatschmohn', 'kornblume', 'lavendel'];
for (let i = 0; i < 40; i++) done(`b${i}`, { flower: kinds[i % 4] });
for (let i = 0; i < 6; i++) done(`e${i}`, { important: true, flower: 'birke' });
S.put('tasks', 'viel', { id: 'viel', title: 'Viel', dur: 30, done: false, createdAt: 1, ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`sub_s${i}`, { title: `s${i}`, n: i, done: true, doneAt: noon(t), flower: 'wollgras' }])) });
let spot = 0;
const put = (key) => { while (P.board().placed.has(`${spot % 10},${Math.floor(spot / 10)}`)) spot++; return P.place(key, spot % 10, Math.floor(spot / 10)).map((a) => a.id); };
P.take('task|gerade');
assert.deepEqual([put('task|b0'), put('task|b4'), put('task|b8')], [[], [], ['marienkaefer']], 'das erste Tier nach drei Pflanzen');
assert.deepEqual([put('task|b1'), put('task|b2'), put('task|b3')], [[], [], ['schmetterling']], 'vier verschiedene Blumen');
assert.deepEqual([put('task|b5'), put('task|b6')], [[], ['biene']]);
assert.deepEqual([0, 1, 2, 3, 4, 5].map((i) => put(`sub|viel|s${i}`).join()), ['', '', '', '', '', 'grashuepfer']);
assert.deepEqual([6, 7, 8, 9].map((i) => put(`sub|viel|s${i}`).join()), ['', '', '', '']);
assert.deepEqual([0, 1, 2].map((i) => put(`task|e${i}`).join()), ['igel', 'meise', 'eichhoernchen']);
for (let i = 3; i < 6; i++) put(`task|e${i}`);
const late = []; for (let i = 7; i < 40; i++) late.push(...put(`task|b${i}`).filter(Boolean));
assert.deepEqual(late, ['reh']);
assert.equal(P.board().animals.length, 8);
for (const k of ['b0', 'b4', 'b8']) L.toggleTask(k, false);
for (const x of [...P.board().placed.values()]) P.take(x.key);
assert.equal(P.board().placed.size, 0);
assert.equal(P.board().animals.length, 8, 'die Tiere bleiben');
assert.deepEqual(put('task|b1'), [], 'und kommen nicht ein zweites Mal');

// Volle Insel
spot = 0;
for (let i = 0; i < 70; i++) done(`v${i}`, { flower: 'tulpe' });
for (const k of left()) { if (P.board().placed.size === 100) break; put(k); }
assert.equal(P.board().placed.size, 100);
assert.ok(P.board().left > 0);
assert.ok([...P.ground(P.board().placed).values()].every(Boolean), 'alles grün');

// ---------- Entdecken: erst nach dem Antippen in Farbe ----------
assert.deepEqual(P.board().found, {}, 'da, aber noch unbekannt');
assert.equal(P.discover('reh'), true);
assert.equal(P.discover('reh'), false, 'nur einmal neu');
assert.equal(P.discover('drache'), false);
assert.deepEqual(Object.keys((await fresh()).board().found), ['reh'], 'bleibt gemerkt');
for (const a of P.ANIMALS) {
  assert.ok(a.facts.length >= 2 && a.when && a.likes.startsWith('mag '), a.id);
  assert.match(a.more[1], /^https:\/\/www\.(nabu|planet-wissen)\.de\//);
}

// ---------- Neues Land ----------
assert.equal(P.board().fields, 100);
assert.deepEqual(P.growth(P.board()), { goal: 38, left: 0 }, 'ab gut einem Drittel gibt es neues Land');
for (const [size, left] of [[0, 38], [37, 1], [38, 0]]) assert.equal(P.growth({ placed: { size }, land: P.board().land }).left, left);
assert.equal(P.spots(P.board().land).length, 8);
assert.equal(P.addLand(2, 2), false, 'nicht nur über Eck');
assert.equal(P.addLand(3, 0), false, 'nicht mit Abstand');
assert.equal(P.addLand(0, 0), false, 'nicht doppelt');
assert.equal(P.addLand(-1, 1), true);
assert.equal(P.board().fields, 125);
const spare = left()[0], other = left()[1];
assert.deepEqual(P.place(spare, -5, 9), [], 'auf dem neuen Land lässt sich pflanzen');
assert.equal(P.place(other, -6, 9), null); assert.equal(P.place(other, -1, 4), null, 'daneben nicht');
assert.equal(P.dropLand(-1, 1), false, 'bewachsenes Land bleibt');
assert.equal((await fresh()).board().placed.size, 101, 'steht auch nach dem Neustart');
P.take(spare);
assert.equal(P.dropLand(-1, 1), true, 'Rückgängig');
assert.equal(P.dropLand(0, 0), false, 'der Anfang bleibt immer');
assert.equal(P.board().fields, 100);
for (const p of [[2, 0], [3, 0], [4, 0], [2, 1], [3, 1], [4, 1], [0, 2]]) assert.equal(P.addLand(...p), true, String(p));
assert.deepEqual(P.growth(P.board()), { goal: 104, left: 4 }, '275 Felder, 104 Pflanzen nötig');
assert.equal(P.addLand(1, 2), false, 'erst wieder pflanzen');
{ // ganz groß: nie breiter als fünf Stücke, dann ist Schluss
  const all = []; for (let x = -1; x < 4; x++) for (let y = 0; y < 5; y++) all.push([x, y]);
  assert.equal(P.growth({ placed: new Map(), land: all }), null);
  assert.equal(P.fieldsOf(all).length, 625);
  assert.ok(P.spots([[0, 0], [1, 0], [0, 1], [1, 1], [2, 0], [3, 0], [4, 0]]).every(([x]) => x >= 0 && x < 5));
}

// ---------- Hintergrund ----------
assert.equal(P.scenery(), 'meer');
assert.deepEqual([1, 2, 3, 4, 5].map(() => P.nextScene()), ['Hügel', 'Berge', 'Wolken', 'Schlicht', 'Meer']);
P.nextScene(); assert.equal((await fresh()).scenery(), 'huegel');

// Nach „Alles zurücksetzen“ ist sie wieder karg
const keep = mem.get(KEY);
P.resetGame();
assert.deepEqual([P.board().placed.size, P.board().animals.length], [0, 0]);
mem.set(KEY, keep);

// ---------- Wann sie zu sehen sind ----------
const see = (o) => P.ANIMALS.filter((a) => P.awake(a, o)).map((a) => a.id).join();
assert.equal(see({ hour: 13, sun: 30 }), 'marienkaefer,grashuepfer,biene,schmetterling,meise,eichhoernchen');
assert.equal(see({ hour: 13, sun: 30, wet: true }), 'marienkaefer,grashuepfer,meise,eichhoernchen');
assert.equal(see({ hour: 23.5, sun: -40 }), 'igel');
assert.equal(see({ hour: 18, sun: -15 }), 'meise,igel,reh', 'Winterabend');
for (let h = 0; h < 24; h += 0.5) assert.ok(see({ hour: h, sun: h > 7 && h < 17 ? 10 : -20 }), `immer ist jemand da (${h} Uhr)`);

// ---------- Kaputter Speicher ----------
mem.set(KEY, '{kaputt');
assert.equal((await fresh()).board().placed.size, 0);
mem.set(KEY, JSON.stringify({ start: 'x', at: { 'task|heute': [3, 99], 'task|b2': [2, 2], x: null }, animals: { drache: t, reh: t }, found: { drache: t }, land: [[2, 0], [9, 9], 'x', [2, 0], null, [1, 0]], scene: 'toString' }));
const m = (await fresh()).board();
assert.deepEqual([[...m.placed.keys()], m.animals.map((a) => a.id)], [['2,2'], ['reh']]);
assert.deepEqual([m.fields, m.found], [125, {}], 'loses Land fällt weg');

console.log('✓ Spiel: alle Prüfungen bestanden');
