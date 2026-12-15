// Google-Anbindung: Anmeldung (Google Identity Services), Sync über einen versteckten
// App-Ordner in Google Drive und Export in einen eigenen Google-Kalender "Rhythmika".

import { GOOGLE_CLIENT_ID, GOOGLE_SCOPES } from '../config.js';
import { getState, absorb, snapshot, setSettings, DEFAULT_SETTINGS } from './store.js';
import { APP_TO_GCAL } from './settings-defaults.js';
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

// ---------- Anmeldung per Weiterleitung (Handy / installierte App) ----------
// In einer installierten App auf Android landet das Google-Popup in einem eigenen Tab
// und kann die Anmeldung nicht zurückgeben. Dort leiten wir stattdessen ganz zu Google
// weiter; Google schickt uns mit dem Zugriffsschlüssel zurück zur App.

const STATE_KEY = 'rhythmus.oauthState';

function useRedirect() {
  return matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: minimal-ui)').matches ||
    navigator.standalone === true || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

function redirectUri() {
  return location.origin + location.pathname.replace(/index\.html$/, '');
}

function startRedirect() {
  const state = Math.random().toString(36).slice(2) + Date.now().toString(36);
  const back = location.hash && !location.hash.startsWith('#access_token') ? location.hash : '#/einstellungen';
  localStorage.setItem(STATE_KEY, JSON.stringify({ state, back, t: Date.now() }));
  const q = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri(),
    response_type: 'token',
    scope: GOOGLE_SCOPES,
    include_granted_scopes: 'true',
    state,
  });
  if (!isLinked()) q.set('prompt', 'consent');
  // kurz warten, damit gerade Geändertes sicher gespeichert ist
  setTimeout(() => location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${q}`), 120);
}

/**
 * Beim Start aufrufen: Kommt die App gerade von der Google-Anmeldung zurück?
 * Gibt { ok, error } zurück oder null, wenn nichts zu tun war.
 */
export function handleRedirect() {
  const h = location.hash;
  if (!/^#(access_token|error|state)=/.test(h) && !/[#&](access_token|error)=/.test(h)) return null;
  const p = new URLSearchParams(h.slice(1));
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(STATE_KEY) || 'null'); } catch { saved = null; }
  localStorage.removeItem(STATE_KEY);
  history.replaceState(null, '', location.pathname + location.search + (saved?.back || '#/einstellungen'));
  if (!saved || saved.state !== p.get('state')) return { ok: false, error: 'Anmeldung konnte nicht zugeordnet werden – bitte nochmal versuchen.' };
  if (p.get('error')) return { ok: false, error: p.get('error') === 'access_denied' ? 'Anmeldung abgebrochen.' : `Google meldet: ${p.get('error')}` };
  const granted = (p.get('scope') || '').split(' ');
  if (!GOOGLE_SCOPES.split(' ').every((sc) => granted.includes(sc))) {
    return { ok: false, error: 'Bitte beide Berechtigungen (Drive-App-Ordner und Kalender) erlauben.' };
  }
  token = { access: p.get('access_token'), exp: Date.now() + (Number(p.get('expires_in')) || 3600) * 1000 };
  localStorage.setItem(TOKEN_KEY, JSON.stringify(token));
  localStorage.setItem(LINKED_KEY, '1');
  setStatus({ state: 'ok', message: '' });
  return { ok: true };
}

/** Anmelden bzw. Zugriff erneuern. Muss durch einen Klick ausgelöst werden. */
export async function connect() {
  if (!isConfigured()) throw new Error('Noch keine Google-Client-ID in config.js eingetragen.');
  if (useRedirect()) {
    startRedirect();
    return new Promise(() => {}); // die Seite verlässt die App; es geht nach der Rückkehr weiter
  }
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
    const err = new Error(res.status === 403 && /rate|limit|quota/i.test(txt)
      ? 'Google bremst gerade (zu viele Einträge auf einmal). Es geht gleich automatisch weiter.'
      : `Google meldet Fehler ${res.status}`);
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

async function ensureCalendar() {
  const id = getState().settings.calendarId;
  if (id) {
    try {
      const c = await api(`${CAL}/calendars/${encodeURIComponent(id)}`);
      if (c.summary === 'Rhythmus') { // App heißt jetzt Rhythmika
        await api(`${CAL}/calendars/${encodeURIComponent(id)}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ summary: 'Rhythmika', description: 'Wochenplan aus der Rhythmika-App. Wird bei jedem Übernehmen neu geschrieben.' }) }).catch(() => {});
      }
      return id;
    }
    catch (e) { if (e.message === 'needsLogin') throw e; /* gelöscht? neu anlegen */ }
  }
  // Gibt es schon einen App-Kalender (z. B. vom anderen Gerät angelegt)? Dann den nehmen –
  // sonst entstehen zwei Kalender mit doppelten Einträgen. Bei mehreren: den zuletzt benutzten.
  try {
    const list = await api(`${CAL}/users/me/calendarList?minAccessRole=owner&maxResults=250`);
    const mine = (list.items || []).filter((c) => /^(Rhythmus|Rhythmika)$/.test(c.summary || '') && /Rhythm/.test(c.description || ''));
    if (mine.length) {
      let best = mine[0];
      if (mine.length > 1) {
        const stamps = await Promise.all(mine.map((c) => api(`${CAL}/calendars/${encodeURIComponent(c.id)}/events?maxResults=1&orderBy=updated`)
          .then((r) => Date.parse(r.updated || 0) || 0).catch(() => 0)));
        best = mine[stamps.indexOf(Math.max(...stamps))];
      }
      setSettings({ calendarId: best.id });
      return best.id;
    }
  } catch (e) { if (e.message === 'needsLogin') throw e; }
  const cal = await api(`${CAL}/calendars`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      summary: 'Rhythmika',
      description: 'Wochenplan aus der Rhythmika-App. Wird bei jedem Übernehmen neu geschrieben.',
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    }),
  });
  setSettings({ calendarId: cal.id });
  return cal.id;
}

/** Google-Farbe (colorId) für einen Block – aus den Einstellungen bzw. der Gewohnheit */
export function colorFor(b) {
  const st = getState();
  const cc = { ...DEFAULT_SETTINGS.calColors, ...(st.settings.calColors || {}) };
  let id;
  if (b.kind === 'routine') {
    const r = st.routines[b.refId];
    id = r?.gcalColor || APP_TO_GCAL[r?.color || b.color] || '2';
  } else if (b.kind === 'task') id = b.important ? cc.taskImportant : cc.task;
  else id = cc[b.kind] ?? '8';
  return id && id !== '0' ? String(id) : null;
}

function blockToEvent(b, ws) {
  const kindLabel = { prep: 'Fertigmachen', commute: 'Weg', shift: 'Arbeit', routine: 'Gewohnheit', task: 'Aufgabe', winddown: 'Abschalten', shower: 'Duschen' };
  const reminders = (b.kind === 'routine' || b.kind === 'task' || b.kind === 'winddown')
    ? { useDefault: false, overrides: [{ method: 'popup', minutes: b.kind === 'winddown' ? 0 : 10 }] }
    : { useDefault: false, overrides: [] };
  const ev = {
    summary: `${b.emoji ? b.emoji + ' ' : ''}${b.title}${b.mini ? ' (Mini)' : ''}`,
    description: [b.sub, kindLabel[b.kind] ? `Rhythmika · ${kindLabel[b.kind]}` : 'Rhythmika'].filter(Boolean).join('\n'),
    start: { dateTime: toRfc3339(b.date, b.start) },
    end: { dateTime: toRfc3339(b.date, b.end) },
    reminders,
    transparency: b.kind === 'winddown' ? 'transparent' : 'opaque',
  };
  const colorId = colorFor(b);
  if (colorId) ev.colorId = colorId;
  // Fingerabdruck: Nur geänderte Termine werden neu geschrieben
  const sig = hash(JSON.stringify(ev));
  ev.extendedProperties = { private: { app: 'rhythmus', week: ws, blockId: b.id, sig } };
  return ev;
}

/** Feste Termin-ID je Block (nur Zeichen 0-9 und a-v erlaubt) – verhindert doppelte Einträge */
function eventId(blockId) {
  return 'rh' + [...new TextEncoder().encode(blockId)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function hash(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/** Welche Termine gehören zu diesem Plan? (gemäß Export-Einstellungen) */
function planEvents(plan) {
  const ex = { ...DEFAULT_SETTINGS.export, ...getState().settings.export };
  const ws = plan.weekStart;
  const events = [];
  for (const b of plan.blocks) {
    if (b.kind === 'sleep') {
      if (ex.bedtime) events.push(blockToEvent({ ...b, id: b.id + '-bed', kind: 'bedtime', title: 'Schlafenszeit', end: b.start + 15, emoji: '🌙' }, ws));
      continue;
    }
    if (ex[b.kind]) events.push(blockToEvent(b, ws));
  }
  return events;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Bremst Google (zu viele Anfragen), etwas warten und erneut versuchen */
function isRateLimit(e) {
  return e.status === 429 || e.status >= 500 || (e.status === 403 && /rate|limit|quota/i.test(e.body || ''));
}

async function retry(fn, tries = 6) {
  for (let i = 0; ; i++) {
    try { return await fn(); }
    catch (e) {
      if (i >= tries - 1 || !isRateLimit(e)) throw e;
      await sleep(1000 * 2 ** i + Math.random() * 500); // 1, 2, 4, 8, 16 s
    }
  }
}

async function pool(items, n, fn) {
  let i = 0;
  // kleine Pause zwischen Schreibzugriffen schont Googles Kontingent
  const run = async () => { while (i < items.length) { const k = i++; await retry(() => fn(items[k], k)); await sleep(120); } };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, run));
}

/**
 * Gleicht den Kalender "Rhythmika" mit dem Wochenplan ab: Neues wird eingetragen,
 * Geändertes aktualisiert, Entferntes gelöscht. Unveränderte Termine bleiben unberührt.
 */
export async function exportWeek(plan, onProgress = () => {}) {
  const calId = await ensureCalendar();
  const ws = plan.weekStart;
  const base = `${CAL}/calendars/${encodeURIComponent(calId)}/events`;

  // vorhandene Einträge dieser Woche
  const old = [];
  let pageToken = '';
  do {
    const url = `${base}?maxResults=250&privateExtendedProperty=${encodeURIComponent('week=' + ws)}` +
      `&timeMin=${encodeURIComponent(toRfc3339(addDays(ws, -2), 0))}&timeMax=${encodeURIComponent(toRfc3339(addDays(ws, 9), 0))}` +
      (pageToken ? `&pageToken=${pageToken}` : '');
    const r = await api(url);
    old.push(...(r.items || []));
    pageToken = r.nextPageToken || '';
  } while (pageToken);

  const events = planEvents(plan);
  const byBlock = new Map();
  const toDelete = [];
  // Doppelte (gleicher Block) aufräumen; der Termin mit der festen ID bleibt
  old.sort((a, b) => (b.id === eventId(b.extendedProperties?.private?.blockId || '')) - (a.id === eventId(a.extendedProperties?.private?.blockId || '')));
  for (const e of old) {
    const k = e.extendedProperties?.private?.blockId;
    if (!k || byBlock.has(k)) toDelete.push(e); else byBlock.set(k, e);
  }
  const toInsert = [], toUpdate = [];
  for (const ev of events) {
    const k = ev.extendedProperties.private.blockId;
    const cur = byBlock.get(k);
    if (!cur) toInsert.push(ev);
    else {
      byBlock.delete(k);
      if (cur.extendedProperties?.private?.sig !== ev.extendedProperties.private.sig) toUpdate.push({ id: cur.id, ev });
    }
  }
  toDelete.push(...byBlock.values());

  const total = toDelete.length + toInsert.length + toUpdate.length;
  let done = 0;
  const tick = () => onProgress(++done, total);
  const json = { 'Content-Type': 'application/json' };
  await pool(toDelete, 2, async (e) => {
    await api(`${base}/${e.id}`, { method: 'DELETE' }).catch((err) => { if (err.status !== 410 && err.status !== 404) throw err; });
    tick();
  });
  await pool(toUpdate, 2, async ({ id, ev }) => {
    await api(`${base}/${id}`, { method: 'PUT', headers: json, body: JSON.stringify(ev) });
    tick();
  });
  await pool(toInsert, 2, async (ev) => {
    const id = eventId(ev.extendedProperties.private.blockId);
    try {
      await api(base, { method: 'POST', headers: json, body: JSON.stringify({ ...ev, id }) });
    } catch (e) {
      // Gibt es schon (z. B. gerade eben eingetragen oder früher gelöscht): überschreiben
      if (e.status !== 409) throw e;
      await api(`${base}/${id}`, { method: 'PUT', headers: json, body: JSON.stringify({ ...ev, status: 'confirmed' }) });
    }
    tick();
  });
  markSynced(plan);
  return { total: events.length, changed: total };
}

// ---------- Automatischer Kalender-Abgleich ----------

const CAL_SYNC_KEY = 'rhythmus.calSynced';

function calSig(plan) {
  return hash(JSON.stringify(planEvents(plan).map((e) => [e.extendedProperties.private.blockId, e.extendedProperties.private.sig])));
}

function readSynced() { try { return JSON.parse(localStorage.getItem(CAL_SYNC_KEY) || '{}'); } catch { return {}; } }

// Einmal pro App-Start wird jede Woche gegen den echten Kalender geprüft. So werden auch
// Änderungen von einem anderen Gerät oder direkt im Kalender wieder geradegerückt.
const verified = new Set();

function markSynced(plan) {
  verified.add(plan.weekStart);
  const m = readSynced();
  m[plan.weekStart] = calSig(plan);
  localStorage.setItem(CAL_SYNC_KEY, JSON.stringify(m));
}

/** Wochen (ab der aktuellen), deren Plan sich seit dem letzten Abgleich geändert hat */
export function pendingCalendarWeeks(currentWeek) {
  const st = getState();
  if (!st.settings.autoCalendar) return [];
  const m = readSynced();
  return Object.values(st.plans)
    .filter((p) => !p.deleted && p.weekStart >= currentWeek && p.blocks?.length)
    .filter((p) => !verified.has(p.weekStart) || m[p.weekStart] !== calSig(p))
    .map((p) => p.weekStart)
    .sort();
}

let calTimer = null, calRunning = false, calAgain = false;
/**
 * Nach Änderungen kurz warten und dann geänderte Wochen in den Kalender übertragen.
 * `onDone(weeks)` wird nach erfolgreichem Abgleich aufgerufen.
 */
export function scheduleCalendarSync(currentWeek, onDone = () => {}, delay = 4000) {
  if (!isConfigured() || !hasToken() || !getState().settings.autoCalendar) return;
  clearTimeout(calTimer);
  calTimer = setTimeout(async () => {
    if (calRunning) { calAgain = true; return; }
    const weeks = pendingCalendarWeeks(currentWeek);
    if (!weeks.length) return;
    calRunning = true;
    setStatus({ state: 'syncing' });
    try {
      for (const ws of weeks) {
        const plan = getState().plans[ws];
        if (plan) { await exportWeek(plan); onDone([ws]); }
      }
      setStatus({ state: 'ok', last: Date.now(), message: '' });
    } catch (e) {
      if (e.message !== 'needsLogin') {
        setStatus({ state: 'error', message: `Kalender: ${e.message}` });
        // Was schon übertragen ist, bleibt; der Rest folgt in einer Minute
        if (isRateLimit(e) || e.status === 403) setTimeout(() => scheduleCalendarSync(currentWeek, onDone, 0), 60_000);
      }
    } finally {
      calRunning = false;
      if (calAgain) { calAgain = false; scheduleCalendarSync(currentWeek, onDone, 1000); }
    }
  }, delay);
}
