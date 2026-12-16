// Blumen: Bilder passen zur Liste, jede erledigte Gewohnheit wird genau eine Blume. node tests/flowers.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const { FLOWERS, BUD } = await import('../flowers/flowers.js');
const S = await import('../js/store.js');
const L = await import('../js/logic.js');
const G = await import('../js/garden.js');

// ---------- Bilder (gelten auch für ausgetauschte) ----------
for (const f of [...FLOWERS, BUD]) {
  const b = fs.readFileSync(new URL(`../flowers/${f.id}.png`, import.meta.url));
  assert.equal(b.toString('latin1', 1, 4), 'PNG', `${f.id}: kein PNG`);
  const w = b.readUInt32BE(16), h = b.readUInt32BE(20);
  assert.ok(w <= 32 && h <= 32, `${f.id}: ${w} x ${h} Pixel, höchstens 32 x 32`);
  assert.equal(w, h, `${f.id}: muss quadratisch sein, sonst wird es verzerrt`);
}
assert.equal(new Set(FLOWERS.map((f) => f.id)).size, FLOWERS.length, 'jede id nur einmal');

// ---------- Pflanzen ----------
const b = (id, date, o = {}) => ({ id, date, kind: 'routine', refId: 'r', title: 'Sport', ...o });
const mo = '2026-12-14', di = '2026-12-15';
L.setCheck(b('1', di), { done: true });
await new Promise((r) => setTimeout(r, 3));
L.setCheck(b('2', mo), { done: true, flower: 'tulpe' });
L.setCheck(b('3', mo, { kind: 'task' }), { done: true });
L.setCheck(b('4', mo), { done: false, skipped: true });
const ids = (d) => G.planted(d).map((c) => c.blockId);
assert.deepEqual(ids([mo, di]), ['1', '2'], 'nur erledigte Gewohnheiten, in der Reihenfolge des Pflanzens');
assert.deepEqual(ids([mo]), ['2']);
// Gefühl und andere Blume ändern den Platz nicht
const at = S.get('checks', `${di}|1`).doneAt;
L.setCheck(b('1', di), { done: true, flower: 'kornblume', feeling: 'good' });
assert.equal(S.get('checks', `${di}|1`).doneAt, at);
assert.deepEqual(ids([mo, di]), ['1', '2']);
// Häkchen weg: Blume weg, auch beim nächsten Abhaken
L.setCheck(b('2', mo), { done: false });
assert.deepEqual(ids([mo]), []);
L.setCheck(b('2', mo), { done: true });
assert.equal(S.get('checks', `${mo}|2`).flower, null);
assert.equal(G.flowerOf(null).id, 'knospe');
assert.equal(G.flowerOf('gibt-es-nicht-mehr').id, 'knospe');
assert.equal(G.blockOf(`${di}|1`).title, 'Sport');

// Plätze: immer im Bild und nie genau übereinander
const spots = Array.from({ length: 60 }, (_, i) => G.spot(i));
for (const [i, [x, y]] of spots.entries()) {
  assert.ok(x >= 0 && x < 1 && y >= 0 && y < 1);
  for (const [u, v] of spots.slice(0, i)) assert.ok(Math.hypot(x - u, y - v) > 0.05);
}

console.log('✓ Blumen: alle Prüfungen bestanden');
