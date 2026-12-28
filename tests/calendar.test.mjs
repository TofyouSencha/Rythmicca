// Was in den Google Kalender kommt: je Art und je Eintrag. node tests/calendar.test.mjs
import assert from 'node:assert/strict';

const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
globalThis.window = globalThis; globalThis.dispatchEvent ||= () => {};
const S = await import('../js/store.js'), L = await import('../js/logic.js'), T = await import('../js/time.js');
const { planToIcs } = await import('../js/ics.js');

S.setSettings({ meteors: false }); // der Hinweis auf Sternschnuppen käme je nach Woche dazu, siehe meteors.test.mjs
const ws = T.weekStart(T.today()), d = T.addDays(ws, 2);
for (const r of S.list('routines')) S.remove('routines', r.id);
S.put('routines', 'sport', { id: 'sport', name: 'Sport', active: true, perWeek: 2 });
S.put('routines', 'lesen', { id: 'lesen', name: 'Lesen', active: true, perWeek: 2 });
S.put('tasks', 'wichtig', { id: 'wichtig', title: 'Steuer', important: true });
S.put('tasks', 'klein', { id: 'klein', title: 'Müll', important: false });
S.put('events', 'arzt', { id: 'arzt', title: 'Arzt', date: d, start: '10:00', end: '11:00', repeat: null });
const b = (id, kind, o = {}) => ({ id, kind, date: d, start: 600, end: 630, title: id, ...o });
S.put('plans', ws, { weekStart: ws, nights: {}, hash: 'x', blocks: [
  b('s', 'routine', { refId: 'sport' }), b('s-dusche', 'shower', { parent: 's' }), b('l', 'routine', { refId: 'lesen' }),
  b('w', 'task', { refId: 'wichtig', important: true }), b('k', 'task', { refId: 'klein' }), b('ev-arzt', 'event', { refId: 'arzt' }),
  b('weg', 'commute'), b('schicht', 'shift'), b('fertig', 'prep'), b('ruhe', 'winddown'), b('schlaf', 'sleep'),
] });
const out = () => L.calendarBlocks(L.getPlan(ws)).map((x) => x.id.replace('-bed', '')).sort().join(' ');
const ALL = 'ev-arzt fertig k l ruhe s s-dusche schicht schlaf w weg';
const hash = JSON.stringify(L.getPlan(ws));
assert.equal(out(), ALL, 'anfangs alles, wie bisher');

// Je Art
for (const k of ['commute', 'prep', 'winddown', 'bedtime']) L.setKindCalendar(k, false);
assert.equal(out(), 'ev-arzt k l s s-dusche schicht w');
L.setKindCalendar('taskRest', false);
assert.equal(out(), 'ev-arzt l s s-dusche schicht w', 'andere Aufgaben getrennt von wichtigen');
S.put('tasks', 'klein', { important: true }); assert.match(out(), /\bk\b/, 'wird sie wichtig, kommt sie dazu'); S.put('tasks', 'klein', { important: false });

// Einzeln, in beide Richtungen
L.setItemCalendar('routine', 'sport', false);
assert.equal(out(), 'ev-arzt l schicht w', 'ohne die Gewohnheit auch kein Duschen');
L.setKindCalendar('routine', false); assert.equal(out(), 'ev-arzt schicht w');
L.setItemCalendar('routine', 'sport', true); assert.equal(out(), 'ev-arzt s s-dusche schicht w', 'Gewohnheiten aus, nur Sport an');
L.setItemCalendar('event', 'arzt', false); L.setItemCalendar('task', 'klein', true); assert.equal(out(), 'k s s-dusche schicht w');
assert.doesNotMatch(planToIcs(L.getPlan(ws)), /ev-arzt|UID:l-/, 'gilt auch für die .ics-Datei');

// Wer der Grundregel entspricht, folgt ihr weiter
L.setItemCalendar('event', 'arzt', true); assert.equal(S.get('events', 'arzt').cal, null);
L.setKindCalendar('event', false); assert.doesNotMatch(out(), /arzt/); L.setKindCalendar('event', true); assert.match(out(), /arzt/);
assert.equal(JSON.stringify(L.getPlan(ws)), hash, 'am Plan selbst ändert sich nichts');

// Ältere Stände: „Aufgaben aus“ galt für alle
S.setSettings({ export: { ...S.getState().settings.export, task: false, taskRest: undefined } }); S.put('tasks', 'klein', { cal: null });
assert.doesNotMatch(out(), /\b[kw]\b/); L.setKindCalendar('task', true); assert.match(out(), /\bw\b/); assert.doesNotMatch(out(), /\bk\b/);

// Ändern eines Termins und „Als Termin führen“ behalten die Auswahl
L.saveEvent('arzt', { title: 'Arzt', date: d, start: '12:00', end: '13:00', buffer: 0, repeat: null, cal: false }); assert.equal(S.get('events', 'arzt').cal, false);
S.put('routines', 'essen', { id: 'essen', name: 'Essen', active: true, placement: 'fixed', time: '18:00', minDur: 30, every: 1, days: [], cal: false });
L.habitToEvent(S.get('routines', 'essen')); assert.equal(S.list('events').find((e) => e.title === 'Essen').cal, false);
// Während der Übertragung umgeschaltet: Die Änderung kommt im nächsten Durchgang an
{
  S.put('plans', ws, { blocks: JSON.parse(hash).blocks }); // liegt der Tag noch vor uns, wurde er oben neu geplant
  mem['rhythmus.googleLinked'] = '1'; mem['rhythmus.token'] = JSON.stringify({ access: 'x', exp: Date.now() + 9e6 });
  globalThis.addEventListener ||= () => {}; globalThis.location ||= { origin: 'https://x', pathname: '/', hash: '', search: '' };
  const G = await import('../js/google.js'), cal = new Map(); let during = null;
  const json = (o) => ({ ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => structuredClone(o), text: async () => JSON.stringify(o) });
  globalThis.fetch = async (url, o = {}) => {
    const id = String(url).match(/events\/([^/?]+)$/)?.[1];
    if (o.method === 'POST' || o.method === 'PUT') { const e = JSON.parse(o.body); cal.set(id || e.id, { ...e, id: id || e.id }); during?.(); during = null; return json(e); }
    if (o.method === 'DELETE') { cal.delete(id); return json({}); }
    return json(/events/.test(url) ? { items: [...cal.values()].filter((e) => String(url).includes(e.extendedProperties.private.week)) } : { id: 'cal' });
  };
  S.setSettings({ calendarId: 'cal', autoCalendar: true }); L.setItemCalendar('routine', 'lesen', true);
  const has = () => [...cal.values()].some((e) => /^l$/.test(e.extendedProperties.private.blockId));
  const round = () => new Promise((ok) => { const t = setTimeout(() => ok(false), 4000); G.scheduleCalendarSync(ws, () => { clearTimeout(t); ok(true); }, 0); });
  during = () => L.setItemCalendar('routine', 'lesen', false);
  assert.ok(await round()); await new Promise((r) => setTimeout(r, 50));
  assert.ok(await round(), 'die Woche gilt noch nicht als übertragen'); assert.equal(has(), false, 'abgewählt heißt auch: aus dem Kalender entfernt');
}
console.log('✓ Kalender-Auswahl: alle Prüfungen bestanden');
process.exit(0);
