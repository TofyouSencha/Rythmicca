// Handy und PC ändern gleichzeitig Verschiedenes: Nichts davon darf verloren gehen, und beide Geräte müssen
// danach denselben Stand haben. node tests/merge.test.mjs
import assert from 'node:assert/strict';
import { merge, sameData, patchFields, patchBlocks, newPlan, stamps } from '../js/merge.js';

let now = 1_000_000;
Date.now = () => now;
const at = (t, f) => { now = t; return f(); };
const copy = (x) => JSON.parse(JSON.stringify(x));
const base = (o = {}) => ({ settings: { bedtime: '22:30', gap: 15, export: { shift: true, task: true }, _u: 0 }, shifts: {}, routines: {}, tasks: {}, plans: {}, checks: {}, days: {}, events: {}, meta: {}, ...o });
/** beide Richtungen müssen dasselbe ergeben */
function both(a, b) {
  const x = merge(copy(a), copy(b)), y = merge(copy(b), copy(a));
  assert.ok(sameData(x, y), 'beide Richtungen gleich');
  assert.ok(sameData(merge(copy(x), copy(y)), x), 'zweiter Abgleich ändert nichts');
  return x;
}

// ---------- Einstellungen, Tage, Aufgaben: Feld für Feld ----------
{
  const s = { ...base().settings, _u: 100 };
  const pc = base({ settings: at(200, () => patchFields(s, { bedtime: '23:00' })) });
  const phone = base({ settings: at(300, () => patchFields(s, { gap: 5, export: { shift: false, task: true } })) });
  const m = both(pc, phone).settings;
  assert.deepEqual([m.bedtime, m.gap, m.export], ['23:00', 5, { shift: false, task: true }]);
  // dasselbe Feld: das jüngere gewinnt
  const late = base({ settings: at(400, () => patchFields(phone.settings, { bedtime: '21:00' })) });
  assert.equal(both(pc, late).settings.bedtime, '21:00');
  // eine App-Version vor 1.14 ändert `_u`, kennt `_f` aber nicht: Dann zählt ihr Stand als Ganzes
  const old = base({ settings: { ...pc.settings, gap: 30, _u: 900 } });
  assert.deepEqual([both(old, phone).settings.gap, both(old, phone).settings.bedtime], [30, '23:00']);
  assert.equal(stamps(patchFields(s, { gap: 15 })).gap, 100, 'gleicher Wert ist keine Änderung');
}
{
  const d = { date: '2026-12-16', sleep: 4, _u: 10 };
  const m = both(base({ days: { d: at(20, () => patchFields(d, { mood: 5 })) } }), base({ days: { d: at(30, () => patchFields(d, { note: 'Schön' })) } })).days.d;
  assert.deepEqual([m.sleep, m.mood, m.note], [4, 5, 'Schön']);
  const t = { id: 't', title: 'Alt', done: false, _u: 10 };
  const u = both(base({ tasks: { t: at(20, () => patchFields(t, { deleted: true })) } }), base({ tasks: { t: at(30, () => patchFields(t, { title: 'Neu' })) } })).tasks.t;
  assert.equal(u.deleted, true, 'Gelöschtes kommt nicht zurück');
}

// ---------- Wochenplan: Block für Block ----------
const blk = (id, o = {}) => ({ id, date: '2026-12-15', kind: 'routine', refId: id[0], start: 600, end: 630, title: id, ...o });
const move = (p, id, start) => patchBlocks(p, p.blocks.map((b) => (b.id === id ? { ...b, start, end: start + 30, locked: true } : b)));
const drop = (p, id) => patchBlocks(p, p.blocks.filter((b) => b.id !== id && b.parent !== id));
const find = (d, id) => d.plans.w.blocks.find((b) => b.id === id);
const week = (p) => base({ plans: { w: p } });
{
  const p = at(1000, () => newPlan(null, { weekStart: '2026-12-14', hash: 'h', blocks: [blk('a1'), blk('b1'), blk('c1'), { ...blk('s1'), kind: 'shower', parent: 'c1' }] }));
  const pc = week(at(2000, () => move(p, 'a1', 900)));
  const phone = week(at(3000, () => drop(move(p, 'b1', 1100), 'c1')));
  const m = both(pc, phone);
  assert.deepEqual([find(m, 'a1').start, find(m, 'b1').start, find(m, 'c1'), find(m, 's1')], [900, 1100, undefined, undefined]);
  // Gelöschtes bleibt weg, auch wenn das andere Gerät mit altem Stand noch einmal abgleicht
  assert.equal(find(both(m, week(p)), 'c1'), undefined);
  // später noch einmal angefasst: Das schlägt das frühere Entfernen
  const kept = week(at(4000, () => move(p, 'c1', 700)));
  assert.equal(find(both(phone, kept), 'c1').start, 700);

  // Handy plant neu, der PC (noch mit altem Plan) verschiebt danach einen Block
  const fresh = week(at(2500, () => newPlan(p, { weekStart: '2026-12-14', hash: 'neu', blocks: [blk('a9', { date: '2026-12-17' }), blk('b9')] })));
  const edit = week(at(2600, () => move(p, 'a1', 1200)));
  const r = both(fresh, edit);
  assert.equal(r.plans.w.hash, 'neu', 'der neuere Vorschlag bleibt');
  assert.deepEqual(r.plans.w.blocks.filter((b) => b.refId === 'a').map((b) => [b.id, b.start]), [['a1', 1200]], 'die Verschiebung ersetzt den neuen Platz, nichts doppelt');
  assert.equal(both(r, fresh).plans.w.blocks.length, 2);
  // Wurde der Platz am selben Tag auch hier schon verschoben, darf kein zweiter dazukommen
  const twoDays = at(2500, () => newPlan(p, { weekStart: '2026-12-14', hash: 'neu', blocks: [blk('a8', { date: '2026-12-15' }), blk('a9', { date: '2026-12-17' })] }));
  const a1 = p.blocks.find((b) => b.id === 'a1');
  const hereMoved = week(at(2550, () => patchBlocks(twoDays, twoDays.blocks.map((b) => (b.id === 'a8' ? { ...b, date: a1.date, start: 700, locked: true } : b)))));
  const perDay = both(hereMoved, edit).plans.w.blocks.filter((b) => b.refId === 'a').map((b) => b.date);
  assert.equal(new Set(perDay).size, perDay.length, `dieselbe Gewohnheit nie zweimal am Tag`);
  // Handgriffe von vor dem neuen Vorschlag zählen nicht mehr
  assert.deepEqual(both(fresh, pc).plans.w.blocks.map((b) => b.id).sort(), ['a9', 'b9']);
  // geschrieben von einer Version vor 1.14: ohne Zeitstempel am Block
  const legacy = week({ ...copy(p), blocks: p.blocks.map((b) => (b.id === 'a1' ? { ...b, start: 333 } : b)).slice(0, 3), _u: 5000 });
  assert.equal(find(both(legacy, pc), 'a1').start, 333);
}

// ---------- Zufall: zwei Geräte, viele Änderungen, immer wieder Abgleich ----------
let seed = 7;
const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
let runs = 0;
for (let k = 0; k < 3000; k++) {
  now = 10_000 * (k + 1);
  let n = 0;
  const gen = (prev) => newPlan(prev, { weekStart: 'w', hash: String(now), blocks: ['a', 'b', 'c', 'd'].flatMap((r) => [0, 1].map((i) => blk(`${r}${k}-${n++}`, { refId: r, date: `2026-12-${15 + i}`, start: 400 + rnd(600) }))) });
  const first = base({ plans: { w: gen(null) }, settings: { ...base().settings, _u: now } });
  let dev = [copy(first), copy(first)], cloud = copy(first);
  for (let i = 0; i < 14; i++) {
    now += 1 + rnd(50);
    const d = dev[rnd(2)], p = d.plans.w, b = p.blocks[rnd(p.blocks.length)];
    const what = rnd(10);
    if (what < 4 && b) d.plans.w = move(p, b.id, 300 + rnd(900));
    else if (what === 4 && b) d.plans.w = drop(p, b.id);
    else if (what === 5) d.plans.w = gen(p);
    else if (what === 6) d.settings = patchFields(d.settings, { gap: rnd(60) });
    else if (what === 7) d.settings = patchFields(d.settings, { export: { ...d.settings.export, task: !d.settings.export.task } });
    else { const j = dev.indexOf(d); dev[j] = merge(d, copy(cloud)); cloud = copy(dev[j]); }
  }
  for (const j of [0, 1, 0, 1]) { dev[j] = merge(dev[j], copy(cloud)); cloud = copy(dev[j]); }
  assert.ok(sameData(dev[0], dev[1]), `Lauf ${k}: Geräte sind sich einig`);
  const content = (d) => JSON.stringify([d.plans.w.blocks.map((b) => [b.id, b.date, b.start, !!b.locked]).sort(), stampless(d.settings)]);
  assert.equal(content(dev[0]), content(dev[1]), `Lauf ${k}: gleicher Inhalt`);
  const ids = dev[0].plans.w.blocks.map((b) => b.id);
  assert.equal(new Set(ids).size, ids.length);
  runs++;
}
function stampless({ _u, _f, ...s }) { return Object.entries(s).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, typeof v === 'object' && v ? Object.entries(v).sort() : v]); }

console.log(`✓ Feiner Abgleich: alle Prüfungen bestanden (${runs} Zufallsläufe)`);
