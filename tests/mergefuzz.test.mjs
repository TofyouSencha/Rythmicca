// Drei Geräte ändern durcheinander und gleichen in beliebiger Reihenfolge ab: Am Ende haben alle denselben Stand,
// nichts steht doppelt da, und die jeweils letzte Änderung zählt. node tests/mergefuzz.test.mjs [durchgänge]
import assert from 'node:assert/strict';
import { merge, sameData, patchFields, patchBlocks, newPlan, tick } from '../js/merge.js';

let now = 1000, runs = 0, twice = 0; Date.now = () => now;
const copy = (x) => JSON.parse(JSON.stringify(x));
const DAYS = ['2026-12-14', '2026-12-15', '2026-12-16'], W = DAYS[0];
const body = (d) => JSON.stringify([d.settings, d.tasks, d.days, d.checks, d.events, d.routines, d.shifts].map(strip)) + JSON.stringify(Object.values(d.plans).map((p) => p.blocks.map((b) => strip(b)).sort((a, b) => a.id.localeCompare(b.id))));
const strip = (x) => (Array.isArray(x) ? x.map(strip) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).filter(([k]) => !'_u _f _b'.split(' ').includes(k)).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, strip(v)])) : x);

for (let seed = 1; seed <= Number(process.argv[2] || 400); seed++) {
  let x = seed * 7919; const rnd = () => (x = (x * 16807) % 2147483647) / 2147483647; rnd(); rnd();
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  let ids = 0; const hist = [];
  const put = (d, c, k, v) => { d[c][k] = { ...d[c][k], ...v, _u: tick(d[c][k]?._u) }; };
  const fresh = () => ({ generatedAt: 0, weekStart: W, blocks: DAYS.flatMap((date, i) => [1, 2].map((n) => ({ id: `b${seed}-${++ids}`, date, kind: 'routine', refId: `r${n}`, title: `R${n}`, start: 600 + 60 * n + i, end: 640 + 60 * n + i }))) });
  const first = { settings: { gap: 15, bedtime: '22:30', export: { shift: true }, _u: 0 }, shifts: {}, routines: {}, tasks: {}, plans: {}, checks: {}, days: {}, events: {}, meta: {} };
  first.plans[W] = newPlan(undefined, fresh());
  const dev = [copy(first), copy(first), copy(first)]; let cloud = null;
  const sync = (i) => { if (cloud) dev[i] = merge(dev[i], copy(cloud)); cloud = copy(dev[i]); };
  const OPS = {
    setting: (d) => { d.settings = patchFields(d.settings, pick([{ gap: Math.floor(rnd() * 60) }, { bedtime: pick(['21:00', '23:00']) }, { export: { shift: rnd() < 0.5 } }])); },
    aufgabe: (d) => { const k = pick(['t1', 't2', 't3']); d.tasks[k] = patchFields(d.tasks[k] || {}, pick([{ title: `T${Math.floor(rnd() * 9)}` }, { done: rnd() < 0.5 }, { deleted: rnd() < 0.5 }])); },
    tag: (d) => { const k = pick(DAYS); d.days[k] = patchFields(d.days[k] || {}, pick([{ mood: Math.ceil(rnd() * 5) }, { note: `n${Math.floor(rnd() * 9)}` }])); },
    haken: (d) => put(d, 'checks', pick(DAYS), { done: rnd() < 0.5 }),
    schicht: (d) => put(d, 'shifts', pick(DAYS), { type: pick(['early', 'late', 'off']) }),
    termin: (d) => put(d, 'events', pick(['e1', 'e2']), { title: `E${Math.floor(rnd() * 9)}`, deleted: rnd() < 0.3 }),
    schieben: (d) => { const p = d.plans[W], b = p.blocks.length && pick(p.blocks); if (b) d.plans[W] = patchBlocks(p, p.blocks.map((o) => (o.id === b.id ? { ...o, start: o.start + 5, end: o.end + 5, locked: true } : o))); },
    weg: (d) => { const p = d.plans[W], b = p.blocks.length && pick(p.blocks); if (b) { d.plans[W] = patchBlocks(p, p.blocks.filter((o) => o.id !== b.id)); if (rnd() < 0.4) d.plans[W] = patchBlocks(d.plans[W], [...d.plans[W].blocks, b]); } },
    neuplanen: (d) => { const keep = d.plans[W].blocks.filter((b) => b.locked), f = fresh(); d.plans[W] = newPlan(d.plans[W], { ...f, blocks: [...keep, ...f.blocks.filter((b) => !keep.some((k) => k.date === b.date && k.refId === b.refId))] }); },
  };
  const n = 5 + Math.floor(rnd() * 25);
  for (let i = 0; i < n; i++) {
    const d = Math.floor(rnd() * 3);
    now = (Math.floor(now / 30) + 1 + Math.floor(rnd() * 5)) * 30 + d * 10; // nie zwei Geräte in derselben Millisekunde
    if (rnd() < 0.25) { sync(d); hist.push(`${d}:sync`); continue; }
    const op = pick(Object.keys(OPS)); OPS[op](dev[d]); hist.push(`${d}:${op}`);
  }
  const why = `Start ${seed}: ${hist.join(' ')}`;
  const ab = merge(copy(dev[0]), copy(dev[1])), ba = merge(copy(dev[1]), copy(dev[0]));
  assert.ok(sameData(ab, ba), `Richtung egal – ${why}`); assert.equal(body(ab), body(ba), `gleicher Inhalt – ${why}`);
  for (let r = 0; r < 3; r++) for (const i of [0, 1, 2]) sync(i);
  for (const i of [1, 2]) { assert.ok(sameData(dev[0], dev[i]), `gleicher Stand – ${why}`); assert.equal(body(dev[0]), body(dev[i]), `gleicher Inhalt überall – ${why}`); }
  const bs = dev[0].plans[W].blocks;
  assert.equal(new Set(bs.map((b) => b.id)).size, bs.length, `Block doppelt – ${why}`);
  runs++; if (DAYS.some((date) => ['r1', 'r2'].some((ref) => bs.filter((b) => b.date === date && b.refId === ref).length > 1))) twice++;
}
// Verschieben zwei Geräte dieselbe Gewohnheit, während ein drittes neu plant, dürfen beide Plätze bleiben. Das muss selten sein.
assert.ok(twice <= runs * 0.01, `Gewohnheit doppelt: ${twice} von ${runs}`);
console.log('mergefuzz ok', runs, twice);
