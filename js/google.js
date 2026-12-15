// Google-Anbindung: Anmeldung (Google Identity Services), Sync über einen versteckten
// App-Ordner in Google Drive und Export in einen eigenen Google-Kalender "Rhythmus".

import { GOOGLE_CLIENT_ID, GOOGLE_SCOPES } from '../config.js';
import { getState, absorb, snapshot, setSettings } from './store.js';
import { toRfc3339, addDays } from './time.js';

const TOKEN_KEY = 'rhythmus.token';
const LINKED_KEY = 'rhythmus.googleLinked';
const FILE_NAME = 'rhythmus-data.json';

let token = null;
try { token = JSON.parse(localStorage.getItem(TOKEN_KEY) || 'null'); } catch { token = null; }

const status = { state: 'off', last: null, message: '' };
const listeners = new Set();
export function onStatus(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function setStatus(patch) { Object.assign(status, patch); listeners.forEach((f) => f(status)); }
export function getStatus() { return status; }

export function isConfigured() { return !!GOOGLE_CLIENT_ID; }
export function isLinked() { return localStorage.getItem(LINKED_KEY) === '1'; }
export function hasToken() { return !!token && token.exp > Date.now() + 60_000; }

function loadGis() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Google-Anmeldung konnte nicht geladen werden (offline?)'));
    document.head.appendChild(s);
  });
}

/** Anmelden bzw. Zugriff erneuern. Muss durch einen Klick ausgelöst werden. */
export async function connect() {
  if (!isConfigured()) throw new Error('Noch keine Google-Client-ID in config.js eingetragen.');
  await loadGis();
  return new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: GOOGLE_SCOPES,
      callback: (r) => {
        if (r.error) { reject(new Error(r.error_description || r.error)); return; }
        if (!window.google.accounts.oauth2.hasGrantedAllScopes(r, ...GOOGLE_SCOPES.split(' '))) {
          reject(new Error('Bitte beide Berechtigungen (Drive-App-Ordner und Kalender) erlauben.'));
          return;
        }
        token = { access: r.access_token, exp: Date.now() + (r.expires_in || 3600) * 1000 };
        localStorage.setItem(TOKEN_KEY, JSON.stringify(token));
        localStorage.setItem(LINKED_KEY, '1');
        setStatus({ state: 'ok', message: '' });
        resolve(token);
      },
      error_callback: (e) => reject(new Error(e?.message || 'Anmeldung abgebrochen')),
    });
    client.requestAccessToken({ prompt: isLinked() ? '' : 'consent' });
  });
}

export function disconnect() {
  if (token && window.google?.accounts?.oauth2) window.google.accounts.oauth2.revoke(token.access, () => {});
  token = null;
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(LINKED_KEY);
  setStatus({ state: 'off', message: '' });
}

async function api(url, opts = {}) {
  if (!hasToken()) {
    setStatus({ state: 'needsLogin', message: 'Anmeldung abgelaufen' });
    throw new Error('needsLogin');
  }
  const res = await fetch(url, {
    ...opts,
    headers: { Authorization: `Bearer ${token.access}`, ...(opts.headers || {}) },
  });
  if (res.status === 401) {
    token = null; localStorage.removeItem(TOKEN_KEY);
    setStatus({ state: 'needsLogin', message: 'Anmeldung abgelaufen' });
    throw new Error('needsLogin');
  }
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    const err = new Error(`Google meldet Fehler ${res.status}`);
    err.status = res.status; err.body = txt;
    throw err;
  }
  if (res.status === 204) return null;
  const ct = res.headers.get('content-type') || '';
  return ct.includes('json') ? res.json() : res.text();
}

// ---------- Drive-Sync ----------

let fileId = null;

async function findFile() {
  if (fileId) return fileId;
  const q = encodeURIComponent(`name='${FILE_NAME}'`);
  const r = await api(`https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id,modifiedTime)`);
  fileId = r.files?.[0]?.id || null;
  return fileId;
}

async function pull() {
  const id = await findFile();
  if (!id) return null;
  const txt = await api(`https://www.googleapis.com/drive/v3/files/${id}?alt=media`);
  return typeof txt === 'string' ? JSON.parse(txt) : txt;
}

async function push(data) {
  const body = JSON.stringify(data);
  const id = await findFile();
  if (id) {
    await api(`https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=media`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body,
    });
    return;
  }
  const boundary = 'rhythmus' + Math.random().toString(36).slice(2);
  const multipart =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
    JSON.stringify({ name: FILE_NAME, parents: ['appDataFolder'] }) +
    `\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${boundary}--`;
  const r = await api('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
    method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body: multipart,
  });
  fileId = r.id;
}

let syncing = null;
export function syncNow() {
  if (!hasToken()) {
    if (isLinked()) setStatus({ state: 'needsLogin', message: 'Zum Synchronisieren kurz anmelden' });
    return Promise.resolve(false);
  }
  if (syncing) return syncing;
  setStatus({ state: 'syncing' });
  syncing = (async () => {
    try {
      const remote = await pull();
      if (remote) absorb(remote);
      await push(snapshot());
      setStatus({ state: 'ok', last: Date.now(), message: '' });
      return true;
    } catch (e) {
      if (e.message !== 'needsLogin') setStatus({ state: 'error', message: e.message });
      return false;
    } finally {
      syncing = null;
    }
  })();
  return syncing;
}

let debounce = null;
export function scheduleSync() {
  if (!hasToken()) return;
  clearTimeout(debounce);
  debounce = setTimeout(syncNow, 2500);
}

// ---------- Kalender ----------

const CAL = 'https://www.googleapis.com/calendar/v3';

const COLOR_IDS = { sage: '2', sand: '5', dusk: '9', rose: '4', sky: '7', clay: '6' };

async function ensureCalendar() {
  const id = getState().settings.calendarId;
  if (id) {
    try { await api(`${CAL}/calendars/${encodeURIComponent(id)}`); return id; }
    catch (e) { if (e.message === 'needsLogin') throw e; /* gelöscht? neu anlegen */ }
  }
  const cal = await api(`${CAL}/calendars`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      summary: 'Rhythmus',
      description: 'Wochenplan aus der Rhythmus-App. Wird bei jedem Übernehmen neu geschrieben.',
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    }),
  });
  setSettings({ calendarId: cal.id });
  return cal.id;
}

function blockToEvent(b, ws) {
  const kindLabel = { prep: 'Fertigmachen', commute: 'Weg', shift: 'Arbeit', routine: 'Gewohnheit', task: 'Aufgabe', winddown: 'Abschalten' };
  let colorId = '8';
  if (b.kind === 'routine') colorId = COLOR_IDS[b.color] || '2';
  if (b.kind === 'task') colorId = b.important ? '6' : '7';
  if (b.kind === 'winddown') colorId = '1';
  const reminders = (b.kind === 'routine' || b.kind === 'task' || b.kind === 'winddown')
    ? { useDefault: false, overrides: [{ method: 'popup', minutes: b.kind === 'winddown' ? 0 : 10 }] }
    : { useDefault: false, overrides: [] };
  return {
    summary: `${b.emoji ? b.emoji + ' ' : ''}${b.title}${b.mini ? ' (Mini)' : ''}`,
    description: [b.sub, kindLabel[b.kind] ? `Rhythmus · ${kindLabel[b.kind]}` : 'Rhythmus'].filter(Boolean).join('\n'),
    start: { dateTime: toRfc3339(b.date, b.start) },
    end: { dateTime: toRfc3339(b.date, b.end) },
    colorId,
    reminders,
    transparency: b.kind === 'winddown' ? 'transparent' : 'opaque',
    extendedProperties: { private: { app: 'rhythmus', week: ws, blockId: b.id } },
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** bei Google-Ratenbegrenzung kurz warten und erneut versuchen */
async function retry(fn, tries = 4) {
  for (let i = 0; ; i++) {
    try { return await fn(); }
    catch (e) {
      if (i >= tries - 1 || !(e.status === 403 || e.status === 429 || e.status >= 500)) throw e;
      await sleep(600 * 2 ** i + Math.random() * 300);
    }
  }
}

async function pool(items, n, fn) {
  let i = 0;
  const run = async () => { while (i < items.length) { const k = i++; await retry(() => fn(items[k], k)); } };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, run));
}

/** Schreibt den Wochenplan in den Kalender "Rhythmus" (alte Einträge dieser Woche werden ersetzt). */
export async function exportWeek(plan, onProgress = () => {}) {
  const s = getState().settings;
  const calId = await ensureCalendar();
  const ws = plan.weekStart;

  // alte Einträge dieser Woche finden
  const old = [];
  let pageToken = '';
  do {
    const url = `${CAL}/calendars/${encodeURIComponent(calId)}/events?maxResults=250&privateExtendedProperty=${encodeURIComponent('week=' + ws)}` +
      `&timeMin=${encodeURIComponent(toRfc3339(addDays(ws, -2), 0))}&timeMax=${encodeURIComponent(toRfc3339(addDays(ws, 9), 0))}` +
      (pageToken ? `&pageToken=${pageToken}` : '');
    const r = await api(url);
    old.push(...(r.items || []));
    pageToken = r.nextPageToken || '';
  } while (pageToken);

  const ex = s.export;
  const events = [];
  for (const b of plan.blocks) {
    if (b.kind === 'sleep') {
      if (ex.bedtime) {
        events.push(blockToEvent({ ...b, kind: 'bedtime', title: 'Schlafenszeit', end: b.start + 15, emoji: '🌙' }, ws));
      }
      continue;
    }
    if (ex[b.kind]) events.push(blockToEvent(b, ws));
  }

  const total = old.length + events.length;
  let done = 0;
  const tick = () => onProgress(++done, total);
  await pool(old, 4, async (e) => {
    await api(`${CAL}/calendars/${encodeURIComponent(calId)}/events/${e.id}`, { method: 'DELETE' }).catch((err) => {
      if (err.status !== 410 && err.status !== 404) throw err;
    });
    tick();
  });
  await pool(events, 4, async (ev) => {
    await api(`${CAL}/calendars/${encodeURIComponent(calId)}/events`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(ev),
    });
    tick();
  });
  return events.length;
}
