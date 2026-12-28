// Nächte mit vielen Sternschnuppen: Berechnung, Hinweis in der Woche und im Kalender. node tests/meteors.test.mjs
import assert from 'node:assert/strict';

const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
globalThis.window = globalThis; globalThis.dispatchEvent ||= () => {};
const A = await import('../js/astro.js'), M = await import('../js/meteors.js'), T = await import('../js/time.js');
const S = await import('../js/store.js'), L = await import('../js/logic.js');
const { planToIcs } = await import('../js/ics.js');
const POS = { lat: 51.1, lon: 10.4, name: 'Mitte' };

// Höhepunkte 2027 laut International Meteor Organization
for (const [name, at, lon] of [['Quadrantiden', '2027-01-04T03:25Z', 283.15], ['Perseiden', '2027-08-13T08:00Z', 140], ['Geminiden', '2027-12-14T20:00Z', 262.2], ['Ursiden', '2027-12-23T04:00Z', 270.7]]) {
  assert.ok(Math.abs(A.sunLon2000(Date.parse(at)) - lon) < 0.03, name);
}
// Der Polarstern steht immer so hoch wie der Breitengrad, Wega geht über Berlin fast durch den Zenit
for (const h of [0, 7, 15]) assert.ok(Math.abs(A.starAlt(Date.parse('2027-03-01T00:00Z') + h * A.HOUR, POS, 37.95, 89.26) - 51.1) < 0.9);

// Welche Nächte: wenige im Jahr, die besten jedes Stroms
const nights = (y) => { const out = []; for (let d = `${y}-01-01`; d <= `${y}-12-31`; d = T.addDays(d, 1)) { const m = M.meteorNight(d, POS); if (m) out.push([d, m]); } return out; };
const y27 = nights(2027);
assert.deepEqual(y27.map(([d, m]) => `${d} ${m.name}`), ['2027-01-03 Quadrantiden', '2027-08-12 Perseiden', '2027-08-13 Perseiden']); // Geminiden: Vollmond
for (let y = 2026; y < 2046; y++) { const n = nights(y); assert.ok(n.length >= 1 && n.length <= 8, `${y}: ${n.length}`); for (const [d, m] of n) assert.ok(m.rate >= M.MANY && m.from < m.to && m.dark <= m.from && T.iso(new Date(m.dark)) === d, d); }
assert.equal(M.meteorNight('2027-01-03', { lat: -80, lon: 0 }), null, 'Quadrantiden sieht man am Südpol nicht');

// Nach Mitternacht und bis zum Morgengrauen ist es noch dieselbe Nacht
const at = (d, h, m = 0) => T.parseIso(d).setHours(h, m);
for (const [d, h, want] of [['2027-01-03', 9, '2027-01-03'], ['2027-01-03', 23, '2027-01-03'], ['2027-01-04', 2, '2027-01-03'], ['2027-01-04', 6, '2027-01-03'], ['2027-01-04', 9, '2027-01-04']]) assert.equal(M.nightDate(at(d, h), POS), want, `${d} ${h} Uhr`);

// Eintrag am Abend: im Dunkeln, vor dem Schlafen, ohne den Plan zu verändern
S.setSettings({ place: POS });
const d = '2027-01-03', ws = T.weekStart(d);
const plan = (bed) => S.put('plans', ws, { weekStart: ws, nights: { [d]: { bed } }, hash: 'x', blocks: [{ id: 'x', kind: 'commute', date: d, start: 1260, end: 1275, title: 'Heimweg' }, { id: 's', kind: 'sleep', date: d, start: bed, end: bed + 480, title: 'Schlafen' }] });
plan(22 * 60);
const b = L.meteorBlock(d);
assert.deepEqual([b.start, b.end, b.date, b.kind], [18 * 60, 18 * 60 + 30, d, 'meteor']); assert.match(b.sub, /^Quadrantiden · am besten 0\d:\d\d–0\d:\d\d$/);
plan(18 * 60 + 15); assert.equal(L.meteorBlock(d).start, 17 * 60 + 45, 'frühe Schlafenszeit: noch davor');
plan(22 * 60);
assert.deepEqual(L.shownOn(d).map((x) => x.kind), ['meteor', 'commute']); assert.deepEqual(L.blocksOn(d).map((x) => x.kind).sort(), ['commute', 'sleep'], 'der Plan selbst bleibt, wie er ist');
assert.equal(L.meteorBlock('2027-01-02'), null);

// Google Kalender und .ics: ein Eintrag mit Erinnerung, abwählbar, auch für ältere Stände ohne diesen Schalter
const cal = () => L.calendarBlocks(L.getPlan(ws)).filter((x) => x.kind === 'meteor');
assert.equal(cal().length, 1); assert.equal(cal()[0].remind, 0); assert.match(planToIcs(L.getPlan(ws)), /Sternschnuppen[\s\S]*TRIGGER:-PT0M/);
L.setKindCalendar('meteor', false); assert.equal(cal().length, 0); assert.ok(L.meteorBlock(d), 'in der App bleibt er'); L.setKindCalendar('meteor', true);
S.setSettings({ meteors: false }); assert.equal(cal().length, 0); assert.equal(L.meteorBlock(d), null); assert.equal(L.shownOn(d).length, 1);
S.setSettings({ meteors: true }); assert.ok(L.meteorBlock(d));

console.log('✓ Sternschnuppen: alle Prüfungen bestanden');
