// Koffein-Widget: Uhrzeiten je Menge und Modus. node tests/caffeine.test.mjs
import assert from 'node:assert/strict';

const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
globalThis.window = globalThis; globalThis.dispatchEvent ||= () => {};

const { CAF_MODES, CAF_STEPS, caffeineTimes, caffeineNow } = await import('../js/caffeine.js');
const S = await import('../js/store.js'), L = await import('../js/logic.js'), T = await import('../js/time.js');
const { VIEWS, defaultTiles } = await import('../js/tiles.js');

// ---------- Die Stufen selbst ----------
{
  assert.deepEqual(CAF_STEPS.map((s) => s.key), ['small', 'mid', 'big']);
  for (const s of CAF_STEPS) {
    assert.ok(s.name && s.lead && s.ex && s.amount, 'jede Stufe hat Namen und Beispiele');
    assert.ok(s.careful > s.easy, `${s.key}: vorsichtig heißt früher aufhören`);
  }
  for (const m of Object.keys(CAF_MODES)) {
    const h = CAF_STEPS.map((s) => s[m]);
    assert.ok(h[0] < h[1] && h[1] < h[2], `${m}: je größer die Menge, desto früher der Schluss`);
  }
}

// ---------- Uhrzeiten ----------
{
  const bed = 22 * 60 + 30; // 22:30
  const careful = caffeineTimes(bed, 'careful');
  assert.deepEqual(careful.map((s) => T.hhmm(s.until)), ['18:30', '13:30', '09:30']);
  assert.deepEqual(caffeineTimes(bed, 'easy').map((s) => T.hhmm(s.until)), ['20:30', '18:30', '14:30']);
  assert.deepEqual(caffeineTimes(bed).map((s) => s.until), careful.map((s) => s.until), 'ohne Angabe: vorsichtig');
  assert.deepEqual(caffeineTimes(bed, 'quatsch').map((s) => s.until), careful.map((s) => s.until), 'unbekannter Modus: vorsichtig');
  // Späte Schicht: Schlafen um 1:00 (= 25:00 im Tagesraster), alles rückt mit
  const late = caffeineTimes(25 * 60, 'careful');
  assert.deepEqual(late.map((s) => T.hhmm(s.until)), ['21:00', '16:00', '12:00']);
  assert.ok(late.every((s, i) => s.until - careful[i].until === 150), 'zweieinhalb Stunden später ins Bett: alles zweieinhalb Stunden später');
}

// ---------- Was geht jetzt noch? ----------
{
  const t = caffeineTimes(22 * 60 + 30, 'careful'); // 18:30 / 13:30 / 09:30
  const at = (h, m = 0) => caffeineNow(t, h * 60 + m)?.key ?? null;
  assert.equal(at(7), 'big');
  assert.equal(at(9, 29), 'big');
  assert.equal(at(9, 30), 'mid', 'Punkt 9:30 ist Großes vorbei');
  assert.equal(at(13, 31), 'small');
  assert.equal(at(18, 29), 'small');
  assert.equal(at(18, 30), null, 'danach für heute nichts mehr');
  assert.equal(at(23), null);
  assert.equal(caffeineNow(caffeineTimes(22 * 60 + 30, 'easy'), 19 * 60)?.key, 'small', 'locker: um 19 Uhr noch etwas Kleines');
  assert.equal(caffeineNow(caffeineTimes(22 * 60 + 30, 'easy'), 18 * 60)?.key, 'mid', 'locker: um 18 Uhr noch eine Tasse Kaffee');
}

// ---------- Einbindung in die App ----------
{
  assert.equal(VIEWS.today.tiles.caffeine.optional, true, 'anfangs aus');
  for (const n of [1, 2, 3]) assert.ok(defaultTiles('today', n).flat().includes('caffeine'), `${n} Spalten: hat einen festen Platz`);
  assert.equal(S.getState().settings.caffeine, 'careful');
  // Der Modus hat mit der Planung nichts zu tun: Pläne bleiben gültig
  const ws = T.weekStart(T.today());
  L.generatePlan(ws);
  const stale = L.planIsStale(ws);
  S.setSettings({ caffeine: 'easy' });
  assert.equal(L.planIsStale(ws), stale, 'Plan bleibt gültig');
  assert.equal(S.getState().settings.caffeine, 'easy');
}

console.log('✓ Koffein-Widget: alle Prüfungen bestanden');
