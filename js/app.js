import { subscribe, getState } from './store.js';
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
let lastW = window.innerWidth;
window.addEventListener('resize', () => {
  clearTimeout(resizeT);
  resizeT = setTimeout(() => { if (Math.abs(window.innerWidth - lastW) > 40) { lastW = window.innerWidth; render(); } }, 200);
});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

subscribe((reason) => {
  // Sheets offen? Hintergrund trotzdem aktualisieren – Fokus im Sheet bleibt erhalten.
  render();
  if (reason !== 'sync' && reason !== 'meta') google.scheduleSync();
});
google.onStatus(() => renderChrome());

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    render(); // Datum/Uhrzeit aktualisieren
    if (google.hasToken()) google.syncNow();
  }
});
// Jede Minute die "Jetzt"-Markierung aktualisieren (nicht, wenn gerade getippt wird)
setInterval(() => {
  if (document.visibilityState === 'visible' && !document.querySelector('dialog[open]') && !main.contains(document.activeElement)) render();
}, 60_000);

render();
if (google.hasToken()) google.syncNow();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  // Neue Version installiert? Einmal neu laden, damit sie sofort gilt.
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !reloaded && !document.querySelector('dialog[open]')) { reloaded = true; location.reload(); }
  });
  navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('Service Worker', e));
}
