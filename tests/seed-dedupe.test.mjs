// Doppelte Beispiel-Gewohnheiten nach dem Abgleich zweier Geräte
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
let n = 0;
async function fresh(stored) {
  mem.clear();
  if (stored) mem.set('rhythmus.v1', JSON.stringify(stored));
  return import(`../js/store.js?i=${n++}`);
}
const names = (st) => st.list('routines').map((r) => r.name).sort().join(',');
const base = (routines) => ({ v: 1, settings: { _u: 0 }, shifts: {}, routines, tasks: {}, plans: {}, checks: {}, days: {}, meta: { onboarded: true } });
const legacy = (id, u, o) => ({ id, active: true, deleted: false, days: [], _u: u, ...o });
const SPORT = { name: 'Sport', emoji: '🏃', color: 'sage', minDur: 60, maxDur: 60, perWeek: 2, placement: 'beforeWork', order: 0 };
const HOBBY = { name: 'Hobby', emoji: '🎨', color: 'sand', minDur: 60, maxDur: 120, perWeek: 4, placement: 'flex', order: 1 };
const LESEN = { name: 'Lesen', emoji: '📖', color: 'dusk', minDur: 20, maxDur: 20, perWeek: 5, placement: 'bedtime', order: 2 };
const T1 = 1797300000000, T2 = 1797369000000;

// A: echte Gewohnheiten + mitgemischter Beispiel-Satz vom Handy (der Fall aus dem Screenshot)
{
  const mine = { u1: legacy('u1', T1 + 5, SPORT), u2: legacy('u2', T1 + 9, { ...HOBBY, name: 'Kupfer', perWeek: 5 }), u3: legacy('u3', T1, { ...LESEN, minDur: 30, maxDur: 60 }) };
  const phone = { p1: legacy('p1', T2, SPORT), p2: legacy('p2', T2, HOBBY), p3: legacy('p3', T2, LESEN) };
  const st = await fresh(base({ ...mine, ...phone }));
  assert.equal(names(st), 'Kupfer,Lesen,Sport');
  assert.deepEqual(st.list('routines').map((r) => r.id).sort(), ['u1', 'u2', 'u3']);
  assert.ok(st.getState().routines.p2.deleted && st.getState().routines.p2._u > T2, 'Löschung wird mit neuem Zeitstempel weitergegeben');
  assert.ok(JSON.parse(mem.get('rhythmus.v1')).routines.p1.deleted, 'Aufräumen wird gespeichert');
  // dieselben Daten kommen nochmal vom anderen Gerät (noch mit dem Beispiel-Satz) → bleibt sauber
  st.absorb(base({ ...mine, ...phone }));
  assert.equal(names(st), 'Kupfer,Lesen,Sport');
}

// B: neues Gerät (Beispiele) verbindet sich mit vorhandenen Daten → keine Beispiele dazu
{
  const st = await fresh(null);
  assert.equal(names(st), 'Hobby,Lesen,Sport');
  st.absorb(base({ u1: legacy('u1', T1, { ...SPORT, perWeek: 3 }), u2: legacy('u2', T1, { ...HOBBY, name: 'Gitarre' }), u3: legacy('u3', T1, { ...LESEN, name: 'Buch' }) }));
  assert.equal(names(st), 'Buch,Gitarre,Sport');
  assert.equal(st.list('routines').length, 3);
}

// C: zwei neue Geräte ohne eigene Änderungen → weiterhin genau drei Beispiele
{
  const other = await fresh(null);
  const remote = JSON.parse(JSON.stringify(other.snapshot()));
  const st = await fresh(null);
  st.absorb(remote);
  assert.equal(names(st), 'Hobby,Lesen,Sport');
}

// D: nur ein Gerät, Beispiele unverändert + eigene Gewohnheit → nichts wird entfernt
{
  const st = await fresh(null);
  st.put('routines', 'k1', { id: 'k1', name: 'Kochen', active: true, deleted: false, perWeek: 2, minDur: 30, maxDur: 30, placement: 'flex' });
  const saved = JSON.parse(JSON.stringify(st.getState()));
  const again = await fresh(saved);
  assert.equal(names(again), 'Hobby,Kochen,Lesen,Sport');
  // Beispiel auf einem Gerät gelöscht → Löschung gewinnt auch gegen ein neues Gerät
  again.remove('routines', 'seed-hobby');
  const remote = JSON.parse(JSON.stringify(again.snapshot()));
  const st2 = await fresh(null);
  st2.absorb(remote);
  assert.equal(names(st2), 'Kochen,Lesen,Sport');
}

// E: alte Version, zwei unveränderte Beispiel-Sätze und sonst nichts → der ältere bleibt
{
  const a = { a1: legacy('a1', T1, SPORT), a2: legacy('a2', T1, HOBBY), a3: legacy('a3', T1, LESEN) };
  const b = { b1: legacy('b1', T2, SPORT), b2: legacy('b2', T2, HOBBY), b3: legacy('b3', T2, LESEN) };
  const st = await fresh(base({ ...a, ...b }));
  assert.deepEqual(st.list('routines').map((r) => r.id).sort(), ['a1', 'a2', 'a3']);
}

// F: einzelne bearbeitete Gewohnheit mit Beispielwerten wird nicht angefasst
{
  const st = await fresh(base({ u1: legacy('u1', T1, SPORT), u2: legacy('u2', T1 + 1, LESEN) }));
  assert.equal(names(st), 'Lesen,Sport');
}
console.log('✓ Beispiel-Gewohnheiten: alle Prüfungen bestanden');
