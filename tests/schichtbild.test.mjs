// Schichtplan aus einem Screenshot: richtiges Jahr. node tests/schichtbild.test.mjs
import assert from 'node:assert/strict';
const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k), key: (i) => [...mem.keys()][i] ?? null, get length() { return mem.size; } };
globalThis.window = globalThis; globalThis.addEventListener ??= () => {}; globalThis.dispatchEvent ??= () => {};
globalThis.document ??= { addEventListener() {}, querySelector: () => null, documentElement: {} };
const { nearYear, normalize } = await import('../js/gemini.js');

const near = (today, pairs) => { for (const [from, to] of pairs) assert.equal(nearYear(from, today), to, `${from} am ${today}`); };
// Kurz nach Neujahr: Januar mit altem Jahr, Dezember mit neuem
near('2027-01-01', [['2026-01-04', '2027-01-04'], ['2026-01-16', '2027-01-16'], ['2027-12-28', '2026-12-28'], ['2026-12-28', '2026-12-28'], ['2027-01-16', '2027-01-16'], ['2027-03-01', '2027-03-01'], ['2026-03-01', '2027-03-01']]);
// Kurz vor Neujahr
near('2026-12-20', [['2026-01-04', '2027-01-04'], ['2027-01-04', '2027-01-04'], ['2026-12-24', '2026-12-24'], ['2027-12-24', '2026-12-24']]);
// Mitten im Jahr bleibt alles, wie es ist: auch ein alter Plan oder einer weit voraus
near('2026-07-15', [['2026-07-20', '2026-07-20'], ['2026-03-02', '2026-03-02'], ['2026-12-24', '2026-12-24'], ['2027-02-01', '2027-02-01'], ['2025-07-20', '2026-07-20']]);
// Der 29. Februar wandert nicht in ein Jahr, in dem es ihn nicht gibt
near('2029-02-20', [['2028-02-29', '2028-02-29']]);

const out = normalize([{ date: '2026-01-04', off: false, start: '13:00', end: '21:30' }, { date: '2026-12-31', off: false, start: '9:00', end: '16:10' }, { date: '2027-02-30', off: true }, { date: '2026-01-02', off: true, label: 'Urlaub' }], '2027-01-01');
assert.deepEqual(out.map((d) => `${d.date} ${d.type}`), ['2026-12-31 early', '2027-01-02 vacation', '2027-01-04 late'], 'nach Datum sortiert, ungültige Tage fallen weg');
console.log('✓ Schichtplan aus dem Screenshot: alle Prüfungen bestanden');
