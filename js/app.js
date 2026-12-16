import { subscribe, getState, put } from './store.js';
import { weekStart, today as todayIso, setTimeFormat } from './time.js';
import './timefield.js';
import { importSheet } from './views/import.js';
import { icon, toast } from './ui.js';
import * as google from './google.js';
import * as today from './views/today.js';
import * as week from './views/week.js';
import * as habits from './views/habits.js';
import * as tasks from './views/tasks.js';
import * as review from './views/review.js';
import * as settings from './views/settings.js';

const ROUTES = {
  heute: { view: today, label: 'Heute', icon: 'today' },
  woche: { view: week, label: 'Woche', icon: 'week' },
  gewohnheiten: { view: habits, label: 'Gewohnheiten', icon: 'habits' },
  aufgaben: { view: tasks, label: 'Aufgaben', icon: 'tasks' },
  rueckblick: { view: review, label: 'Rückblick', icon: 'review' },
  einstellungen: { view: settings, label: 'Einstellungen', icon: 'settings', hiddenInTabs: true },
};

const main = document.getElementById('view');

// Zurück von der Google-Anmeldung (Handy)? Zuerst auswerten, bevor der Router die Adresse liest.
const oauth = google.handleRedirect();
let current = 'heute';

function route() {
  const name = location.hash.replace(/^#\/?/, '') || 'heute';
  return ROUTES[name] ? name : 'heute';
}

function navHtml(kind) {
  return Object.entries(ROUTES)
    .filter(([, r]) => kind === 'side' || !r.hiddenInTabs)
    .map(([k, r]) => `<a href="#/${k}" class="${k === current ? 'on' : ''}" ${k === current ? 'aria-current="page"' : ''}>${icon(r.icon, 22)}<span>${r.label}</span></a>`).join('');
}

function syncBadge() {
  const s = google.getStatus();
  if (!google.isConfigured() || (!google.isLinked() && !google.hasToken())) return '';
  const cls = google.hasToken() ? (s.state === 'syncing' ? 'syncing' : s.state === 'error' ? 'err' : 'ok') : 'stale';
  const title = cls === 'ok' ? 'Synchronisiert' : cls === 'syncing' ? 'Synchronisiere…' : cls === 'err' ? 'Sync-Fehler' : 'Tippen zum Synchronisieren';
  return `<button class="sync-badge ${cls}" data-global="sync" title="${title}" aria-label="${title}">${icon(cls === 'syncing' ? 'sync' : 'cloud', 18)}</button>`;
}

function renderChrome() {
  document.getElementById('side-nav').innerHTML = navHtml('side');
  document.getElementById('tabbar').innerHTML = navHtml('tabs');
  const sb = syncBadge();
  document.getElementById('top-actions').innerHTML = `${sb}<a href="#/einstellungen" class="icon-btn ${current === 'einstellungen' ? 'on' : ''}" aria-label="Einstellungen">${icon('settings', 20)}</a>`;
  document.getElementById('side-sync').innerHTML = sb;
}

function applyTheme() {
  const t = getState().settings.theme;
  setTimeFormat(getState().settings.timeFormat);
  document.documentElement.dataset.tf = getState().settings.timeFormat;
  const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#141716' : '#F6F4EF');
}

export function render() {
  const y = window.scrollY;
  const same = route() === current;
  current = route();
  applyTheme();
  renderChrome();
  main.innerHTML = ROUTES[current].view.render();
  main.dataset.view = current;
  if (same) window.scrollTo(0, y); else window.scrollTo(0, 0);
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
    if (type !== 'input') render();
  };
}

async function globalAction(a) {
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
    if (Math.abs(w - lastW) > 40 || (w >= 960 && Math.abs(h - lastH) > 40 && !main.contains(document.activeElement))) { lastW = w; lastH = h; render(); }
  }, 200);
});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

// Geänderte Wochenpläne automatisch in den Google-Kalender übertragen
function kickCalendar(delay) {
  google.scheduleCalendarSync(weekStart(todayIso()), (weeks) => {
    const now = Date.now();
    for (const w of weeks) put('plans', w, { exportedAt: now });
  }, delay);
}

subscribe((reason) => {
  // Sheets offen? Hintergrund trotzdem aktualisieren – Fokus im Sheet bleibt erhalten.
  render();
  if (reason !== 'sync' && reason !== 'meta') google.scheduleSync();
  if (reason === 'plans' || reason === 'settings' || reason === 'routines' || reason === 'sync' || reason === 'import') kickCalendar();
});
window.addEventListener('rhythmus:refresh', () => { render(); kickCalendar(1500); });
google.onStatus(() => renderChrome());

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    render(); // Datum/Uhrzeit aktualisieren
    if (google.hasToken()) google.syncNow();
    kickCalendar(1500);
  }
});
// Jede Minute die "Jetzt"-Markierung aktualisieren (nicht, wenn gerade getippt wird)
setInterval(() => {
  if (document.visibilityState === 'visible' && !document.querySelector('dialog[open]') && !main.contains(document.activeElement)) render();
}, 60_000);

render();
if (oauth) toast(oauth.ok ? 'Mit Google verbunden ✓' : oauth.error);
if (google.hasToken()) google.syncNow();
kickCalendar(3000);

// Bild über "Teilen" an die installierte App geschickt (Android): Import öffnen
async function sharedImage() {
  const params = new URLSearchParams(location.search);
  if (!params.has('share')) return;
  history.replaceState(null, '', location.pathname + '#/woche');
  render();
  try {
    const c = await caches.open('rhythmus-share');
    const res = await c.match('shared-image');
    if (!res) { toast('Kein Bild angekommen – bitte nochmal teilen.'); return; }
    const blob = await res.blob();
    await c.delete('shared-image');
    importSheet(blob, (w) => { location.hash = '#/woche'; week.setWeek(w); render(); });
  } catch (e) { console.warn(e); }
}
sharedImage();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  // Neue Version installiert? Einmal neu laden, damit sie sofort gilt.
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !reloaded && !document.querySelector('dialog[open]')) { reloaded = true; location.reload(); }
  });
  navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('Service Worker', e));
}
