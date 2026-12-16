// Tagesform, Mini-Version und Wetter: node tests/form.test.mjs
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const S = await import('../js/store.js');
const L = await import('../js/logic.js');
const T = await import('../js/time.js');
const { assess, hoursInBed, dayForm } = await import('../js/form.js');
const { describe, weather } = await import('../js/weather.js');

// ---------- Einschätzung ----------
const lv = (o) => assess({ need: 8.5, ...o }).level;
assert.equal(lv({}), null, 'ohne Schlaf-Bewertung kein Hinweis');
assert.equal(lv({ sleep: 3, hours: 8 }), null, 'normaler Tag: nichts sagen');
assert.equal(lv({ sleep: 2, hours: 8.5 }), null, 'ein Punkt allein reicht nicht');
assert.equal(lv({ sleep: 1, hours: 8.5 }), 'low');
assert.equal(lv({ sleep: 3, hours: 5 }), 'low');
assert.equal(lv({ sleep: 2, hours: 7 }), 'low');
assert.equal(lv({ sleep: 2, hours: 8.5, energy: 1 }), 'low');
assert.equal(lv({ sleep: 3, hours: 7, shortBefore: true }), 'low');
assert.equal(lv({ sleep: 5, hours: 8.5, energy: 4 }), 'good');
assert.equal(lv({ sleep: 5, hours: 8.5, energy: 2 }), null);
assert.equal(lv({ sleep: 3, hours: 8.5, usual: { sleep: 4.5 }, energy: 2 }), 'low', 'schlechter als sonst');
assert.deepEqual(assess({ sleep: 2, hours: 5.4, need: 8.5 }).why, ['du hast nicht gut geschlafen', 'du warst nur rund 5,5 Stunden im Bett']);

// ---------- Aus den Daten ----------
const t = T.today(), ws = T.weekStart(t);
const nights = Object.fromEntries(T.weekDates(ws).map((d) => [d, { bed: 1350, wake: 420 }]));
S.putPlan(ws, { weekStart: ws, nights, blocks: [
  { id: 's', date: t, kind: 'routine', refId: 'seed-sport', title: 'Sport', start: 600, end: 660 },
  { id: 'd', date: t, kind: 'shower', parent: 's', title: 'Duschen', start: 660, end: 680 }] });
L.setDay(t, { sleep: 2, bedActual: '00:30' });
assert.equal(hoursInBed(t), 6.5, 'nach Mitternacht ins Bett');
L.setDay(t, { bedActual: '22:00' });
assert.equal(hoursInBed(t), 9);
L.setDay(t, { bedActual: '01:30' });
assert.equal(dayForm(t).level, 'low');

// ---------- Mini-Version und zurück ----------
const get = (id) => L.getPlan(ws).blocks.find((b) => b.id === id);
L.setMini(ws, 's', true);
assert.deepEqual([get('s').title, get('s').mini, get('s').end - get('s').start], ['15 Min Mobility', true, 15]);
assert.ok(!L.showerOf(L.getPlan(ws), 's'), 'nach der Mini-Version keine Dusche');
L.setMini(ws, 's', false);
assert.deepEqual([get('s').title, get('s').mini, get('s').end - get('s').start], ['Sport', false, 60]);
assert.ok(L.showerOf(L.getPlan(ws), 's'));

// ---------- Wetter ----------
const k = (code, cloud) => { const w = describe(code, cloud); return [w.kind, w.level]; };
assert.deepEqual(k(0, 0), ['clear', 0]);
assert.deepEqual(k(3, 100), ['clouds', 0]);
assert.deepEqual([k(61, 90), k(65, 100), k(75, 100), k(95, 80)], [['rain', 1], ['rain', 3], ['snow', 3], ['storm', 2]]);
assert.ok(describe(80, 10).cover >= 0.75, 'kein Regen aus blauem Himmel');
for (const c of [0, 1, 2, 3, 45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 71, 73, 75, 77, 80, 81, 82, 85, 86, 95, 96, 99]) assert.ok(describe(c, 50).text);
mem.set('rhythmus.weather', JSON.stringify({ at: '52.5,13.4', ts: Date.now(), code: 71, cloud: 100, temp: -1 }));
assert.equal(weather(), null, 'ohne Ort kein Wetter');
S.setSettings({ place: { lat: 52.5, lon: 13.4, name: 'Berlin' } });
assert.equal(weather().kind, 'snow');
S.setSettings({ weather: false });
assert.equal(weather(), null);
S.setSettings({ weather: true, place: { lat: 48.1, lon: 11.6, name: 'München' } });
assert.equal(weather(), null, 'Wetter eines anderen Orts zählt nicht');
// Wetter anzuschalten macht keinen Wochenplan ungültig
L.generatePlan(ws);
S.setSettings({ weather: false });
assert.equal(L.planIsStale(ws), false);

console.log('✓ Tagesform und Wetter: alle Prüfungen bestanden');
