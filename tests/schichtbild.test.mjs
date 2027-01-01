// Schichtplan aus einem Screenshot: Abschrift -> Tage, und falsch eingetragene Tage finden. node tests/schichtbild.test.mjs
import assert from 'node:assert/strict';
const { readLines, dateCells, readCell, planDays, complete } = await import('../js/shiftplan.js');
const { wrongShifts } = await import('../js/shiftcheck.js');
const { addDays } = await import('../js/time.js');

const WD = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const date = (text, today) => dateCells(readLines(text), today);
/** Monatsansicht wie in der Arbeits-App: ganze Wochen, auch Tage der Nachbarmonate, ungeplante Wochen leer */
const month = (title, first, weeks, cells, wd = true) => `TITLE|${title}\n${Array.from({ length: weeks * 7 }, (_, i) => { const d = addDays(first, i); return `${Number(d.slice(8))}|${wd ? WD[i % 7] : ''}|${cells[d] || ''}`; }).join('\n')}`;
const show = (days) => days.map((d) => `${d.date.slice(2)} ${d.type}${d.start ? ` ${d.start}-${d.end}` : ''}${d.filled ? ` ${d.filled}` : ''}${d.unsure ? ' ?' : ''}`);

// Der gemeldete Fall: Überschrift „Jan. 2027“, oben noch vier Tage vom Dezember, unten zwei ungeplante Wochen
const CELLS = { '2026-12-28': '07:00 13:33', '2026-12-30': '07:00 13:30', '2026-12-31': '08:00 15:10', '2027-01-01': 'FT', '2027-01-02': '08:15 14:45', '2027-01-04': '14:30 21:00', '2027-01-05': 'FREI', '2027-01-06': '07:00 14:30', '2027-01-09': '14:30 21:00', '2027-01-12': 'FREI', '2027-01-16': '07:00 13:30' };
const JAN = month('Jan. 2027', '2026-12-28', 5, CELLS);
const WANT = ['26-12-28 early 07:00-13:33', '26-12-29 off empty', '26-12-30 early 07:00-13:30', '26-12-31 early 08:00-15:10', '27-01-01 off', '27-01-02 early 08:15-14:45', '27-01-03 off empty', '27-01-04 late 14:30-21:00', '27-01-05 off', '27-01-06 early 07:00-14:30', '27-01-07 off empty', '27-01-08 off empty', '27-01-09 late 14:30-21:00', '27-01-10 off empty', '27-01-11 off empty', '27-01-12 off', '27-01-13 off empty', '27-01-14 off empty', '27-01-15 off empty', '27-01-16 early 07:00-13:30', '27-01-17 off empty'];
for (const today of ['2026-12-20', '2026-12-31', '2027-01-01', '2027-01-31', '2027-06-01']) {
  const d = date(JAN, today);
  assert.ok(complete(d), 'vollständig'); assert.deepEqual(show(planDays(d)), WANT, `am ${today}`);
}
// Ohne Überschrift, ohne Jahr, ohne Wochentage: Das Naheliegende gilt
for (const [title, wd] of [['', true], ['Januar', true], ['01/2027', false], ['Jan. 2027', false]]) assert.deepEqual(show(planDays(date(month(title, '2026-12-28', 5, CELLS, wd), '2027-01-01'))), WANT, `„${title}“ ${wd}`);
assert.deepEqual(date('28.12.|Mo|07:00 13:33\n29.12.|Di|\n30.12.2026|Mi|x\n1.1.27|Fr|\n02.01.|Sa|', '2027-01-01').map((d) => d.date), ['2026-12-28', '2026-12-29', '2026-12-30', '2027-01-01', '2027-01-02']);

// Jeder Monat zweier Jahre: erster Tag bis letzter Tag, auch im Schaltjahr
for (let i = 0; i < 24; i++) {
  const y = 2027 + Math.floor(i / 12), m = i % 12, iso = (d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const first = addDays(iso(1), -((new Date(y, m, 1).getDay() + 6) % 7)), names = ['Jan.', 'Februar', 'März', 'Apr', 'Mai', 'Juni', 'Jul.', 'August', 'Sept.', 'Oktober', 'Nov.', 'Dez.'];
  for (const today of [iso(1), iso(28), addDays(iso(1), -20)]) assert.deepEqual(date(month(`${names[m]} ${y}`, first, 6, {}), today).map((d) => d.date), Array.from({ length: 42 }, (_, k) => addDays(first, k)), `${names[m]} ${y}, am ${today}`);
}

// Unvollständig: nur das erste Kästchen (so kam es an), eine Lücke, ein Wochentag, der nicht passt, gar nichts
for (const t of ['TITLE|Jan. 2027\n28|Mo|07:00 13:33', JAN.replace('\n6|Mi|07:00 14:30', ''), JAN.replace('\n6|Mi', '\n6|Fr'), '', 'Das kann ich nicht lesen.']) assert.ok(!complete(date(t, '2027-01-01')), t.slice(0, 40));
// Auch ein Anfang allein bekommt das richtige Datum, obwohl darüber schon der nächste Monat steht
for (let n = 1; n <= 35; n++) assert.deepEqual(date(JAN.split('\n').slice(0, n + 1).join('\n'), '2027-01-01').map((d) => d.date), Array.from({ length: n }, (_, i) => addDays('2026-12-28', i)), `die ersten ${n} Kästchen`);
assert.deepEqual(show(planDays(date(JAN.replace('\n6|Mi|07:00 14:30', ''), '2027-01-01')))[9], '27-01-06 off missing');
assert.deepEqual(planDays(date(month('Jan. 2027', '2026-12-28', 5, {}), '2027-01-01')), [], 'leerer Plan trägt nichts ein');
assert.ok(complete(date(`\`\`\`\n${JAN.replaceAll('\n', '  \n')}\n\`\`\``, '2027-01-01')), 'mit Codeblock drumherum');

const cell = (text) => { const c = readCell({ date: 'x', text }); return `${c.type} ${c.start || ''} ${c.end || ''}${c.unsure ? ' ?' : ''}`.replace(/ +/g, ' ').trim(); };
for (const [text, want] of [['06:00 - 14:30', 'early 06:00 14:30'], ['6.00–14.30 Uhr Kasse', 'early 06:00 14:30'], ['16:00 24:00', 'late 16:00 00:00'], ['08:00 12:00 13:00 17:00', 'early 08:00 17:00'], ['08:00 16:30 8.00 Std', 'early 08:00 16:30'], ['09:00', 'early 09:00 17:30 ?'], ['Früh', 'early'], ['S', 'late'], ['Urlaub', 'vacation'], ['U', 'vacation'], ['krank', 'sick'], ['FT', 'off'], ['-', 'off'], ['Schulung', 'off ?']]) assert.equal(cell(text), want, text);

// ---------- Falsche Tage aus einem alten Import ----------
const T = new Date(2027, 0, 1, 16, 50).getTime(), early = { type: 'early', start: '07:00', end: '15:30' }, off = { type: 'off', start: null, end: null };
const hand = { '2026-12-16': { ...early, _u: T - 16 * 864e5 }, '2027-01-04': { ...off, _u: T - 3e6 } };
const plans = { '2026-12-21': { blocks: [{ kind: 'shift', date: '2026-12-21', title: 'Spätschicht', start: 840, end: 1320 }, { kind: 'shift', date: '2026-12-22', title: 'Spätschicht', start: 990, end: 1470 }, { kind: 'sleep', date: '2026-12-23', start: 0, end: 400 }] } };
const batch = (from, to, real) => { const o = {}; let u = T; for (let d = from; d <= to; d = addDays(d, 1)) o[d] = { ...(real[d] ? early : off), _u: u += 12 }; return o; };
// Januar im alten Jahr: 4.1.2026 bis 31.12.2026
const old = batch('2026-01-04', '2026-12-31', { '2026-01-04': 1, '2026-01-16': 1, '2026-12-28': 1, '2026-12-31': 1 });
const wrong = wrongShifts({ shifts: { ...old, ...hand }, plans });
assert.equal(wrong.length, 357, '4.1. bis 27.12. ohne den von Hand eingetragenen Tag'); assert.equal(wrong[0].date, '2026-01-04'); assert.equal(wrong.at(-1).date, '2026-12-27');
assert.deepEqual(wrong.filter((x) => x.fix), [{ date: '2026-12-21', fix: { type: 'late', start: '14:00', end: '22:00' } }, { date: '2026-12-22', fix: { type: 'late', start: '16:30', end: '00:30' } }]);
// Dezember im neuen Jahr: 2.1.2027 bis 31.12.2027
const ahead = wrongShifts({ shifts: batch('2027-01-02', '2027-12-31', { '2027-01-02': 1, '2027-01-16': 1, '2027-12-28': 1, '2027-12-31': 1 }), plans: {} });
assert.equal(ahead[0].date, '2027-01-18'); assert.equal(ahead.at(-1).date, '2027-12-31');
// Nichts zu finden: normaler Import, langer Urlaub, viele einzelne Einträge, leer
const vac = Object.fromEntries(Object.entries(batch('2027-02-01', '2027-05-31', {})).map(([d, s]) => [d, { ...s, type: 'vacation' }]));
const single = Object.fromEntries(Object.entries(batch('2026-10-01', '2027-01-31', { '2027-01-04': 1 })).map(([d, s], i) => [d, { ...s, _u: T + i * 6e4 }]));
for (const shifts of [batch('2026-12-28', '2027-01-31', { '2027-01-04': 1 }), vac, batch('2027-02-01', '2027-05-31', {}), single, {}, hand]) assert.deepEqual(wrongShifts({ shifts, plans }), []);
console.log('✓ Schichtplan aus dem Screenshot: alle Prüfungen bestanden');
