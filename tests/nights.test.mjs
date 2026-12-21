// Schlaf in der Wochenansicht: Nie darf ein ganzer Tag nach Schlaf aussehen, nie fehlt eine Schlafenszeit.
// node tests/nights.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.window ||= { addEventListener() {}, dispatchEvent() {} };
globalThis.document ||= { addEventListener() {}, visibilityState: 'visible' };

const S = await import('../js/store.js'), L = await import('../js/logic.js'), T = await import('../js/time.js');
const t = T.today(), d1 = T.addDays(t, 1), d8 = T.addDays(t, 8), yest = T.addDays(t, -1);
const plan = (date, night, block) => ({ nights: { [date]: night }, blocks: block ? [{ kind: 'sleep', date, ...block }] : [] });
S.setSettings({ bedtime: '22:30' });

// Kommende Nächte zeigen die geplante Zeit, auch wenn schon etwas eingetragen wäre
for (const d of [d1, d8]) {
  S.put('days', T.addDays(d, 1), { date: T.addDays(d, 1), bedActual: '01:00' });
  assert.equal(L.shownNight(plan(d, { bed: 1380, wake: 450 }, { start: 1380, end: 1890 }), d).bed, 1380);
}

// Heute 0 Uhr eingetragen (so fiel der Fehler auf)
S.put('days', d1, { date: d1, bedActual: '00:00' });
assert.equal(L.shownNight(plan(t, { bed: 1350, wake: 420 }, { start: 1350, end: 1860 }), t).bed, 1440);
assert.equal(L.shownNight(plan(yest, { bed: 1350, wake: 420 }), yest).bed, 1350, 'ohne Eintrag gilt der Plan');

// Unsinnige Werte im Plan: immer eine echte Bettzeit am Abend, nie der ganze Tag
for (const d of [yest, t, d1, d8]) for (const bed of [undefined, null, false, true, NaN, 0, '', '22:30', -60, 300, Infinity, 99999]) for (const wake of [undefined, null, NaN, false, 420]) {
  S.put('days', T.addDays(d, 1), { date: T.addDays(d, 1), bedActual: null });
  const s = L.shownNight(plan(d, { bed, wake }), d);
  assert.equal(s.bed, 1350, `bed ${String(bed)}, wake ${String(wake)}`);
  assert.ok(s.wake === null || s.wake < s.bed);
}
assert.equal(L.shownNight(plan(t, { bed: null, wake: 420 }, { start: 1290, end: 1800 }), t).bed, 1290, 'erst der Schlafblock, dann die Einstellung');
assert.equal(L.shownNight({ nights: {}, blocks: [] }, t), null);
assert.equal(L.shownNight(null, t), null);

// Vertipptes gilt nicht als Bettzeit: 12:00 statt 0:00, 10:30 statt 22:30
for (const [v, want] of [['12:00', 1350], ['10:30', 1350], ['15:00', 1350], ['', 1350], ['Quatsch', 1350], ['19:00', 1140], ['23:40', 1420], ['03:30', 1650], ['08:00', 1920]]) {
  S.put('days', d1, { date: d1, bedActual: v });
  assert.equal(L.shownNight(plan(t, { bed: 1350, wake: 420 }, { start: 1350, end: 1860 }), t).bed, want, v);
}

// Echte Pläne mit allen Schichten: jede Nacht hat genau die geplante Zeit
S.put('days', d1, { date: d1, bedActual: null });
for (const add of [7, 14]) {
  const ws = T.weekStart(T.addDays(t, add)), ds = T.weekDates(ws);
  ds.forEach((d, i) => { if (i < 5) S.put('shifts', d, i % 2 ? { type: 'late', start: '15:30', end: '22:00', deleted: false } : { type: 'early', start: '07:00', end: '15:30', deleted: false }); });
  S.put('days', T.addDays(ds[0], 1), { date: T.addDays(ds[0], 1), bedActual: null }); S.put('days', T.addDays(d8, 1), { date: T.addDays(d8, 1), bedActual: null });
  L.generatePlan(ws); const p = L.getPlan(ws);
  for (const d of ds) { const s = L.shownNight(p, d); assert.equal(s.bed, p.nights[d].bed, d); assert.ok(s.bed - s.wake > 8 * 60, `${d}: genug wacher Tag`); assert.ok(s.end > s.bed, d); }
}

// Veröffentlichung: Ein verspäteter Lauf nimmt den neuesten Stand und lässt Neueres in Ruhe
const yml = fs.readFileSync(new URL('../.github/workflows/pages.yml', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
assert.match(yml, /name: Hauptversion holen[\s\S]{0,220}ref: main\n/);
assert.match(yml, /- if: steps\.neu\.outputs\.go\n\s+id: deploy\n/);
assert.ok(yml.indexOf('id: neu') > yml.indexOf('upload-pages-artifact'), 'geprüft wird direkt vor dem Veröffentlichen');
console.log('✓ Schlaf in der Woche: alle Prüfungen bestanden');
