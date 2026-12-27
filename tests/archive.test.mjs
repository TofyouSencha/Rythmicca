// Alte Wochenpläne liegen kompakt im Speicher, und nichts geht dabei verloren. node tests/archive.test.mjs
import assert from 'node:assert/strict';

const KEY = 'rhythmus.v1', mem = new Map(), on = {};
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.addEventListener = (type, fn) => { on[type] = fn; };
globalThis.document ||= { addEventListener() {}, visibilityState: 'visible' };
globalThis.window ||= { addEventListener() {}, dispatchEvent() {} };
// Jede Woche wird zu ihrer Zeit geplant: Die Uhr lässt sich verstellen
const RD = Date; let ago = 0;
globalThis.Date = class extends RD { constructor(...a) { a.length ? super(...a) : super(RD.now() - ago); } static now() { return RD.now() - ago; } };
const A = await import('../js/archive.js'), S = await import('../js/store.js'), L = await import('../js/logic.js'), T = await import('../js/time.js');
const same = (a, b, m) => assert.equal(JSON.stringify(a), JSON.stringify(b), m);
const byWeek = (plans) => Object.fromEntries(Object.entries(plans).sort(([a], [b]) => (a < b ? -1 : 1)));
const t = T.today(), ws = T.weekStart(t), week = (n) => T.addDays(ws, 7 * n);
let x = 11; const rnd = () => (x = (x * 16807) % 2147483647) / 2147483647, pick = (l) => l[Math.floor(rnd() * l.length)];

// ---------- Echte Pläne, danach verändert, wie es im Alltag passiert ----------
S.put('events', 'e', { id: 'e', title: 'Chor „Süd“ \\ "laut"', emoji: '🎶', date: T.addDays(ws, -60), start: '19:00', end: '21:00', buffer: 30, note: 'Zeile 1\nZeile 2', repeat: { every: 1, days: [2] } });
for (let i = 0; i < 6; i++) S.put('tasks', `t${i}`, { id: `t${i}`, title: `Aufgabe ${i}`, dur: 30, important: i % 2 > 0, due: null, done: false, createdAt: i });
for (let n = -30; n <= 1; n++) for (let i = 0; i < 7; i++) {
  const k = pick([['early', '07:00', '15:30'], ['late', '13:30', '22:00'], ['off'], ['vacation']]);
  S.put('shifts', T.addDays(week(n), i), { type: k[0], start: k[1] || null, end: k[2] || null, deleted: false });
}
const monday = new RD(`${ws}T08:00:00`).getTime(); // frühere Wochen am Montag geplant: am Sonntagabend wäre kein Platz mehr
for (let n = -30; n <= 1; n++) {
  ago = n < 0 ? RD.now() - monday - n * 7 * 864e5 : 0;
  L.generatePlan(week(n), { replan: true });
  const p = L.getPlan(week(n)), b = p.blocks[Math.floor(rnd() * p.blocks.length)];
  if (n % 3 === 0) S.putBlocks(p.weekStart, p.blocks.filter((o) => o !== b)); // entfernt: steht in `gone`
  if (n % 3 === 1) L.updateBlock(p.weekStart, b.id, { start: b.start + 5, end: b.end + 5 }); // verschoben: eigener Zeitstempel
  if (n % 5 === 0) S.setExported(p.weekStart);
}
ago = 0;
assert.ok(L.getPlan(week(-10)).blocks.some((b) => b.kind === 'routine'), 'auch Gewohnheiten sind eingeplant');
const st = S.getState(), raw = A.encode(st), json = JSON.parse(raw), plain = JSON.stringify(st);
assert.deepEqual(Object.keys(json.plans).sort(), [week(-1), ws, week(1)], 'diese, letzte und kommende Wochen bleiben ausführlich');
assert.equal(Object.keys(json.archive.weeks).length, 29);
const back = A.decode(raw);
same(byWeek(back.plans), byWeek(st.plans), 'alle Wochen Zeichen für Zeichen gleich');
same({ ...back, plans: 0 }, { ...st, plans: 0 }, 'alles andere unverändert');
const size = (o) => JSON.stringify(o).length, oldPlans = Object.fromEntries(Object.entries(st.plans).filter(([w]) => w < week(-1)));
assert.ok(size(json.archive) < size(oldPlans) * 0.35, `alte Wochen brauchen höchstens ein Drittel: ${size(json.archive)} statt ${size(oldPlans)}`);
same(A.decode(plain), st, 'Daten von bis v1.44 lassen sich weiter lesen');

// ---------- Gepackt wird nur neu, wenn sich eine alte Woche ändert ----------
const part = (s) => s.slice(s.indexOf('"archive":'));
S.put('days', t, { date: t, note: 'Hallo' });
assert.equal(part(A.encode(S.getState())), part(raw), 'eine Notiz von heute lässt das Archiv in Ruhe');
const w9 = week(-9), first = L.getPlan(w9).blocks.find((b) => b.kind === 'shift') || L.getPlan(w9).blocks[0];
S.putBlocks(w9, L.getPlan(w9).blocks.map((b) => (b === first ? { ...b, title: 'Geändert' } : b)));
assert.equal(A.decode(A.encode(S.getState())).plans[w9].blocks.find((b) => b.id === first.id).title, 'Geändert', 'eine Änderung in einer alten Woche ist gespeichert');

// ---------- Ungewöhnliches: lieber ausführlich als verändert ----------
const odd = {
  [week(-3)]: { weekStart: week(-3), blocks: [{ id: 'a', date: 3, start: 1, end: 2 }] }, // ein Datum, das keines ist
  [week(-4)]: { weekStart: week(-4), deleted: true, _u: 5 },
  [week(-5)]: { weekStart: week(-5), blocks: [null] },
  [week(-6)]: { weekStart: week(-6), blocks: [{ id: 'b', date: '2020-01-01', start: null, end: 1.5, full: { title: 'x', dur: 3 }, extra: [1, { y: 2 }] }], nights: { '2020-01-01': {}, [week(-6)]: { bed: null, wake: 420 } }, hash: 'geändert', gone: { q: 1 } },
  [week(-7)]: { weekStart: week(-7), blocks: [], nights: 7, hash: 0 },
  [week(-8)]: { weekStart: week(-8), blocks: [], hash: 'a{b}c{d}e', _u: 1 },
  kaputt: { weekStart: 'kaputt', blocks: [] },
};
same(byWeek(A.decode(A.encode({ v: 1, plans: odd })).plans), byWeek(odd), 'Ungewöhnliches bleibt, wie es ist');
for (let i = 0; i < 400; i++) {
  const w = week(-3 - (i % 5)), val = () => pick([null, true, 0, -1, 1.5, '', 'ä"\\', '0', [1], { z: null }, `${i}`]);
  const o = () => Object.fromEntries(['id', 'date', 'start', 'end', 'parent', '_u', 'title', 'kind', 'sub'].filter(() => rnd() < 0.7).sort(() => rnd() - 0.5).map((k) => [k, k === 'date' && rnd() < 0.8 ? T.addDays(w, Math.floor(rnd() * 9) - 1) : val()]));
  const p = { weekStart: w, blocks: Array.from({ length: Math.floor(rnd() * 6) }, o), nights: pick([undefined, null, {}, { [w]: o(), x: o() }]), hash: val(), more: val(), unplaced: pick([[], ['a', { k: 'b' }, 'a'], val()]), warnings: val() };
  same(A.decode(A.encode({ plans: { [w]: p } })).plans[w], p, `Zufall ${i}`);
}
// Eine beschädigte Woche reißt die anderen nicht mit
const broken = JSON.parse(raw), lost = []; broken.archive.weeks[week(-12)] = [{}, 5];
const rest = A.decode(JSON.stringify(broken), (w) => lost.push(w));
assert.deepEqual(lost, [week(-12)]); assert.equal(Object.keys(rest.plans).length, Object.keys(st.plans).length - 1);
// Hat eine ältere App-Version dazwischen gespeichert, gilt der neuere Stand
const mixed = JSON.parse(raw), p12 = back.plans[week(-12)], p13 = back.plans[week(-13)];
mixed.plans[week(-12)] = { ...p12, seed: 99, _u: p12._u + 1 }; mixed.plans[week(-13)] = { ...p13, seed: 99, _u: 1 };
const m = A.decode(JSON.stringify(mixed));
assert.equal(m.plans[week(-12)].seed, 99); assert.equal(m.plans[week(-13)].seed, p13.seed);

// ---------- Im Betrieb: speichern, neu öffnen, zweites Fenster, Abgleich ----------
on.pagehide(); await new Promise((r) => setTimeout(r, 80));
const saved = mem.get(KEY); assert.ok(saved.includes('"archive":{'), 'die App speichert die Kurzform');
const again = await import('../js/store.js?neu');
same(byWeek(again.getState().plans), byWeek(S.getState().plans), 'nach dem Neustart ist alles da');
assert.ok(S.sameData(S.getState(), again.getState()) && !('archive' in again.getState()) && !('archive' in again.snapshot()), 'Abgleich und Sicherung sehen nur ausführliche Pläne');
const newer = A.decode(saved); newer.days = { ...newer.days, [week(-20)]: { date: week(-20), note: 'vom anderen Fenster', _u: Date.now() + 5 } };
on.storage({ key: KEY, newValue: A.encode(newer) });
assert.equal(again.get('days', week(-20)).note, 'vom anderen Fenster');
console.log(`✓ Kurzform alter Wochenpläne: alle Prüfungen bestanden (${Math.round(100 * size(json.archive) / size(oldPlans))} % des bisherigen Platzes)`);
process.exit(0);
