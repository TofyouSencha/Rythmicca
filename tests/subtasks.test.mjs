// Unteraufgaben: anlegen, umbenennen, abhaken, Gräser und Abgleich zweier Geräte. node tests/subtasks.test.mjs
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.matchMedia = () => ({ matches: false });
const S = await import('../js/store.js');
const L = await import('../js/logic.js');
const T = await import('../js/time.js');
const G = await import('../js/garden.js');
const { GRASSES } = await import('../flowers/flowers.js');

const pause = () => new Promise((r) => setTimeout(r, 3));
const copy = (x) => JSON.parse(JSON.stringify(x));
const t = T.today(), task = () => S.get('tasks', 'a'), subs = () => L.subsOf(task()), titles = () => subs().map((s) => s.title);
const edit = (text) => S.put('tasks', 'a', L.subPatch(task(), text));
const add = (id, o, text = '') => S.put('tasks', id, { id, title: id, dur: 30, due: null, important: false, done: false, createdAt: 1, ...o, ...L.subPatch(null, text) });

// ---------- Anlegen ----------
add('a', {}, ' Farbe kaufen \n\nAbkleben\r\nStreichen\n');
assert.deepEqual(titles(), ['Farbe kaufen', 'Abkleben', 'Streichen'], 'eine je Zeile, ohne Leerzeilen');
assert.ok(subs().every((s) => s.done === false && s.id && !s.id.includes('.')));
assert.deepEqual(L.subPatch(null, ''), {}, 'ohne Schritte kommt nichts dazu');
assert.deepEqual(L.subPatch(null, null), {});

// ---------- Abhaken: sofort ein Gras ----------
const [farbe, kleben, streichen] = subs().map((s) => s.id);
assert.equal(L.toggleSub('a', farbe, true), false);
const grass = () => G.planted([t]).filter((c) => c.kind === 'sub');
assert.deepEqual(grass().map((c) => [c.key, c.title, c.tree]), [[`sub|a|${farbe}`, 'Farbe kaufen', false]]);
assert.ok(GRASSES.some((g) => g.id === grass()[0].flower), 'immer ein Gras, auch ohne Auswahl');
assert.equal(G.plantOf(grass()[0].flower).id, grass()[0].flower, 'das Bild dazu gibt es');
L.setSubFlower('a', farbe, 'zittergras');
assert.equal(grass()[0].flower, 'zittergras');
assert.match(G.meadow([t], 'x', 'y'), /Ein kleiner Schritt an einem Tag geschafft/);
assert.equal(G.harvest([t])[0].plant.id, 'zittergras');
// Alle drei Arten kommen vor
assert.equal(new Set(Array.from({ length: 60 }, () => G.grassOf({ id: T.uid() }).id)).size, 3);

// ---------- Text ändern: Haken und Gras bleiben ----------
edit('Farbe kaufen\nAlles abkleben\nStreichen\nAufräumen');
assert.deepEqual(subs().map((s) => s.id).slice(0, 3), [farbe, kleben, streichen], 'umbenannt ist nicht neu');
assert.equal(subs()[0].flower, 'zittergras');
edit('Aufräumen\nStreichen\nFarbe kaufen');
assert.deepEqual(subs().map((s) => [s.title, s.done]), [['Aufräumen', false], ['Streichen', false], ['Farbe kaufen', true]], 'umsortiert und einer weg');
assert.equal(subs()[2].id, farbe);
edit('Streichen\nStreichen\nFarbe kaufen');
assert.equal(new Set(subs().map((s) => s.id)).size, 3, 'gleiche Namen bleiben zwei Schritte');

// ---------- Der letzte Schritt schafft die ganze Aufgabe ----------
const [x, y] = subs().map((s) => s.id);
assert.equal(L.toggleSub('a', x, true), false);
assert.equal(L.toggleSub('a', y, true), true, 'alle geschafft');
L.toggleTask('a', true);
L.toggleSub('a', y, false);
assert.equal(L.toggleSub('a', y, true), false, 'schon erledigt: nicht noch einmal melden');
assert.equal(L.subsOf(task()).every((s) => s.done), true);
L.toggleTask('a', false);
assert.equal(subs().every((s) => s.done), true, 'Haken der Aufgabe weg, Schritte bleiben');
assert.equal(L.toggleSub('a', 'gibtsnicht', true), false);
assert.equal(subs().length, 3);

// ---------- Gras, Blume, Baum ----------
add('klein', { done: true, doneAt: Date.now() });
add('einer', { done: true, doneAt: Date.now() }, 'nur einer');
add('gross', { done: true, doneAt: Date.now() }, 'eins\nzwei');
add('wichtig', { important: true, done: true, doneAt: Date.now() });
const tree = Object.fromEntries(G.planted([t]).filter((c) => c.kind === 'task').map((c) => [c.title, c.tree]));
assert.deepEqual(tree, { klein: false, einer: false, gross: true, wichtig: true });

// Gestern abgehakt, heute die Aufgabe: Jedes steht an seinem Tag
const old = subs()[0].id, gestern = T.addDays(t, -1);
S.put('tasks', 'a', { [`sub_${old}`]: { ...task()[`sub_${old}`], doneAt: Date.parse(`${gestern}T12:00`) } });
assert.deepEqual(G.planted([gestern]).map((c) => c.key), [`sub|a|${old}`]);

// ---------- Handy und PC haken verschiedene Schritte ab ----------
add('ab', {}, 'eins\nzwei\ndrei');
const [e, z, d] = L.subsOf(S.get('tasks', 'ab')).map((s) => s.id);
await pause();
const pc = copy(S.snapshot());
L.toggleSub('ab', e, true); // Handy
await pause();
const now = Date.now(), rec = pc.tasks.ab, before = rec._u;
pc.tasks.ab = { ...rec, [`sub_${z}`]: { ...rec[`sub_${z}`], done: true, doneAt: now }, [`sub_${d}`]: null, _u: now, _f: { ...Object.fromEntries(Object.keys(rec).filter((k) => k[0] !== '_').map((k) => [k, before])), [`sub_${z}`]: now, [`sub_${d}`]: now } };
const phone = copy(S.snapshot());
S.absorb(pc);
const seen = () => L.subsOf(S.get('tasks', 'ab')).map((s) => [s.title, s.done]);
assert.deepEqual(seen(), [['eins', true], ['zwei', true]], 'beide Haken zählen, der gelöschte Schritt bleibt weg');
assert.deepEqual(L.subsOf(S.merge(pc, phone).tasks.ab), L.subsOf(S.merge(phone, pc).tasks.ab), 'Reihenfolge des Abgleichs egal');

console.log('ok – Unteraufgaben');
