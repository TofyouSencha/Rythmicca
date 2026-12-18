// Fehler aus der großen Suche zu v1.31. Jeder Abschnitt stellt einen nach. node tests/bugs.test.mjs
import assert from 'node:assert/strict';
const KEY = 'rhythmus.v1', BROKEN = '{"settings":{"kaputt';
const mem = new Map([[KEY, BROKEN]]);
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.window = globalThis; globalThis.document ??= {}; globalThis.dispatchEvent ??= () => true;
const RD = Date; let base = new RD(2026, 11, 14, 12, 0).getTime();
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(base); } static now() { return base; } };
const warn = console.warn; console.warn = () => {};
const S = await import('../js/store.js'), L = await import('../js/logic.js'), P = await import('../js/planner.js'), T = await import('../js/time.js');
const { DEFAULT_SETTINGS } = await import('../js/settings-defaults.js');
const { emojiOf } = await import('../js/ui.js'), { planToIcs } = await import('../js/ics.js'), G = await import('../js/garden.js');
console.warn = warn;
const W = '2026-12-14', s = { ...DEFAULT_SETTINGS };
const habit = (id, o = {}) => ({ id, name: id, emoji: '📖', color: 'sage', minDur: 20, maxDur: 20, perWeek: 7, placement: 'bedtime', days: [], mini: null, active: true, ...o });
const plan = (o) => P.planWeek({ weekStart: W, settings: s, shifts: {}, routines: [], tasks: [], events: [], seed: 3, ...o });
const clash = (bs) => bs.filter((b) => !['sleep', 'winddown'].includes(b.kind)).flatMap((a, i, all) => all.slice(i + 1).filter((b) => a.date === b.date && a.start < b.end && b.start < a.end).map((b) => `${a.date} ${a.title}/${b.title}`));

// Unlesbare Daten: nicht überschreiben, sondern beiseitelegen
assert.equal(mem.get(`${KEY}-defekt`), BROKEN);

// Zwei Gewohnheiten vor dem Schlafen, eine davon länger als das Abschalten: Sie liegen nie übereinander
{
  const r = plan({ routines: [habit('lesen'), habit('yoga', { minDur: 45, maxDur: 45 }), habit('sport', { placement: 'lateEvening', minDur: 60, maxDur: 60 })] });
  assert.deepEqual(clash(r.blocks), []);
  for (const windDown of [0, 10]) for (const dur of [60, 90]) {
    const q = plan({ settings: { ...s, windDown }, routines: [habit('lesen'), habit('sport', { placement: 'lateEvening', minDur: dur, maxDur: dur })] });
    assert.deepEqual(clash(q.blocks), [], `Abschalten ${windDown}`);
  }
}

// Spätdienst, danach sehr früher Dienst: Der Schlaf endet nie vor seinem Beginn, und es geht gleich ins Bett
{
  const r = plan({ settings: { ...s, workToSleep: 240 }, shifts: { '2026-12-15': { type: 'late', start: '14:00', end: '23:30' }, '2026-12-16': { type: 'early', start: '05:00', end: '13:00' } } });
  for (const b of r.blocks) assert.ok(b.end > b.start, `${b.kind} ${b.start}-${b.end}`);
  const n = P.planWeek({ weekStart: W, settings: s, shifts: { '2026-12-15': { type: 'night', start: '22:00', end: '06:00' }, '2026-12-16': { type: 'early', start: '07:00', end: '15:00' } }, routines: [], tasks: [], events: [], seed: 1 });
  for (const b of n.blocks) assert.ok(b.end > b.start, `${b.kind} ${b.start}-${b.end}`);
}

// Termin über Mitternacht: Am Morgen danach ist die Zeit belegt
{
  const ev = P.eventBlock({ id: 'e', title: 'Feier', emoji: '🎉', date: '2026-12-15', start: '20:00', end: '10:00', buffer: 0 });
  assert.equal(P.hitsEvent(ev, '2026-12-16', 8 * 60, 9 * 60), true);
  assert.equal(P.hitsEvent(ev, '2026-12-16', 11 * 60, 12 * 60), false);
}

// ---------- Mit Speicher ----------
for (const r of S.list('routines')) S.remove('routines', r.id);
for (const t of S.list('tasks')) S.remove('tasks', t.id);
S.put('routines', 'lesen', habit('lesen', { placement: 'flex' }));
S.put('tasks', 'karte', { id: 'karte', title: 'Karte', dur: 30, due: null, important: false, done: false, createdAt: 1 });
L.generatePlan(W);
const blocks = (ref) => L.getPlan(W).blocks.filter((b) => b.refId === ref);

// Sonntag gehört zur Woche: Ändert sich dort die Schicht, gilt der Plan als veraltet
assert.equal(L.planIsStale(W), false);
S.put('shifts', '2026-12-20', { type: 'early', start: '07:00', end: '15:00' });
assert.equal(L.planIsStale(W), true); L.generatePlan(W); assert.equal(L.planIsStale(W), false);

// Umbenennen wirkt sofort im Plan, ohne dass er neu gemacht werden muss
let old = { ...S.get('routines', 'lesen') };
S.put('routines', 'lesen', { name: 'Schmökern', emoji: '📚' }); L.habitChanged('lesen', old);
assert.ok(blocks('lesen').length && blocks('lesen').every((b) => b.title === 'Schmökern' && b.emoji === '📚')); assert.equal(L.planIsStale(W), false);
S.put('tasks', 'karte', { title: 'Weihnachtskarte', important: true }); L.relabel('karte');
assert.deepEqual(blocks('karte').map((b) => [b.title, b.emoji]), [['Weihnachtskarte', '⭐']]);

// Dauer einer Aufgabe: Der Platz im Plan wächst mit
S.put('tasks', 'karte', { dur: 60 }); L.applyDur('karte');
assert.deepEqual(blocks('karte').map((b) => b.end - b.start), [60]); assert.deepEqual(clash(L.getPlan(W).blocks), []);

// Andere Dauer einer Gewohnheit: Hinweis zum Aktualisieren. Pausieren: Plätze ab jetzt sind frei
old = { ...S.get('routines', 'lesen') }; S.put('routines', 'lesen', { minDur: 40, maxDur: 40 }); L.habitChanged('lesen', old);
assert.equal(L.planIsStale(W), true); L.generatePlan(W);
old = { ...S.get('routines', 'lesen') }; S.put('routines', 'lesen', { active: false }); L.habitChanged('lesen', old);
assert.equal(blocks('lesen').filter((b) => b.date > W).length, 0);
S.put('routines', 'lesen', { active: true }); L.generatePlan(W);

// Rückgängig: Entferntes steht wieder an seinem Platz, auch das Häkchen
{
  const before = JSON.stringify(L.getPlan(W).blocks.map(({ _u, ...b }) => b)), b = blocks('lesen').at(-1);
  const undo = L.removeBlock(W, b.id); assert.equal(L.getPlan(W).blocks.some((x) => x.id === b.id), false);
  undo(); undo(); assert.equal(JSON.stringify(L.getPlan(W).blocks.map(({ _u, ...x }) => x)), before);
}

// Überfällige Aufgabe: Der Grund passt
S.put('tasks', 'alt', { id: 'alt', title: 'Alt', dur: 30, due: '2026-12-10', important: true, done: false, createdAt: 1 });
L.generatePlan(W); assert.match(L.getPlan(W).unplaced.find((u) => u.refId === 'alt').reason, /neuen Datum/);

// Zweimal spontan an einem Tag: zwei Blumen
{
  const n = G.planted([W]).length; L.addSpontan('lesen'); base += 60e3; L.addSpontan('lesen');
  assert.equal(G.planted([W]).length, n + 2);
}

// Sicherung mit kaputten Einträgen: Das Brauchbare kommt an, der Rest bleibt draußen
S.importData({ settings: { gap: 20, _u: 9e12 }, tasks: { gut: { id: 'gut', title: 'Gut', dur: 15, _u: 9e12 }, schlecht: { id: 'schlecht', _u: 9e12 }, nix: null }, plans: { '2026-12-28': { weekStart: '2026-12-28', _u: 9e12 } }, events: [], shifts: { quatsch: { type: 'early' } } });
assert.ok(S.get('tasks', 'gut')); assert.ok(!S.get('tasks', 'schlecht')); assert.ok(!L.getPlan('2026-12-28')); assert.ok(!S.getState().shifts.quatsch);

// Symbole aus mehreren Zeichen bleiben ganz
assert.equal(emojiOf(' 👨‍👩‍👧‍👦🧑‍💻🏃 '), '👨‍👩‍👧‍👦🧑‍💻'); assert.equal(emojiOf(''), '');

// Kalenderdatei: keine Zeile über 75 Byte, und zusammengesetzt steht alles wieder da
{
  const title = 'Grundstücksverkehrsgenehmigungszuständigkeitsübertragungsverordnung 👨‍👩‍👧‍👦 lesen und abheften';
  const ics = planToIcs({ weekStart: W, blocks: [{ id: 'x', date: W, kind: 'task', refId: 'x', title, start: 600, end: 660, emoji: '⭐' }] });
  for (const l of ics.split('\r\n')) assert.ok(new TextEncoder().encode(l).length <= 75, l);
  assert.ok(ics.replace(/\r\n /g, '').includes(title));
}
console.log('bugs ok');
