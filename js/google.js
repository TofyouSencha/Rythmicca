// Google-Anbindung: Anmeldung (Google Identity Services), Sync über einen versteckten
// App-Ordner in Google Drive und Export in einen eigenen Google-Kalender "Rhythmicca".

import { GOOGLE_CLIENT_ID, GOOGLE_SCOPES } from '../config.js';
import { getState, absorb, snapshot, sameData, setSettings, setMeta } from './store.js';
import { calendarBlocks } from './logic.js';
import { APP_TO_GCAL } from './settings-defaults.js';
import { toRfc3339, addDays } from './time.js';
import { PREFIX, BETA } from './env.js';

const TOKEN_KEY = `${PREFIX}token`;
const LINKED_KEY = `${PREFIX}googleLinked`;
const FILE_NAME = 'rhythmus-data.json';

let token = null;
const readToken = () => { try { token = JSON.parse(localStorage.getItem(TOKEN_KEY) || 'null'); } catch { token = null; } };
readToken();
// In einem zweiten Fenster angemeldet oder abgemeldet
globalThis.addEventListener?.('storage', (e) => { if (e.key === TOKEN_KEY) { readToken(); setStatus({ message: '' }); } });

const status = { state: 'off', last: null, message: '' };
const listeners = new Set();
export function onStatus(fn) { listeners.add(fn); }
function setStatus(patch) { Object.assign(status, patch); listeners.forEach((f) => f(status)); }
export function getStatus() { return status; }

export function isConfigured() { return !!GOOGLE_CLIENT_ID && !BETA; }
export function isLinked() { return localStorage.getItem(LINKED_KEY) === '1'; }
export function hasToken() { return !!token && token.exp > Date.now() + 60_000; }

function saveToken(access, seconds) {
  token = { access, exp: Date.now() + (Number(seconds) || 3600) * 1000 };
  localStorage.setItem(TOKEN_KEY, JSON.stringify(token));
  localStorage.setItem(LINKED_KEY, '1');
  localStorage.removeItem(TRIED_KEY);
  localStorage.removeItem(FRAME_KEY);
  setStatus({ state: 'ok', message: '' });
}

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

const STATE_KEY = `${PREFIX}oauthState`;

function useRedirect() {
  return matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: minimal-ui)').matches ||
    navigator.standalone === true || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

function redirectUri() {
  return location.origin + location.pathname.replace(/index\.html$/, '');
}

function startRedirect({ silent = false, context = null } = {}) {
  const state = crypto.randomUUID();
  const back = location.hash && !location.hash.startsWith('#access_token') ? location.hash : silent ? '#/heute' : '#/einstellungen';
  localStorage.setItem(STATE_KEY, JSON.stringify({ state, back, silent, context, t: Date.now() }));
  const url = authUrl(state, silent);
  if (silent) { location.replace(url); return; }
  // kurz warten, damit gerade Geändertes sicher gespeichert ist
  setTimeout(() => location.assign(url), 120);
}

function authUrl(state, silent) {
  const q = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri(),
    response_type: 'token',
    scope: GOOGLE_SCOPES,
    include_granted_scopes: 'true',
    state,
  });
  if (silent) q.set('prompt', 'none'); else if (!isLinked()) q.set('prompt', 'consent');
  if (isLinked() && account()) q.set('login_hint', account());
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

const allGranted = (p) => { const granted = (p.get('scope') || '').split(' '); return GOOGLE_SCOPES.split(' ').every((sc) => granted.includes(sc)); };

// ---------- Anmeldung still erneuern ----------
// Google gibt Webseiten nur Schlüssel für eine Stunde. Ist er abgelaufen, fragt die App von selbst kurz
// bei Google nach (prompt=none: Google zeigt dabei nie eine Seite, sondern antwortet sofort mit
// Schlüssel oder Absage). Lehnt Google ab, bleibt es 12 Stunden beim Knopf, damit nichts im Kreis läuft.
// Kommt nur keine Antwort (Funkloch, App im Hintergrund angehalten), geht es bald von selbst weiter.

const TRIED_KEY = `${PREFIX}silentTry`;   // bis dahin kein neuer Sprung zu Google
const LAST_KEY = `${PREFIX}renewed`;      // { t, error }: wie das letzte stille Erneuern ausging
const AUTO_KEY = `${PREFIX}autoLogin`;    // '0' = ausgeschaltet, nur auf diesem Gerät
const ACCOUNT_KEY = `${PREFIX}googleAccount`; // welches Konto, falls im Browser mehrere angemeldet sind
const RETRY = 12 * 3600_000;
const SOON = 10 * 60_000;                 // unterwegs verloren gegangen: bald noch einmal
const EARLY = 10 * 60_000;                // so kurz vor dem Ablauf lohnt sich schon ein neuer

const account = () => localStorage.getItem(ACCOUNT_KEY);
export const autoLogin = () => localStorage.getItem(AUTO_KEY) !== '0';
export function setAutoLogin(on) { if (on) localStorage.removeItem(AUTO_KEY); else localStorage.setItem(AUTO_KEY, '0'); }
/** Ist der Sprung zu Google gerade gesperrt, weil er zuletzt nicht geklappt hat? */
export const silentFailed = () => Date.now() < Number(localStorage.getItem(TRIED_KEY) || 0);
/** Wie das letzte stille Erneuern ausging: { t, error } oder null. Steht in den Einstellungen. */
export function lastRenewal() { try { return JSON.parse(localStorage.getItem(LAST_KEY) || 'null'); } catch { return null; } }
const noteRenewal = (error = null) => localStorage.setItem(LAST_KEY, JSON.stringify({ t: Date.now(), error }));

export function renewDue() {
  return isConfigured() && isLinked() && autoLogin() && navigator.onLine && !syncing && !silentFailed() && !(token?.exp > Date.now() + EARLY);
}

/** Ist Google wirklich erreichbar? Sonst landete man statt in der App auf einer Fehlerseite des Browsers. */
async function reachable() {
  try {
    await fetch('https://accounts.google.com/gsi/client', { method: 'HEAD', mode: 'no-cors', cache: 'no-store', signal: AbortSignal.timeout(1500) });
    return true;
  } catch { return false; }
}

let renewing = false;
/**
 * Anmeldung ohne Zutun erneuern, falls nötig. `calm()` sagt, ob die Seite gerade verlassen werden darf,
 * `context()` liefert, was nach der Rückkehr wiederhergestellt werden soll. Gibt true zurück, wenn es losgeht.
 */
export async function renewSilently(calm, context = () => null, onGo = () => {}) {
  if (renewing || !renewDue() || !calm()) return false;
  renewing = true;
  try {
    if (!(await reachable()) || !renewDue() || !calm()) return false;
    localStorage.setItem(TRIED_KEY, String(Date.now() + SOON)); // eine Absage verlängert das (handleRedirect)
    onGo();
    startRedirect({ silent: true, context: context() });
    return true;
  } finally { renewing = false; }
}

// Der übliche Weg: in einem unsichtbaren Rahmen, während die App ganz normal benutzbar bleibt. Lässt der Browser
// das nicht zu (Drittanbieter-Cookies gesperrt), bleibt der Sprung zu Google beim Verlassen der App (renewSilently).
const FRAME_KEY = `${PREFIX}frameWait`; // bis dahin kein neuer Versuch im Rahmen
/** Geht es im Rahmen gerade nicht? */
export const frameBlocked = () => Date.now() < Number(localStorage.getItem(FRAME_KEY) || 0);

/** Lohnt sich jetzt ein Versuch im Rahmen? Nur sichtbar: Im Hintergrund hält das Handy die Seite an, die Antwort käme nie. */
export const renewable = () => isConfigured() && isLinked() && autoLogin() && navigator.onLine && document.visibilityState !== 'hidden'
  && !frameBlocked() && !(token?.exp > Date.now() + EARLY);

let framing = null, silence = 0; // silence = wie oft hintereinander gar keine Antwort kam
/** Anmeldung im unsichtbaren Rahmen erneuern, falls nötig. Gibt true zurück, wenn ein neuer Schlüssel da ist. */
export function renewInFrame() {
  if (framing) return framing;
  if (!renewable()) return Promise.resolve(false);
  return (framing = new Promise((done) => {
    const state = crypto.randomUUID(), frame = document.createElement('iframe');
    const end = (ok, wait) => {
      clearTimeout(timer);
      removeEventListener('message', hear);
      document.removeEventListener('visibilitychange', leave);
      frame.remove();
      framing = null;
      if (wait) localStorage.setItem(FRAME_KEY, String(Date.now() + wait)); else localStorage.removeItem(FRAME_KEY);
      if (!ok && !syncing) setStatus({ state: hasToken() ? 'ok' : 'needsLogin' });
      done(ok);
    };
    const hear = (e) => {
      if (e.source !== frame.contentWindow || e.origin !== location.origin || typeof e.data?.rhythmusLogin !== 'string') return;
      const p = new URLSearchParams(e.data.rhythmusLogin.slice(1));
      if (p.get('state') !== state) return;
      silence = 0;
      if (p.get('error') || !allGranted(p)) { noteRenewal(p.get('error') || 'scope'); end(false, 3600_000); return; }
      noteRenewal();
      saveToken(p.get('access_token'), p.get('expires_in'));
      end(true);
    };
    const leave = () => { if (document.visibilityState === 'hidden') end(false); }; // beim Zurückkommen von vorn
    const timer = setTimeout(() => { noteRenewal('timeout'); end(false, ++silence < 3 ? 45_000 : 30 * 60_000); }, 12_000); // Funkloch oder gesperrt
    addEventListener('message', hear);
    document.addEventListener('visibilitychange', leave);
    frame.hidden = true;
    frame.src = authUrl(state, true);
    if (!hasToken()) setStatus({ state: 'syncing' });
    document.body.append(frame);
  }));
}

/** Merkt sich das verbundene Konto, damit Google beim stillen Erneuern nicht nachfragen muss */
async function rememberAccount() {
  if (account()) return;
  try {
    const r = await api('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)');
    if (r?.user?.emailAddress && isLinked()) localStorage.setItem(ACCOUNT_KEY, r.user.emailAddress);
  } catch { /* geht auch ohne */ }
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
  const extra = saved.silent ? { silent: true, context: saved.context } : {};
  if (saved.silent) {
    const no = p.get('error') || (allGranted(p) ? null : 'scope');
    noteRenewal(no);
    if (no) localStorage.setItem(TRIED_KEY, String(Date.now() + RETRY));
  }
  if (p.get('error')) return { ok: false, ...extra, error: p.get('error') === 'access_denied' ? 'Anmeldung abgebrochen.' : `Google meldet: ${p.get('error')}` };
  if (!allGranted(p)) {
    return { ok: false, ...extra, error: 'Bitte beide Berechtigungen (Drive-App-Ordner und Kalender) erlauben.' };
  }
  if (!saved.silent) localStorage.removeItem(ACCOUNT_KEY); // vielleicht ein anderes Konto
  saveToken(p.get('access_token'), p.get('expires_in'));
  return { ok: true, ...extra };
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
      ...(isLinked() && account() ? { login_hint: account() } : {}),
      callback: (r) => {
        if (r.error) { reject(new Error(r.error_description || r.error)); return; }
        if (!window.google.accounts.oauth2.hasGrantedAllScopes(r, ...GOOGLE_SCOPES.split(' '))) {
          reject(new Error('Bitte beide Berechtigungen (Drive-App-Ordner und Kalender) erlauben.'));
          return;
        }
        localStorage.removeItem(ACCOUNT_KEY);
        forget(); // vielleicht ein anderes Konto
        saveToken(r.access_token, r.expires_in);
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
  for (const k of [LINKED_KEY, ACCOUNT_KEY, TRIED_KEY, FRAME_KEY, LAST_KEY]) localStorage.removeItem(k);
  forget();
  pending = false;
  clearTimeout(debounce);
  setStatus({ state: 'off', message: '' });
}

/** Was nur zum bisherigen Konto gehört */
function forget() {
  accounts++;
  fileId = null;
  verified.clear();
}

/** Anfrage mit Zeitlimit: Eine, die nie antwortet, würde sonst jeden weiteren Abgleich aufhalten */
async function ask(url, { wait = 30_000, ...opts }) {
  try {
    const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(wait) });
    return { res, text: res.status === 204 ? '' : await res.text() };
  } catch (e) {
    const slow = e.name === 'TimeoutError' || e.name === 'AbortError';
    throw new Error(slow ? 'Google antwortet gerade nicht. Es geht gleich automatisch weiter.' : 'Keine Verbindung zu Google. Es geht gleich automatisch weiter.');
  }
}

async function api(url, opts = {}) {
  if (!hasToken()) {
    setStatus({ state: 'needsLogin', message: 'Anmeldung abgelaufen' });
    throw new Error('needsLogin');
  }
  const { res, text } = await ask(url, {
    ...opts,
    headers: { Authorization: `Bearer ${token.access}`, ...(opts.headers || {}) },
  });
  if (res.status === 401) {
    token = null; localStorage.removeItem(TOKEN_KEY);
    setStatus({ state: 'needsLogin', message: 'Anmeldung abgelaufen' });
    throw new Error('needsLogin');
  }
  if (!res.ok) {
    const err = new Error(res.status === 403 && /rate|limit|quota/i.test(text)
      ? 'Google bremst gerade (zu viele Einträge auf einmal). Es geht gleich automatisch weiter.'
      : `Google meldet Fehler ${res.status}`);
    err.status = res.status; err.body = text;
    throw err;
  }
  if (res.status === 204) return null;
  const ct = res.headers.get('content-type') || '';
  return ct.includes('json') ? JSON.parse(text) : text;
}

const apiJson = (method, url, data, opts) => api(url, { ...opts, method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });

// ---------- Drive-Sync ----------

let fileId = null;
let accounts = 0; // zählt die Kontowechsel
const UPLOAD = 120_000; // Hochladen darf bei schwachem Netz länger dauern

async function findFile() {
  if (fileId) return fileId;
  const q = encodeURIComponent(`name='${FILE_NAME}'`);
  const r = await api(`https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id,modifiedTime)`);
  fileId = r.files?.[0]?.id || null;
  return fileId;
}

async function pull(again = false) {
  const id = await findFile();
  if (!id) return null;
  let txt;
  try { txt = await api(`https://www.googleapis.com/drive/v3/files/${id}?alt=media`, { wait: 60_000 }); }
  catch (e) {
    if (e.status !== 404 || again) throw e;
    fileId = null; // Datei gelöscht oder anderes Konto: neu suchen
    return pull(true);
  }
  return typeof txt === 'string' ? JSON.parse(txt) : txt;
}

async function push(data) {
  const id = await findFile();
  if (id) return apiJson('PATCH', `https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=media`, data, { wait: UPLOAD });
  const boundary = 'rhythmus' + Math.random().toString(36).slice(2);
  const multipart =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
    JSON.stringify({ name: FILE_NAME, parents: ['appDataFolder'] }) +
    `\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(data)}\r\n--${boundary}--`;
  const r = await api('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
    method: 'POST', wait: UPLOAD, headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body: multipart,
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
      const who = accounts, remote = await pull();
      if (who !== accounts) throw new Error('Konto gewechselt. Es geht gleich automatisch weiter.'); // sonst landete der Stand ungesehen beim anderen
      if (remote) absorb(remote); else if (!getState().meta?.synced) setMeta({ synced: true });
      const mine = snapshot(), at = changes;
      if (!remote || !sameData(mine, remote)) await push(mine); // nur hochladen, wenn es etwas Neues gibt
      pending = changes !== at; // während des Hochladens weitergemacht: Das folgt gleich
      if (pending) uploadSoon();
      setStatus({ state: 'ok', last: Date.now(), message: '' });
      rememberAccount();
      return true;
    } catch (e) {
      pending = isLinked(); // beim nächsten Minutentakt noch einmal
      if (e.message !== 'needsLogin') setStatus({ state: 'error', message: e.message });
      return false;
    } finally {
      syncing = null;
    }
  })();
  return syncing;
}

let debounce = null;
let pending = false; // Es gibt etwas, das noch nicht übertragen ist (keine Anmeldung, kein Netz, gerade erst geändert)
let changes = 0;
export const syncPending = () => pending;
export function scheduleSync() {
  changes++;
  pending = isLinked();
  if (hasToken()) uploadSoon();
}
function uploadSoon() {
  clearTimeout(debounce);
  debounce = setTimeout(syncNow, 2500);
}

// ---------- Kalender ----------

const CAL = 'https://www.googleapis.com/calendar/v3';
const CAL_INFO = { summary: 'Rhythmicca', description: 'Wochenplan aus der Rhythmicca-App. Wird bei jedem Übernehmen neu geschrieben.' };

let ensuring = null;
/** Den Kalender der App finden oder anlegen. Gleichzeitige Aufrufe teilen sich einen Versuch. */
function ensureCalendar() {
  return (ensuring ||= findOrCreateCalendar().finally(() => { ensuring = null; }));
}

async function findOrCreateCalendar(missing = null) {
  const id = getState().settings.calendarId;
  if (id && id !== missing) {
    try {
      const c = await api(`${CAL}/calendars/${encodeURIComponent(id)}`);
      if (c.summary === 'Rhythmus' || c.summary === 'Rhythmika') { // App heißt jetzt Rhythmicca
        await apiJson('PATCH', `${CAL}/calendars/${encodeURIComponent(id)}`, CAL_INFO).catch(() => {});
      }
      return id;
    }
    catch (e) {
      // Nur wenn es ihn wirklich nicht mehr gibt, kommt ein neuer. Bei Funkloch oder Störung später weiter.
      if (e.status !== 404 && e.status !== 410) throw e;
      return findOrCreateCalendar(id);
    }
  }
  // Vielleicht hat ein anderes Gerät schon einen angelegt: erst den neuesten Stand aus Drive holen.
  // Sonst legt jedes Gerät einen eigenen Kalender an.
  if (!(await syncNow())) throw new Error('Bitte zuerst mit Google synchronisieren.');
  const now = getState().settings.calendarId;
  if (now && now !== id) return findOrCreateCalendar(missing);
  // Bleibt die Antwort aus, gibt es ihn vielleicht trotzdem schon: nicht jede Minute einen weiteren anlegen
  const cal = await apiJson('POST', `${CAL}/calendars`, { ...CAL_INFO, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }, { wait: UPLOAD })
    .catch((e) => { e.once = !e.status; throw e; });
  setSettings({ calendarId: cal.id });
  return cal.id;
}

/** Google-Farbe (colorId) für einen Block – aus den Einstellungen bzw. der Gewohnheit */
function colorFor(b) {
  const st = getState();
  const cc = st.settings.calColors;
  let id;
  if (b.kind === 'routine') {
    const r = st.routines[b.refId];
    id = r?.gcalColor || APP_TO_GCAL[r?.color || b.color] || '2';
  } else if (b.kind === 'task') id = b.important ? cc.taskImportant : cc.task;
  else id = cc[b.kind] ?? '8';
  return id && id !== '0' ? String(id) : null;
}

function blockToEvent(b, ws) {
  const kindLabel = { prep: 'Fertigmachen', commute: 'Weg', shift: 'Arbeit', routine: 'Gewohnheit', task: 'Aufgabe', winddown: 'Abschalten', shower: 'Duschen', event: 'Termin', meteor: 'Himmel' };
  const ev = {
    summary: `${b.emoji ? b.emoji + ' ' : ''}${b.title}${b.mini ? ' (Mini)' : ''}`,
    description: [b.sub, b.note, kindLabel[b.kind] ? `Rhythmicca · ${kindLabel[b.kind]}` : 'Rhythmicca'].filter(Boolean).join('\n'),
    start: { dateTime: toRfc3339(b.date, b.start) },
    end: { dateTime: toRfc3339(b.date, b.end) },
    reminders: { useDefault: false, overrides: b.remind == null ? [] : [{ method: 'popup', minutes: b.remind }] },
    transparency: b.kind === 'winddown' || b.kind === 'meteor' ? 'transparent' : 'opaque',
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

const planEvents = (plan) => calendarBlocks(plan).map((b) => blockToEvent(b, plan.weekStart));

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

/** Alle Einträge der App in einem Kalender, die dieses Merkmal tragen */
async function listEntries(base, prop, range) {
  const found = [];
  let pageToken = '';
  do {
    const r = await api(`${base}?maxResults=250&privateExtendedProperty=${encodeURIComponent(prop)}${range}${pageToken ? `&pageToken=${pageToken}` : ''}`);
    found.push(...(r.items || []));
    pageToken = r.nextPageToken || '';
  } while (pageToken);
  return found;
}

const deleteEntry = (base, id) => api(`${base}/${id}`, { method: 'DELETE' }).catch((e) => { if (e.status !== 410 && e.status !== 404) throw e; });

/**
 * Gleicht den Kalender "Rhythmicca" mit dem Wochenplan ab: Neues wird eingetragen,
 * Geändertes aktualisiert, Entferntes gelöscht. Unveränderte Termine bleiben unberührt.
 */
export async function exportWeek(plan, onProgress = () => {}) {
  const calId = await ensureCalendar();
  const ws = plan.weekStart;
  const base = `${CAL}/calendars/${encodeURIComponent(calId)}/events`;

  noteCalendar(calId);

  // vorhandene Einträge dieser Woche
  const old = await listEntries(base, 'week=' + ws, `&timeMin=${encodeURIComponent(toRfc3339(addDays(ws, -2), 0))}&timeMax=${encodeURIComponent(toRfc3339(addDays(ws, 9), 0))}`);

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
  await pool(toDelete, 2, async (e) => { await deleteEntry(base, e.id); tick(); });
  await pool(toUpdate, 2, async ({ id, ev }) => {
    await apiJson('PUT', `${base}/${id}`, ev);
    tick();
  });
  await pool(toInsert, 2, async (ev) => {
    const id = eventId(ev.extendedProperties.private.blockId);
    try {
      await apiJson('POST', base, { ...ev, id });
    } catch (e) {
      // Gibt es schon (z. B. gerade eben eingetragen oder früher gelöscht): überschreiben
      if (e.status !== 409) throw e;
      await apiJson('PUT', `${base}/${id}`, { ...ev, status: 'confirmed' });
    }
    tick();
  });
  markSynced(ws, sigOf(events)); // was wirklich übertragen wurde: Inzwischen Geändertes folgt im nächsten Durchgang
  return { total: events.length, changed: total };
}

// ---------- Automatischer Kalender-Abgleich ----------

const CAL_SYNC_KEY = `${PREFIX}calSynced`;

const sigOf = (events) => hash(JSON.stringify(events.map((e) => [e.extendedProperties.private.blockId, e.extendedProperties.private.sig])));
const calSig = (plan) => sigOf(planEvents(plan));

function readSynced() { try { return JSON.parse(localStorage.getItem(CAL_SYNC_KEY) || '{}'); } catch { return {}; } }

// Einmal pro App-Start wird jede Woche gegen den echten Kalender geprüft. So werden auch
// Änderungen von einem anderen Gerät oder direkt im Kalender wieder geradegerückt.
const verified = new Set();

function markSynced(ws, sig) {
  verified.add(ws);
  const m = readSynced();
  m[ws] = sig;
  localStorage.setItem(CAL_SYNC_KEY, JSON.stringify(m));
}

/** Wochen (ab der aktuellen), deren Plan sich seit dem letzten Abgleich geändert hat */
function pendingCalendarWeeks(currentWeek) {
  const st = getState();
  if (!st.settings.autoCalendar) return [];
  const m = readSynced();
  return Object.values(st.plans)
    .filter((p) => !p.deleted && p.weekStart >= currentWeek && p.blocks?.length)
    .filter((p) => !verified.has(p.weekStart) || m[p.weekStart] !== calSig(p))
    .map((p) => p.weekStart)
    .sort();
}

// In welche Kalender dieses Gerät geschrieben hat. Einigen sich Handy und PC beim Abgleich auf einen anderen,
// bliebe der bisherige sonst für immer mit alten Einträgen stehen.
const USED_KEY = `${PREFIX}calUsed`;
const usedCalendars = () => { try { return JSON.parse(localStorage.getItem(USED_KEY)) || []; } catch { return []; } };
const noteCalendar = (id) => { const u = usedCalendars(); if (!u.includes(id)) localStorage.setItem(USED_KEY, JSON.stringify([...u, id])); };
const leftCalendars = () => { const id = getState().settings.calendarId; return id ? usedCalendars().filter((x) => x !== id) : []; };

/** Verlassene Kalender leeren: nur eigene Einträge und nur Wochen, die jetzt im neuen stehen */
async function clearLeft(currentWeek) {
  for (const id of leftCalendars()) {
    const base = `${CAL}/calendars/${encodeURIComponent(id)}/events`;
    try {
      const mine = await listEntries(base, 'app=rhythmus', `&timeMin=${encodeURIComponent(toRfc3339(currentWeek, 0))}`);
      await pool(mine.filter((e) => e.extendedProperties?.private?.week >= currentWeek), 2, (e) => deleteEntry(base, e.id));
    } catch (e) {
      if (![403, 404, 410].includes(e.status) || isRateLimit(e)) throw e; // sonst: gelöscht oder von einem anderen Konto
    }
    localStorage.setItem(USED_KEY, JSON.stringify(usedCalendars().filter((x) => x !== id)));
  }
}

let calTimer = null, calRunning = false, calAgain = false;
/**
 * Nach Änderungen kurz warten und dann geänderte Wochen in den Kalender übertragen.
 * `onDone(week)` wird nach jeder übertragenen Woche aufgerufen.
 */
export function scheduleCalendarSync(currentWeek, onDone = () => {}, delay = 4000) {
  if (!isConfigured() || !hasToken() || !getState().settings.autoCalendar) return;
  clearTimeout(calTimer);
  calTimer = setTimeout(async () => {
    if (calRunning) { calAgain = true; return; }
    const moved = leftCalendars().length > 0;
    if (moved) verified.clear(); // anderer Kalender: erst dort alles prüfen, dann den alten leeren
    const weeks = pendingCalendarWeeks(currentWeek);
    if (!weeks.length && !moved) return;
    calRunning = true;
    setStatus({ state: 'syncing' });
    try {
      for (const ws of weeks) {
        const plan = getState().plans[ws];
        if (plan) { await exportWeek(plan); onDone(ws); }
      }
      await clearLeft(currentWeek);
      setStatus({ state: 'ok', last: Date.now(), message: '' });
    } catch (e) {
      if (e.message !== 'needsLogin') {
        setStatus({ state: 'error', message: `Kalender: ${e.message}` });
        // Was schon übertragen ist, bleibt; der Rest folgt in einer Minute (ohne `status`: keine Antwort von Google)
        if (!e.once && (!e.status || isRateLimit(e) || e.status === 403)) setTimeout(() => scheduleCalendarSync(currentWeek, onDone, 0), 60_000);
      }
    } finally {
      calRunning = false;
      if (calAgain) { calAgain = false; scheduleCalendarSync(currentWeek, onDone, 1000); }
    }
  }, delay);
}
