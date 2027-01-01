// Schichtplan aus einem Screenshot lesen – mit Googles KI Gemini.
// Der API-Schlüssel gehört dem Nutzer und bleibt nur auf diesem Gerät (localStorage),
// er wird weder synchronisiert noch irgendwo anders gespeichert.

import { icon, openSheet, toast } from './ui.js';
import { toMin, hhmm, iso, parseIso, weekdayIdx, WEEKDAYS_LONG } from './time.js';
import { PREFIX } from './env.js';

const KEY_STORE = `${PREFIX}geminiKey`;
const MODEL_STORE = `${PREFIX}geminiModel`;
const API = 'https://generativelanguage.googleapis.com/v1beta';
const DEFAULT_MODEL = 'gemini-flash-latest';

function getKey() { return localStorage.getItem(KEY_STORE) || ''; }
export function hasKey() { return !!getKey(); }
export function setKey(k) {
  if (k) localStorage.setItem(KEY_STORE, k.trim());
  else { localStorage.removeItem(KEY_STORE); localStorage.removeItem(MODEL_STORE); }
  window.dispatchEvent(new Event('rhythmus:refresh'));
}

async function call(path, { key = getKey(), body } = {}) {
  const res = await fetch(`${API}/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'x-goog-api-key': key, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    let msg = '';
    try { msg = (await res.json()).error?.message || ''; } catch { /* egal */ }
    const err = new Error(friendly(res.status, msg));
    err.status = res.status; err.raw = msg;
    throw err;
  }
  return res.json();
}

function friendly(status, msg) {
  if (/API key not valid|API_KEY_INVALID/i.test(msg)) return 'Der Gemini-Schlüssel ist ungültig. Bitte in den Einstellungen prüfen.';
  if (status === 429) return 'Das kostenlose Gemini-Kontingent ist gerade aufgebraucht. Bitte in ein paar Minuten nochmal versuchen.';
  if (status === 403) return 'Der Schlüssel hat keinen Zugriff auf Gemini. Erstelle ihn am besten neu in Google AI Studio.';
  if (status >= 500) return 'Gemini ist gerade nicht erreichbar. Bitte gleich nochmal versuchen.';
  return msg || `Gemini meldet Fehler ${status}`;
}

/** Bestes verfügbares "Flash"-Modell suchen (falls das gemerkte nicht mehr existiert) */
async function pickModel(key) {
  const r = await call('models?pageSize=200', { key });
  const ok = (r.models || []).filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
    .map((m) => m.name.replace(/^models\//, ''))
    .filter((n) => /flash/.test(n) && !/lite|image|tts|live|audio|embedding|thinking|learnlm/.test(n));
  const ver = (n) => parseFloat((n.match(/gemini-(\d+(?:\.\d+)?)/) || [0, 0])[1]);
  ok.sort((a, b) => (/preview|exp/.test(a) - /preview|exp/.test(b)) || ver(b) - ver(a));
  if (!ok.length) throw new Error('Kein passendes Gemini-Modell gefunden.');
  return ok[0];
}

async function generate(body) {
  let model = localStorage.getItem(MODEL_STORE) || DEFAULT_MODEL;
  try {
    return await call(`models/${model}:generateContent`, { body });
  } catch (e) {
    if (e.status !== 404 && !(e.status === 400 && /model/i.test(e.raw || ''))) throw e;
    model = await pickModel(getKey());
    localStorage.setItem(MODEL_STORE, model);
    return call(`models/${model}:generateContent`, { body });
  }
}

/** Bild verkleinern (spart Datenvolumen, Text bleibt gut lesbar) und als Base64 liefern */
async function prepareImage(blob) {
  const bmp = await createImageBitmap(blob);
  const max = 2000;
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  const out = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92));
  const buf = new Uint8Array(await out.arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return { mime: 'image/jpeg', data: btoa(bin) };
}

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    days: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          date: { type: 'STRING', description: 'YYYY-MM-DD' },
          off: { type: 'BOOLEAN', description: 'true if this is a day off / free / vacation / no shift' },
          start: { type: 'STRING', nullable: true, description: 'shift start HH:MM (24h), null if off' },
          end: { type: 'STRING', nullable: true, description: 'shift end HH:MM (24h), null if off' },
          label: { type: 'STRING', nullable: true, description: 'shift name as shown, e.g. "Früh", "Spät", "Urlaub"' },
        },
        required: ['date', 'off'],
      },
    },
    note: { type: 'STRING', nullable: true, description: 'short German note if something was unclear' },
  },
  required: ['days'],
};

function prompt(todayIso) {
  return `You read a screenshot of a work schedule (shift plan) from a German employee's work app.
Today is ${WEEKDAYS_LONG[weekdayIdx(todayIso)]}, ${todayIso}. Extract EVERY calendar day that is visible in the screenshot.
For each day return the date (YYYY-MM-DD; infer month and year from the screenshot and today's date — dates are usually in the near future or recent past. If the plan crosses New Year, December and January belong to different years; weekdays shown in the picture must match the date),
whether it is a day off, and the shift start and end time in 24h HH:MM format.
Treat days marked as frei, Frei, X, Urlaub, U, Ruhetag, krank, "-" or with no shift as off.
If a day off is marked as vacation or sick leave (Urlaub, U, krank, K), put "Urlaub" or "krank" in label.
If a day shows a shift name but no times, set start/end to null and put the name in label.
If a shift ends after midnight, still give the end time (e.g. 00:30).
Do not invent days that are not visible. Respond only with JSON that matches the schema.`;
}

/**
 * Liest Schichten aus einem Bild.
 * @returns {Promise<{days: Array<{date,type,start,end,label}>, note: string}>}
 */
export async function readShifts(blob, todayIso = iso(new Date())) {
  if (!hasKey()) throw new Error('Bitte zuerst einen Gemini-Schlüssel eintragen.');
  const img = await prepareImage(blob);
  const r = await generate({
    contents: [{ role: 'user', parts: [{ text: prompt(todayIso) }, { inline_data: { mime_type: img.mime, data: img.data } }] }],
    generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema: SCHEMA },
  });
  const text = r.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('Die Antwort von Gemini war unvollständig. Bitte nochmal versuchen.'); }
  return { days: normalize(data.days || [], todayIso), note: data.note || '' };
}

const TIME = /^([01]?\d|2[0-4]):([0-5]\d)$/;
function cleanTime(t) {
  const m = String(t || '').trim().replace('.', ':').match(TIME);
  if (!m) return null;
  const h = Number(m[1]) % 24; // 24:00 -> 00:00
  return `${String(h).padStart(2, '0')}:${m[2]}`;
}

/**
 * Auf Schichtplänen steht oft kein Jahr, und rund um Neujahr rät Gemini dann manchmal falsch (Januar 2026 statt 2027).
 * Liegt derselbe Tag mit einem anderen Jahr nah an heute, ist der gemeint.
 */
export function nearYear(date, todayIso) {
  const away = (d) => Math.round((parseIso(d) - parseIso(todayIso)) / 864e5);
  for (const k of [1, -1]) {
    const other = `${Number(date.slice(0, 4)) + k}${date.slice(4)}`;
    if (iso(parseIso(other)) === other && away(other) >= -45 && away(other) <= 120 && Math.abs(away(other)) < Math.abs(away(date))) return other;
  }
  return date;
}

/** Antwort prüfen und in das Format der App bringen */
export function normalize(days, todayIso) {
  const out = new Map();
  for (const d of days) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date || '') || iso(parseIso(d.date)) !== d.date) continue;
    const date = nearYear(d.date, todayIso);
    const start = cleanTime(d.start), end = cleanTime(d.end);
    if (d.off || !start) {
      // Schichtname ohne Uhrzeit (z. B. "Früh"): Art erkennen, Zeiten ergänzt die App
      const guess = d.off ? null : /fr(ü|ue)h|^f$/i.test(d.label || '') ? 'early' : /sp(ä|ae)t|^s$/i.test(d.label || '') ? 'late' : null;
      const away = /urlaub|^u$/i.test(d.label || '') ? 'vacation' : /krank|^k$/i.test(d.label || '') ? 'sick' : 'off';
      out.set(date, { date, type: guess || away, start: null, end: null, label: d.label || '', unsure: !d.off && away === 'off' });
      continue;
    }
    const type = toMin(start) < 12 * 60 ? 'early' : 'late';
    out.set(date, { date, type, start, end: end || hhmm(toMin(start) + 8.5 * 60), label: d.label || '', unsure: !end });
  }
  return [...out.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** Sheet zum Eintragen des Schlüssels */
export function keySheet(onSaved = () => {}) {
  openSheet({
    title: 'Gemini-Schlüssel',
    body: `
      <ol class="steps small">
        <li>Öffne <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener"><strong>aistudio.google.com/apikey</strong></a> und melde dich mit deinem Google-Konto an.</li>
        <li>Tippe auf <strong>„API-Schlüssel erstellen“</strong> (Create API key). Wähle das Projekt „Rhythmus“ oder lass ein neues anlegen.</li>
        <li>Kopiere den Schlüssel und füge ihn hier ein.</li>
      </ol>
      <form data-act="saveKey" class="stack">
        <label class="field"><span>API-Schlüssel</span>
          <input name="key" type="password" autocomplete="off" spellcheck="false" placeholder="AIza…" required></label>
        <p class="hint">${icon('lock', 14)} Der Schlüssel bleibt nur auf diesem Gerät. Auf dem Handy trägst du ihn einmal extra ein.</p>
        <p class="hint small">Im kostenlosen Kontingent darf Google eingesendete Bilder zur Verbesserung seiner Dienste verwenden. Es wird nur der Screenshot gesendet, sonst nichts.</p>
        <p class="key-msg small"></p>
        <div class="row end"><button class="btn primary">Prüfen & speichern</button></div>
      </form>`,
    handlers: {
      submit: {
        saveKey: async (form, _, { close, dlg }) => {
          const key = new FormData(form).get('key').trim();
          const msg = dlg.querySelector('.key-msg');
          const btn = form.querySelector('button.primary');
          btn.disabled = true; msg.textContent = 'Prüfe Schlüssel…'; msg.className = 'key-msg small muted';
          try {
            const model = await pickModel(key); // klappt nur mit gültigem Schlüssel
            localStorage.setItem(MODEL_STORE, model);
            setKey(key);
            close();
            toast('Gemini ist bereit ✓');
            onSaved();
          } catch (e) {
            msg.textContent = e.message; msg.className = 'key-msg small warn-text';
            btn.disabled = false;
          }
        },
      },
    },
  });
}

