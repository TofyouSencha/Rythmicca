// Sonne & Mond gegen Referenzwerte des US Naval Observatory (aa.usno.navy.mil). Start: node tests/astro.test.mjs
import assert from 'node:assert/strict';
import { sunAlt, moonAlt, crossings, moonPhase, skyAt, position, HOUR } from '../js/astro.js';

const BERLIN = { lat: 52.52, lon: 13.4 };
const SYDNEY = { lat: -33.87, lon: 151.21 };

/** Vergleicht alle Auf-/Untergänge eines Ortstages mit der Erwartung (Minuten Toleranz) */
function check(label, fn, day, tz, pos, want, tol) {
  const from = Date.parse(`${day}T00:00:00Z`) - tz * HOUR;
  const got = crossings(fn, from, from + 24 * HOUR, pos);
  assert.equal(got.length, want.length, `${label}: ${got.length} statt ${want.length} Durchgänge`);
  got.forEach((c, i) => {
    const [up, time] = want[i];
    const exp = from + (Number(time.slice(0, 2)) * 60 + Number(time.slice(3))) * 60_000;
    const diff = (c.ts - exp) / 60_000;
    assert.equal(c.up, up === '↑', `${label} ${time}: falsche Richtung`);
    assert.ok(Math.abs(diff) <= tol, `${label} ${time}: ${diff.toFixed(1)} Min daneben`);
    console.log(`  ${label} ${up} ${time}: ${diff >= 0 ? '+' : ''}${diff.toFixed(1)} Min`);
  });
}

check('Sonne Berlin Winter', sunAlt, '2026-12-16', 1, BERLIN, [['↑', '08:12'], ['↓', '15:52']], 1.5);
check('Sonne Berlin Sommer', sunAlt, '2026-06-21', 2, BERLIN, [['↑', '04:43'], ['↓', '21:33']], 1.5);
check('Sonne Sydney', sunAlt, '2026-09-05', 10, SYDNEY, [['↑', '06:09'], ['↓', '17:40']], 1.5);
check('Mond Berlin Winter', moonAlt, '2026-12-16', 1, BERLIN, [['↑', '11:50'], ['↓', '23:43']], 5);
check('Mond Berlin Sommer', moonAlt, '2026-06-21', 2, BERLIN, [['↓', '00:41'], ['↑', '12:43']], 5);
check('Mond Sydney', moonAlt, '2026-09-05', 10, SYDNEY, [['↑', '01:22'], ['↓', '10:57']], 5);

// Mondphasen 2026 (UT)
for (const [ts, p] of [['2026-03-03T11:38Z', 0.5], ['2026-05-01T17:23Z', 0.5], ['2026-08-12T17:37Z', 0], ['2026-06-21T21:55Z', 0.25], ['2026-06-08T10:00Z', 0.75]]) {
  const got = moonPhase(Date.parse(ts)).p;
  const d = Math.abs(((got - p + 1.5) % 1) - 0.5);
  assert.ok(d < 0.003, `Phase ${ts}: ${got.toFixed(4)} statt ${p}`);
}
assert.ok(Math.abs(moonPhase(Date.parse('2026-12-16T12:00+01:00')).lit - 0.42) < 0.02, 'Beleuchtung 16.12.2026');
console.log('  Mondphasen: ok');

// Fenster: mittags Sonne zwischen Auf- und Untergang, nachts Mond zwischen Unter- und Aufgang
const noon = skyAt(Date.parse('2026-12-16T12:02+01:00'), BERLIN);
assert.ok(noon.day && noon.body === 'sun' && Math.abs(noon.t - 0.5) < 0.01, 'Mittags steht die Sonne in der Mitte');
for (const iso of ['2026-12-16T22:00+01:00', '2026-12-17T03:00+01:00']) {
  const s = skyAt(Date.parse(iso), BERLIN);
  assert.equal(s.body, 'moon');
  assert.ok(s.start < s.ts && s.ts < s.end, 'Nachtfenster umschließt die Uhrzeit, auch nach Mitternacht');
  assert.ok(Math.abs((s.end - s.start) / HOUR - 16.35) < 0.1, 'lange Winternacht');
}
assert.equal(skyAt(Date.parse('2026-12-16T22:00+01:00'), BERLIN).moonUp, true);
assert.equal(skyAt(Date.parse('2026-12-17T03:00+01:00'), BERLIN).moonUp, false);

// Polartag und Polarnacht: kein Absturz
const TROMSO = { lat: 69.65, lon: 18.96 };
const summer = skyAt(Date.parse('2026-06-21T12:00Z'), TROMSO), winter = skyAt(Date.parse('2026-12-21T12:00Z'), TROMSO);
assert.ok(summer.day && summer.polar && !winter.day && winter.polar);

assert.deepEqual(position({ lat: 1, lon: 2 }), { lat: 1, lon: 2 });
assert.ok(Number.isFinite(position(null).lat));
console.log('✓ Sonne & Mond: alle Prüfungen bestanden');
