import { subscribe, getState, setExported } from './store.js';
import { weekStart, today as todayIso, setTimeFormat, addDays, parseIso, asOf } from './time.js';
import './timefield.js';
import './datefield.js';
import { importSheet } from './views/import.js';
import { icon, toast, confirmSheet } from './ui.js';
import * as google from './google.js';
import { BETA, PREFIX, MAIN_DATA } from './env.js';
import * as today from './views/today.js';
import * as week from './views/week.js';
import * as habits from './views/habits.js';
import * as tasks from './views/tasks.js';
import * as review from './views/review.js';
import * as settings from './views/settings.js';
import * as spiel from './views/spiel.js';
import './pixelsky.js'; // der Himmel auf „Heute“ als Pixelbild
import { gameOn } from './spiel.js';
import { initTimer, openTimer, timerRunning } from './views/timer.js';
import { complete } from './views/common.js';
import { renderQuickAdd, quickAddOpen } from './views/quickadd.js';
import { getPlan, tidyTasks, wakeOn } from './logic.js';

const ROUTES = {
  heute: { view: today, label: 'Heute', icon: 'today' },
  woche: { view: week, label: 'Woche', icon: 'week' },
  gewohnheiten: { view: habits, label: 'Gewohnheiten', icon: 'habits' },
  aufgaben: { view: tasks, label: 'Aufgaben', icon: 'tasks' },
  rueckblick: { view: review, label: 'Rückblick', icon: 'review' },
  ...(BETA ? { spiel: { view: spiel, label: 'Spiel', icon: 'isle' } } : {}), // nur zum Ausprobieren
  einstellungen: { view: settings, label: 'Einstellungen', icon: 'settings', hiddenInTabs: true },
};

const main = document.getElementById('view');

// Zurück von der Google-Anmeldung (Handy)? Zuerst auswerten, bevor der Router die Adresse liest.
const oauth = google.handleRedirect();
let current = 'heute';

function route() {
  const name = location.hash.replace(/^#\/?/, '') || 'heute';
  return ROUTES[name] && (name !== 'spiel' || gameOn()) ? name : 'heute';
}

function navHtml(kind, current) {
  return Object.entries(ROUTES)
    .filter(([k, r]) => (kind === 'side' || !r.hiddenInTabs) && (k !== 'spiel' || gameOn()))
    .map(([k, r]) => `<a href="#/${k}" class="${k === current ? 'on' : ''}" ${k === current ? 'aria-current="page"' : ''}>${icon(r.icon, 22)}<span>${r.label}</span></a>`).join('');
}

function syncBadge() {
  const s = google.getStatus();
  if (!google.isConfigured() || (!google.isLinked() && !google.hasToken())) return '';
  // Abgelaufen, aber gleich von selbst erneuert: kein Grund zu tippen
  const cls = s.state === 'syncing' || (!google.hasToken() && google.renewable()) ? 'syncing' : !google.hasToken() ? 'stale' : s.state === 'error' ? 'err' : 'ok';
  const title = cls === 'ok' ? 'Synchronisiert' : cls === 'syncing' ? 'Synchronisiere…' : cls === 'err' ? 'Sync-Fehler' : 'Tippen zum Synchronisieren';
  return `<button class="sync-badge ${cls}" data-global="sync" title="${title}" aria-label="${title}">${icon(cls === 'syncing' ? 'sync' : 'cloud', 18)}</button>`;
}

/** Rahmen um die Ansicht: { Element: HTML } */
function frameHtml(at) {
  const sb = syncBadge();
  return {
    'side-nav': navHtml('side', at), tabbar: navHtml('tabs', at), 'side-sync': sb,
    'top-actions': `${sb}<a href="#/einstellungen" class="icon-btn ${at === 'einstellungen' ? 'on' : ''}" aria-label="Einstellungen">${icon('settings', 20)}</a>`,
  };
}
function renderChrome() {
  for (const [id, html] of Object.entries(frameHtml(current))) document.getElementById(id).innerHTML = html;
}

// ---------- Letzter Stand fürs nächste Öffnen ----------
// js/shot.js zeigt ihn sofort, noch bevor die App geladen ist. Gezeichnet wird auf Vorrat: heute und morgen früh.
const SHOT = `${PREFIX}shot`;
let newVersion = false; // der Vorrat gehört zur alten Fassung
function keepShot() {
  if (newVersion) return;
  try {
    const d = todayIso(), next = addDays(d, 1), wake = wakeOn(next) ?? 7 * 60;
    const days = { [d]: today.render(), [next]: asOf(parseIso(next).getTime() + wake * 60_000, () => today.render()) };
    localStorage.setItem(SHOT, JSON.stringify({ w: innerWidth, frame: frameHtml('heute'), days }));
  } catch { localStorage.removeItem(SHOT); }
}

function applyTheme() {
  const t = getState().settings.theme;
  setTimeFormat(getState().settings.timeFormat);
  document.documentElement.dataset.tf = getState().settings.timeFormat;
  const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#111918' : '#EBF3EF');
}

/** Seitlich scrollendes Wochenraster so stellen, dass der heutige Tag in der Mitte steht */
function centerToday(g) {
  const col = g.querySelector('.g-col.today');
  if (!col || g.scrollWidth <= g.clientWidth) return;
  const a = g.getBoundingClientRect(), b = col.getBoundingClientRect();
  g.scrollLeft += b.left + b.width / 2 - (a.left + a.width / 2);
}

/** Woran ein Element nach dem Neuzeichnen wiedererkannt wird */
const KEYS = ['name', 'data-act', 'data-id', 'data-date', 'data-val'];
const keyOf = (el) => KEYS.map((a) => el.getAttribute(a)).join('|');

/** Ansicht neu zeichnen. Fokus, Aufgeklapptes und Scrollstand bleiben dabei erhalten. */
function render() {
  queued = false;
  const same = route() === current;
  const y = same ? window.scrollY : 0;
  const x = same ? main.querySelector('.g-scroll')?.scrollLeft : undefined;
  const gws = same ? main.querySelector('.week-grid')?.dataset.ws : undefined;
  const open = same ? new Map([...main.querySelectorAll('details[data-keep]')].map((d) => [d.dataset.keep, d.open])) : new Map();
  // Angefangene Eingaben in einem Formular der Ansicht gehen beim Neuzeichnen nicht verloren
  const form = same && main.querySelector('form[data-keep]:not([data-done])');
  const typed = form ? [...form.querySelectorAll('[name]')].map((el) => [el.name, el.type === 'checkbox' ? el.checked : el.value]) : [];
  const focus = same && main.contains(document.activeElement) && document.activeElement.closest('[name], [data-act]');
  current = route();
  applyTheme();
  renderChrome();
  renderQuickAdd();
  main.innerHTML = ROUTES[current].view.render();
  main.dataset.view = current;
  for (const d of main.querySelectorAll('details[data-keep]')) if (open.has(d.dataset.keep)) d.open = open.get(d.dataset.keep);
  for (const [name, v] of typed) {
    const el = main.querySelector(`form[data-keep] [name="${name}"]`);
    if (el) el[el.type === 'checkbox' ? 'checked' : 'value'] = v;
  }
  // Raster: Beim Neuzeichnen derselben Woche bleibt die Stelle, sonst steht heute in der Mitte
  const g = main.querySelector('.g-scroll');
  if (g) { if (x != null && gws === main.querySelector('.week-grid').dataset.ws) g.scrollLeft = x; else centerToday(g); }
  if (focus) [...main.querySelectorAll(focus.localName)].find((el) => keyOf(el) === keyOf(focus))?.focus({ preventScroll: true });
  window.scrollTo(0, y);
}

const typing = () => main.contains(document.activeElement) && (document.activeElement.matches('textarea, select, input:not([type=checkbox])') || !!document.activeElement.closest('date-field'));

// Mehrere Änderungen hintereinander ergeben ein einziges Neuzeichnen. Tippt gerade jemand in ein Feld
// der Ansicht, wartet es, bis das Feld verlassen ist – sonst wäre der angefangene Text weg.
let queued = false;
let waits = false; // wartet schon darauf, dass das Feld verlassen wird
function refresh() {
  if (queued) return;
  queued = true;
  setTimeout(() => {
    if (!queued) return;
    queued = false;
    if (document.body.classList.contains('is-dragging')) setTimeout(refresh, 400); // Block wird gerade gezogen
    else if (!typing()) render();
    else if (!waits) {
      waits = true;
      main.addEventListener('focusout', () => { waits = false; setTimeout(refresh, 250); }, { once: true });
    }
  });
}

// ---------- Event-Delegation ----------

function dispatch(type) {
  return async (e) => {
    const g = e.target.closest('[data-global]');
    if (type === 'click' && g) { globalAction(g.dataset.global); return; }
    const el = e.target.closest('[data-act]');
    if (!el || !main.contains(el)) return;
    const fn = ROUTES[current].view.handlers?.[type]?.[el.dataset.act];
    if (!fn) return;
    if (type === 'submit') e.preventDefault();
    await fn(el, e);
    render();
  };
}

async function globalAction(a) {
  if (a === 'timer') openTimer();
  if (a === 'sync') {
    try {
      if (!google.hasToken()) await google.connect();
      if (await google.syncNow()) toast('Synchronisiert ✓');
      kickCalendar(500);
    } catch (err) { toast(err.message); }
  }
}

document.addEventListener('click', dispatch('click'));
main.addEventListener('change', dispatch('change'));
main.addEventListener('submit', dispatch('submit'));
// Beim Tippen nur sichern, nicht neu zeichnen
main.addEventListener('input', (e) => { const el = e.target.closest('[data-act]'); ROUTES[current].view.handlers?.input?.[el?.dataset.act]?.(el, e); });
main.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role=button]')) { e.preventDefault(); e.target.click(); }
});

window.addEventListener('hashchange', render);
let resizeT = null;
let lastW = window.innerWidth, lastH = window.innerHeight;
window.addEventListener('resize', () => {
  clearTimeout(resizeT);
  resizeT = setTimeout(() => { 
    const w = window.innerWidth, h = window.innerHeight;
    // Höhe zählt nur am PC – auf dem Handy ändert sie sich mit Adressleiste und Tastatur
    if (Math.abs(w - lastW) > 40 || (w >= 960 && Math.abs(h - lastH) > 40)) { lastW = w; lastH = h; refresh(); }
  }, 200);
});
week.isWide.addEventListener('change', refresh);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

// Geänderte Wochenpläne automatisch in den Google-Kalender übertragen
function kickCalendar(delay) {
  google.scheduleCalendarSync(weekStart(todayIso()), setExported, delay);
}

subscribe((reason) => {
  if (reason === 'sync' || reason === 'import') tidyTasks(); // zwei Geräte haben dieselbe Aufgabe eingeplant
  refresh(); // auch bei offenem Sheet: Der Hintergrund stimmt dann schon
  if (!['sync', 'meta'].includes(reason)) google.scheduleSync();
  if (['plans', 'settings', 'routines', 'tasks', 'events', 'sync', 'import'].includes(reason)) kickCalendar();
});
window.addEventListener('rhythmus:refresh', () => { refresh(); kickCalendar(1500); });
window.addEventListener('rhythmus:full', () => toast('Der Speicher dieses Geräts ist voll. Deine letzte Änderung ist nicht gesichert.'));
google.onStatus(() => renderChrome());

// ---------- Abgleich ohne Zutun ----------
// Google gibt nur Schlüssel für eine Stunde. Erneuert wird er in einem unsichtbaren Rahmen, die App wartet nie darauf.
// Nur wenn der Browser das nicht zulässt, geht die Seite selbst kurz zu Google: wenn du die App verlässt, und nie,
// wenn gerade ein Fenster offen ist, etwas halb getippt ist oder ein Timer läuft.

const busy = () => !!document.querySelector('dialog[open]') || quickAddOpen() || typing()
  || document.body.classList.contains('is-dragging') || timerRunning() || !!location.search;

async function autoSync() {
  if (await google.renewInFrame()) kickCalendar(1500);
  if (google.hasToken()) google.syncNow();
}

/** Beim Verlassen der App: abgelaufene Anmeldung im Hintergrund erneuern, falls es im Rahmen nicht geht */
async function renewInBackground() {
  if (!google.frameBlocked() || !google.renewDue() || busy()) return;
  await google.renewSilently(() => document.visibilityState === 'hidden' && !busy(),
    () => ({ y: Math.round(scrollY), week: week.shownWeek() }));
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { keepShot(); renewInBackground(); return; }
  refresh(); // Datum/Uhrzeit aktualisieren
  registration?.update().catch(() => {});
  autoSync();
  kickCalendar(1500);
});
// Jede Minute die "Jetzt"-Markierung aktualisieren, Liegengebliebenes abgleichen und die Anmeldung vor dem Ablauf erneuern
setInterval(() => {
  if (document.visibilityState !== 'visible' || document.querySelector('dialog[open]')) return;
  refresh();
  if (google.syncPending() || google.renewable()) autoSync();
}, 60_000);
window.addEventListener('online', () => { if (google.syncPending() || google.renewable()) { autoSync(); kickCalendar(1500); } });

// Beta: deutlich gekennzeichnet, mit einem Knopf, um die Daten der Hauptversion neu zu holen
if (BETA) {
  document.title = 'Rhythmicca Beta';
  const bar = document.createElement('div');
  bar.className = 'beta-bar';
  bar.innerHTML = `<span><b>Beta</b> zum Ausprobieren · deine echten Daten bleiben unberührt</span>
    <button type="button" class="beta-copy">Daten neu holen</button><a href="../">Zur App</a>`;
  bar.querySelector('.beta-copy').addEventListener('click', async () => {
    if (!(await confirmSheet('Daten neu holen?', 'Die Beta übernimmt noch einmal den Stand der Hauptversion. Was du nur in der Beta geändert hast, wird dabei ersetzt.', 'Neu holen', true))) return;
    const main = localStorage.getItem(MAIN_DATA);
    if (main) localStorage.setItem(`${PREFIX}v1`, main);
    location.reload();
  });
  document.body.prepend(bar);
}

// Start: Zuerst wird gezeichnet. Alles, was das Netz braucht, kommt danach.
tidyTasks();
if (oauth?.silent && oauth.context?.week) week.setWeek(oauth.context.week);
render();
if (oauth?.silent) {
  document.documentElement.classList.add('settled'); // ganz aufgebaut, sonst ist die Seite noch zu kurz
  window.scrollTo(0, oauth.context?.y || 0);
}
initTimer((t) => complete(getPlan(weekStart(t.date)), t));
if (oauth && !oauth.silent) toast(oauth.ok ? 'Mit Google verbunden ✓' : oauth.error);
document.documentElement.classList.add('booted');
requestAnimationFrame(() => setTimeout(() => document.documentElement.classList.add('settled'), 60)); // jetzt auch alles weiter unten
setTimeout(() => { kickCalendar(3000); autoSync(); }, 300);
setTimeout(keepShot, 4000); // falls die App gleich wieder beendet wird
setTimeout(noteStart, 1500);

/** Wie schnell war das erste Bild da? Die letzten zehn Starts, nur auf diesem Gerät (Fußzeile der Einstellungen) */
function noteStart() {
  const t = performance.getEntriesByName('first-contentful-paint')[0]?.startTime;
  if (!t || performance.getEntriesByType('visibility-state').some((e) => e.name === 'hidden')) return; // im Hintergrund zählt nicht
  try {
    const all = JSON.parse(localStorage.getItem(`${PREFIX}starts`) || '[]');
    localStorage.setItem(`${PREFIX}starts`, JSON.stringify([...all, Math.round(t)].slice(-10)));
  } catch { /* egal */ }
}

// Bild über "Teilen" an die installierte App geschickt (Android): Import öffnen
async function sharedImage() {
  const params = new URLSearchParams(location.search);
  if (!params.has('share')) return;
  history.replaceState(null, '', location.pathname + '#/woche');
  render();
  try {
    const c = await caches.open(BETA ? 'beta-rhythmus-share' : 'rhythmus-share');
    const res = await c.match('shared-image');
    if (!res) { toast('Kein Bild angekommen – bitte nochmal teilen.'); return; }
    const blob = await res.blob();
    await c.delete('shared-image');
    importSheet(blob, (w) => { location.hash = '#/woche'; week.setWeek(w); render(); });
  } catch (e) { console.warn(e); }
}
sharedImage();

// ---------- Offline & Updates ----------
// Die App startet aus dem Speicher des Geräts (sw.js). Gibt es eine neue Version, lädt der Browser sie im
// Hintergrund. Neu gestartet wird erst, wenn die App nicht zu sehen ist – nie vor deinen Augen und nie
// mitten in einer Eingabe. Sonst kommt die neue Version beim nächsten Öffnen.
let registration = null;
let waiting = false;
function updateApp() {
  if (!waiting || document.visibilityState !== 'hidden' || document.querySelector('dialog[open]') || typing()) return;
  location.reload();
}
document.addEventListener('visibilitychange', updateApp);
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  if (location.hostname === 'localhost') { // beim Entwickeln immer die Dateien von der Platte
    navigator.serviceWorker.getRegistrations().then((all) => all.forEach((r) => r.unregister()));
  } else {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) { waiting = newVersion = true; localStorage.removeItem(SHOT); updateApp(); } });
    navigator.serviceWorker.register('./sw.js').then((r) => { registration = r; }).catch((e) => console.warn('Service Worker', e));
  }
}
