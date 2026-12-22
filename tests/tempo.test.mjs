// Fünf Jahre Daten: „Heute“ und der Start dürfen nicht für jede erledigte Aufgabe alle Wochenpläne durchgehen.
// Gezählt wird, wie oft die Pläne durchgesehen werden. Das hängt nicht davon ab, wie schnell der Rechner ist.
// node tests/tempo.test.mjs
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.HTMLElement ||= class {};
globalThis.customElements ||= { define() {}, get() {} };
globalThis.window ||= { addEventListener() {}, dispatchEvent() {} };
globalThis.matchMedia ||= () => ({ matches: false, addEventListener() {} });
globalThis.document ||= { addEventListener() {}, documentElement: { dataset: {} }, querySelector: () => null, querySelectorAll: () => [], visibilityState: 'visible' };
const S = await import('../js/store.js'), L = await import('../js/logic.js'), T = await import('../js/time.js');
const { taskBoard } = await import('../js/views/tasks.js');

const st = S.getState(), t = T.today(), ws = T.weekStart(t);
S.put('tasks', 'offen', { id: 'offen', title: 'Noch offen', dur: 30, important: true, due: T.addDays(t, 10), done: false, createdAt: 1 });
L.generatePlan(ws); L.generatePlan(T.addDays(ws, 7));
const plan = L.getPlan(ws);
for (let w = 1; w <= 260; w++) {
  const a = T.addDays(ws, -7 * w);
  st.plans[a] = { ...plan, weekStart: a, blocks: plan.blocks.map((b) => ({ ...b, date: T.addDays(b.date, -7 * w) })) };
  for (let i = 0; i < 4; i++) st.tasks[`w${w}-${i}`] = { id: `w${w}-${i}`, title: `Alt ${w}`, dur: 30, done: true, doneAt: T.parseIso(a).getTime() + 12 * 36e5, createdAt: 1 };
}
S.put('tasks', 'eben', { id: 'eben', title: 'Eben geschafft', dur: 30, done: true, doneAt: Date.now(), createdAt: 2 });

let looks = 0;
st.plans = new Proxy(st.plans, { ownKeys: (o) => { looks++; return Reflect.ownKeys(o); } });
const count = (fn) => { looks = 0; const r = fn(); return [looks, r]; };
const [board, html] = count(taskBoard);
assert.ok(board <= 5, `Aufgabentafel: ${board} Durchgänge`);
assert.ok(html.includes('Noch offen') && html.includes('Eben geschafft') && !html.includes('Alt '), 'offene und heute erledigte Aufgaben, keine alten');
const [tidy] = count(() => L.tidyTasks());
assert.ok(tidy <= 5, `Aufräumen beim Start: ${tidy} Durchgänge`);
const [gen] = count(() => L.generatePlan(ws));
assert.ok(gen <= 20, `Woche planen: ${gen} Durchgänge`);
console.log(`✓ Tempo mit fünf Jahren Daten: Tafel ${board}, Start ${tidy}, Planen ${gen} Durchgänge`);
process.exit(0);
