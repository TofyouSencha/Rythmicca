// Ausführen mit: node tests/planner.test.mjs
import assert from 'node:assert/strict';
import { planWeek, computeSleep, eventBlock, hitsEvent } from '../js/planner.js';
import { DEFAULT_SETTINGS } from '../js/settings-defaults.js';
import { fmt, fmtAxis, hhmm, setTimeFormat, addDays } from '../js/time.js';

const s = { ...DEFAULT_SETTINGS };
const week = '2026-12-14'; // Montag
const shifts = {
  '2026-12-14': { type: 'early', start: '07:00', end: '15:30' },
  '2026-12-15': { type: 'early', start: '09:00', end: '17:30' },
  '2026-12-16': { type: 'off' },
  '2026-12-17': { type: 'late', start: '13:30', end: '22:00' },
  '2026-12-18': { type: 'late', start: '15:30', end: '24:00' },
  '2026-12-19': { type: 'early', start: '08:00', end: '16:30' },
  '2026-12-20': { type: 'off' },
};
const routines = [
  { id: 'sport', name: 'Sport', emoji: '🏃', minDur: 60, maxDur: 60, perWeek: 2, placement: 'beforeWork', mini: { name: 'Mobility', dur: 15 }, active: true, days: [] },
  { id: 'hobby', name: 'Hobby', emoji: '🎨', minDur: 60, maxDur: 120, perWeek: 4, placement: 'flex', mini: null, active: true, days: [] },
  { id: 'lesen', name: 'Lesen', emoji: '📖', minDur: 20, maxDur: 20, perWeek: 5, placement: 'bedtime', mini: null, active: true, days: [] },
];
const tasks = [
  { id: 't1', title: 'Steuer', dur: 90, important: true, due: '2026-12-17' },
  { id: 't2', title: 'Keller aufräumen', dur: 120, important: false },
  { id: 't3', title: 'Arzt anrufen', dur: 15, important: true },
];

const res = planWeek({ weekStart: week, settings: s, shifts, routines, tasks, seed: 7 });

for (const d of Array.from({ length: 7 }, (_, i) => addDays(week, i))) {
  const n = res.nights[d];
  console.log(`\n${d}  Aufstehen ${fmt(n.wake)}  Bett ${fmt(n.bed)}`);
  for (const b of res.blocks.filter((x) => x.date === d)) console.log(`  ${fmt(b.start)}–${fmt(b.end)}  ${b.kind.padEnd(8)} ${b.title}`);
}
console.log('\nNicht eingeplant:', res.unplaced);
console.log('Hinweise:', res.warnings);

// --- Prüfungen ---
// Montag Frühschicht 7:00: los um 6:25, fertigmachen ab 5:25 -> aufstehen 5:25
assert.equal(fmt(res.nights['2026-12-14'].wake), '05:25');
// Sonntag davor muss also spätestens 20:55 ins Bett
const sl = computeSleep(['2026-12-13', '2026-12-14'], shifts, s);
assert.equal(fmt(sl['2026-12-13'].bed), '20:55');
// Freier Tag ohne Zwang: Ziel-Schlafenszeit 22:30
assert.equal(fmt(res.nights['2026-12-16'].bed), '22:30');
// Nach Spätschicht bis 22:00: Heim 22:15 + 45 Min -> 23:00
assert.equal(fmt(res.nights['2026-12-17'].bed), '23:00');
// Zeit zwischen Arbeit und Schlaf: zählt ab Schichtende, der Heimweg ist drin
{
  const bed = (patch, d = '2026-12-17') => computeSleep(['2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19'], shifts, { ...s, ...patch })[d];
  assert.equal(bed({ workToSleep: 150 }).bed, 24 * 60 + 30);
  assert.equal(bed({ workToSleep: 60 }).bed, 23 * 60, 'gleich wie bisher');
  assert.equal(bed({ workToSleep: 60, commute: 40 }).bed, 23 * 60, 'längerer Weg verschiebt nichts, solange er hineinpasst');
  assert.equal(bed({ workToSleep: 0 }).bed, 22 * 60 + 30, 'nie vor der Ziel-Schlafenszeit');
  assert.equal(bed({ workToSleep: 150 }, '2026-12-16').bed, 22 * 60 + 30, 'freie Tage bleiben');
  assert.ok(bed({ workToSleep: 150 }, '2026-12-18').shortBy > bed({}, '2026-12-18').shortBy, 'kurze Nacht wird benannt');
  // Die gewonnene Zeit bleibt frei: nach der Spätschicht nur Heimweg, Abschalten und die Gewohnheit vor dem Schlafen
  for (let seed = 1; seed <= 20; seed++) {
    const many = [...tasks, ...Array.from({ length: 12 }, (_, i) => ({ id: `x${i}`, title: `A${i}`, dur: 30, important: false }))];
    const rs = [...routines, { id: 'yoga', name: 'Yoga', emoji: '🧘', minDur: 20, maxDur: 30, perWeek: 7, placement: 'lateEvening', mini: null, active: true, days: [] }];
    const r = planWeek({ weekStart: week, settings: { ...s, workToSleep: 180 }, shifts, routines: rs, tasks: many, seed });
    for (const d of ['2026-12-17', '2026-12-18']) {
      const end = r.blocks.find((b) => b.date === d && b.kind === 'shift').end;
      const after = r.blocks.filter((b) => b.date === d && b.start >= end && !['commute', 'winddown', 'sleep'].includes(b.kind) && b.refId !== 'lesen');
      assert.deepEqual(after.map((b) => b.title), [], `${d}: Abend nach der Spätschicht bleibt frei`);
    }
  }
}
// Gewohnheiten
const count = (id) => res.blocks.filter((b) => b.refId === id).length;
assert.equal(count('sport'), 2);
assert.equal(count('hobby'), 4);
assert.equal(count('lesen'), 5);
// Wichtige Aufgabe mit Deadline liegt vor der Deadline
const steuer = res.blocks.find((b) => b.refId === 't1');
assert.ok(steuer && steuer.date <= '2026-12-17');
// Keine Überschneidungen zwischen Nicht-Schlaf-Blöcken eines Tages
for (const d of Object.keys(res.nights)) {
  const bs = res.blocks.filter((b) => b.date === d && b.kind !== 'sleep').sort((a, b) => a.start - b.start);
  for (let i = 1; i < bs.length; i++) {
    assert.ok(bs[i].start >= bs[i - 1].end, `Überschneidung am ${d}: ${bs[i - 1].title} / ${bs[i].title}`);
  }
}
// Sport "vor der Arbeit" liegt an Schichttagen vor dem Fertigmachen
for (const b of res.blocks.filter((x) => x.refId === 'sport')) {
  const prep = res.blocks.find((x) => x.date === b.date && x.kind === 'prep');
  if (prep) assert.ok(b.end <= prep.start);
}

// --- Duschen nach dem Sport (nur volle Einheit) ---
const withShower = routines.map((r) => r.id === 'sport' ? { ...r, perWeek: 4, shower: { full: true, mini: false, dur: 20 } } : r);
const r2 = planWeek({ weekStart: week, settings: s, shifts, routines: withShower, tasks, seed: 7 });
const sportBlocks = r2.blocks.filter((b) => b.refId === 'sport');
const showers = r2.blocks.filter((b) => b.kind === 'shower');
console.log('\nSport mit Duschen:', sportBlocks.map((b) => `${b.date} ${fmt(b.start)} ${b.mini ? 'mini' : 'voll'}`), 'Duschen:', showers.length);
assert.ok(showers.length >= 1);
for (const b of sportBlocks) {
  const sh = showers.find((x) => x.parent === b.id);
  if (b.mini) assert.ok(!sh, 'Mini-Version ohne Duschen');
  else {
    assert.ok(sh, 'volle Einheit mit Duschen');
    assert.equal(sh.start, b.end);
    assert.equal(sh.end - sh.start, 20);
    const prep = r2.blocks.find((x) => x.date === b.date && x.kind === 'prep');
    if (prep) assert.ok(sh.end <= prep.start, 'Duschen endet vor dem Fertigmachen');
  }
}
for (const d of Object.keys(r2.nights)) {
  const bs = r2.blocks.filter((b) => b.date === d && b.kind !== 'sleep').sort((a, b) => a.start - b.start);
  for (let i = 1; i < bs.length; i++) assert.ok(bs[i].start >= bs[i - 1].end, `Überschneidung am ${d}: ${bs[i - 1].title} / ${bs[i].title}`);
}


// --- Ausweichzeit: vor der Arbeit zu knapp -> nach der Arbeit ---
const tightWeek = {
  '2026-12-14': { type: 'early', start: '07:00', end: '15:30' },
  '2026-12-15': { type: 'early', start: '07:00', end: '15:30' },
  '2026-12-16': { type: 'early', start: '07:00', end: '15:30' },
  '2026-12-17': { type: 'early', start: '07:00', end: '15:30' },
  '2026-12-18': { type: 'early', start: '07:00', end: '15:30' },
  '2026-12-19': { type: 'early', start: '07:00', end: '15:30' },
  '2026-12-20': { type: 'early', start: '07:00', end: '15:30' },
};
const sportOnly = (extra) => [{ id: 'sport', name: 'Sport', emoji: '🏃', minDur: 60, maxDur: 60, perWeek: 2, placement: 'beforeWork', mini: null, active: true, days: [], shower: { full: true, mini: false, dur: 20 }, ...extra }];
const noFb = planWeek({ weekStart: week, settings: s, shifts: tightWeek, routines: sportOnly({}), tasks: [], seed: 1 });
assert.equal(noFb.blocks.filter((b) => b.refId === 'sport').length, 0, 'ohne Ausweichzeit kein Platz');
assert.ok(noFb.unplaced[0].reason.includes('Ausweichzeit'));
for (const [fb, check] of [
  ['afterWork', (b, sh) => b.start >= sh.end && b.start <= sh.end + 60],
  ['lateEvening', (b, sh, wd) => b.start > sh.end + 60 && (!wd || b.end + 20 <= wd.start)],
]) {
  const r = planWeek({ weekStart: week, settings: s, shifts: tightWeek, routines: sportOnly({ fallback: fb }), tasks: [], seed: 1 });
  const sp = r.blocks.filter((b) => b.refId === 'sport');
  assert.equal(sp.length, 2, `Sport mit Ausweichzeit ${fb}`);
  for (const b of sp) {
    const sh = r.blocks.find((x) => x.date === b.date && x.kind === 'commute' && x.title === 'Heimweg');
    const wd = r.blocks.find((x) => x.date === b.date && x.kind === 'winddown');
    assert.equal(b.alt, fb);
    assert.ok(check(b, sh, wd), `${fb}: ${fmt(b.start)} am ${b.date}`);
    assert.ok(r.blocks.find((x) => x.parent === b.id), 'Duschen auch bei Ausweichzeit');
  }
  console.log(`Ausweichzeit ${fb}:`, sp.map((b) => `${b.date} ${fmt(b.start)}`).join(', '));
}

// --- Feste Uhrzeit, nur jede zweite Woche ---
{
  const essen = { id: 'essen', name: 'Essen', emoji: '🍽️', minDur: 30, maxDur: 30, perWeek: 7, placement: 'fixed',
    time: '17:00', every: 2, anchor: week, days: [], mini: null, active: true };
  const all = [...routines, essen];
  const r1 = planWeek({ weekStart: week, settings: s, shifts, routines: all, tasks, seed: 7 });
  const eb = r1.blocks.filter((b) => b.refId === 'essen');
  // Mo früh bis 15:30, Mi frei, Sa früh bis 16:30, So frei -> passt; Di (bis 17:30), Do/Fr (spät) -> Arbeit
  assert.deepEqual(eb.map((b) => b.date), ['2026-12-14', '2026-12-16', '2026-12-19', '2026-12-20']);
  for (const b of eb) { assert.equal(fmt(b.start), '17:00'); assert.equal(b.end - b.start, 30); assert.ok(b.fixed); }
  const miss = r1.unplaced.find((u) => u.refId === 'essen');
  assert.ok(miss && /Di \(Arbeit\).*Do \(Arbeit\).*Fr \(Arbeit\)/.test(miss.reason), miss?.reason);
  // nichts anderes überschneidet sich mit dem Essen
  for (const b of eb) {
    for (const o of r1.blocks.filter((x) => x.date === b.date && x !== b && x.kind !== 'sleep')) {
      assert.ok(o.end <= b.start || o.start >= b.end, `Überschneidung ${o.title} ${fmt(o.start)}–${fmt(o.end)} am ${b.date}`);
    }
  }
  // die anderen Gewohnheiten werden weiter normal eingeplant
  assert.equal(r1.blocks.filter((b) => b.refId === 'hobby').length, res.blocks.filter((b) => b.refId === 'hobby').length);
  // nächste Woche nicht dran, übernächste wieder
  const r2 = planWeek({ weekStart: addDays(week, 7), settings: s, shifts: {}, routines: all, tasks: [], seed: 7 });
  assert.equal(r2.blocks.filter((b) => b.refId === 'essen').length, 0, 'Woche dazwischen ohne Essen');
  const r3 = planWeek({ weekStart: addDays(week, 14), settings: s, shifts: {}, routines: all, tasks: [], seed: 7 });
  assert.equal(r3.blocks.filter((b) => b.refId === 'essen').length, 7, 'übernächste Woche täglich');
  // auch rückwärts gerechnet: zwei Wochen vor dem Start ist sie dran
  const r0 = planWeek({ weekStart: addDays(week, -14), settings: s, shifts: {}, routines: all, tasks: [], seed: 7 });
  assert.equal(r0.blocks.filter((b) => b.refId === 'essen').length, 7);
  // nur bestimmte Tage, jede Woche
  const r4 = planWeek({ weekStart: addDays(week, 7), settings: s, shifts: {}, routines: [{ ...essen, every: 1, anchor: null, days: [0, 2] }], tasks: [], seed: 7 });
  assert.deepEqual(r4.blocks.filter((b) => b.refId === 'essen').map((b) => b.date), ['2026-12-21', '2026-12-23']);
  // gesperrter Block aus dem alten Plan wird nicht doppelt eingeplant
  const keepB = { ...eb[0], locked: true, start: 17 * 60 + 30, end: 18 * 60 };
  const r5 = planWeek({ weekStart: week, settings: s, shifts, routines: all, tasks: [], keepBlocks: [keepB], seed: 7 });
  assert.equal(r5.blocks.filter((b) => b.refId === 'essen' && b.date === eb[0].date).length, 1);
  console.log('Feste Uhrzeit:', eb.map((b) => `${b.date} ${fmt(b.start)}`).join(', '), '·', miss.reason);
}

// --- Feste Uhrzeit: angeklickte und ausgelassene Tage ---
{
  const base = { id: 'kurs', name: 'Kurs', emoji: '🧘', minDur: 60, maxDur: 60, perWeek: 1, placement: 'fixed', time: '18:00', days: [], mini: null, active: true };
  const at = (r, ws, sh = {}) => planWeek({ weekStart: ws, settings: s, shifts: sh, routines: [r], tasks: [], seed: 3 }).blocks.filter((b) => b.refId === 'kurs').map((b) => b.date);
  // nur angeklickte Tage
  const only = { ...base, every: 0, dates: ['2026-12-22', '2026-12-26', '2027-01-05'] };
  assert.deepEqual(at(only, '2026-12-21'), ['2026-12-22', '2026-12-26']);
  assert.deepEqual(at(only, '2027-01-04'), ['2027-01-05']);
  assert.deepEqual(at(only, '2027-01-11'), []);
  // Muster alle 2 Wochen dienstags, ein Termin ausgelassen, einer zusätzlich
  const pat = { ...base, every: 2, anchor: '2026-12-21', days: [1], skip: ['2027-01-05'], dates: ['2027-01-08'] };
  assert.deepEqual(at(pat, '2026-12-21'), ['2026-12-22']);
  assert.deepEqual(at(pat, '2026-12-28'), []);
  assert.deepEqual(at(pat, '2027-01-04'), ['2027-01-08']);
  assert.deepEqual(at(pat, '2027-01-18'), ['2027-01-19']);
  // ältere Einträge ohne `every` gelten als "jede Woche"
  assert.equal(at({ ...base, days: [0] }, '2026-12-21').length, 1);
  // ein angeklickter Tag mit Spätschicht fällt aus (mit Hinweis)
  const r = planWeek({ weekStart: '2026-12-21', settings: s, shifts: { '2026-12-22': { type: 'late', start: '13:30', end: '22:00' } }, routines: [only], tasks: [], seed: 3 });
  assert.deepEqual(r.blocks.filter((b) => b.refId === 'kurs').map((b) => b.date), ['2026-12-26']);
  assert.ok(r.unplaced.find((u) => u.refId === 'kurs').reason.includes('Di (Arbeit)'));
  console.log('Feste Tage: angeklickt, ausgelassen und Muster – ok');
}

// --- Symbole für feste Blöcke ---
{
  const r = planWeek({ weekStart: week, settings: { ...s, emojis: { ...s.emojis, commuteTo: '🚌', commuteHome: '🚲' } }, shifts, routines: [], tasks: [], seed: 1 });
  assert.ok(r.blocks.filter((b) => b.title === 'Anfahrt').every((b) => b.emoji === '🚌'));
  assert.ok(r.blocks.filter((b) => b.title === 'Heimweg').every((b) => b.emoji === '🚲'));
  assert.ok(r.blocks.filter((b) => b.kind === 'shift').every((b) => b.emoji === '💼'));
}

// --- Einzelne Termine: Der Plan macht Platz ---
{
  const off = Object.fromEntries(Array.from({ length: 7 }, (_, i) => [addDays(week, i), { type: 'off' }]));
  const ev = (o) => ({ id: 'e1', title: 'Verabredung', date: '2026-12-19', start: '18:00', end: '23:00', buffer: 30, ...o });
  const run = (events, sh = shifts, rs = routines, seed = 3) => planWeek({ weekStart: week, settings: s, shifts: sh, routines: rs, tasks, events, seed });
  const evs = [ev(), ev({ id: 'e2', date: '2026-12-16', start: '10:00', end: '14:00' })];
  for (let seed = 1; seed <= 40; seed++) {
    const r = run(evs, shifts, routines, seed);
    assert.equal(r.blocks.filter((b) => b.kind === 'event').length, 2);
    for (const e of evs.map(eventBlock)) {
      const bad = r.blocks.filter((b) => b.kind !== 'event' && b.kind !== 'sleep' && hitsEvent(e, b.date, b.start, b.end));
      assert.deepEqual(bad.map((b) => b.title), [], `Seed ${seed}: liegt auf dem Termin`);
    }
  }
  // Ende 23:00 + 30 Min Weg + 30 Min Abschalten -> Bett um 24:00 statt 22:30
  const r = run(evs);
  assert.equal(r.nights['2026-12-19'].bed, 24 * 60);
  assert.equal(r.nights['2026-12-16'].bed, 22 * 60 + 30);
  // Früher Termin am freien Tag: rechtzeitig wach (07:00 - 30 - 45) und am Vorabend früher ins Bett
  const early = run([ev({ start: '07:00', end: '08:00' })], off);
  assert.equal(fmt(early.nights['2026-12-19'].wake), '05:45');
  assert.equal(fmt(early.nights['2026-12-18'].bed), '21:15');
  // Über Mitternacht
  const late = run([ev({ start: '22:00', end: '01:00', buffer: 0 })], off);
  assert.equal(late.blocks.find((b) => b.kind === 'event').end, 25 * 60);
  assert.equal(late.nights['2026-12-19'].bed, 25 * 60 + 30);
  // Termin während der Arbeit: steht trotzdem drin, mit Hinweis
  const clash = run([ev({ start: '12:00', end: '13:00' })]);
  assert.ok(clash.warnings.some((w) => w.date === '2026-12-19' && w.text.includes('Arbeit')));
  // Gewohnheit mit fester Uhrzeit fällt wegen des Termins aus, mit seinem Namen als Grund
  const kurs = { id: 'kurs', name: 'Essen', emoji: '🍽️', minDur: 30, maxDur: 30, perWeek: 7, placement: 'fixed', time: '18:00', every: 1, days: [], active: true };
  assert.ok(run([ev()], off, [kurs]).unplaced.find((u) => u.refId === 'kurs').reason.includes('Sa (Verabredung)'));
  // Gelöschte Termine zählen nicht, ohne Termine bleibt alles wie vorher
  assert.equal(run([ev({ deleted: true })]).blocks.filter((b) => b.kind === 'event').length, 0);
  console.log('Einzelne Termine: ok');
}

// --- Uhrzeitformat: nur die Anzeige ändert sich ---
{
  const show = () => ['00:00', '00:05', '09:15', '12:00', '12:30', '17:30', '23:59'].map(fmt);
  assert.deepEqual(show(), ['00:00', '00:05', '09:15', '12:00', '12:30', '17:30', '23:59']);
  setTimeFormat('h12');
  assert.deepEqual(show(), ['12:00 AM', '12:05 AM', '9:15 AM', '12:00 PM', '12:30 PM', '5:30 PM', '11:59 PM']);
  assert.equal(fmt(24 * 60 + 30), '12:30 AM');
  assert.equal(fmtAxis(18 * 60), '6 PM');
  assert.equal(hhmm(17 * 60 + 30), '17:30'); // Gespeichertes bleibt im 24-Stunden-Format
  setTimeFormat('h24');
  assert.equal(fmtAxis(18 * 60), '18:00');
  console.log('Uhrzeitformat: ok');
}

console.log('\n✓ Alle Prüfungen bestanden');
