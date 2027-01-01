// Schichtplan aus einem Screenshot lesen – mit Googles KI Gemini.
// Der API-Schlüssel gehört dem Nutzer und bleibt nur auf diesem Gerät (localStorage),
// er wird weder synchronisiert noch irgendwo anders gespeichert.

import { icon, openSheet, toast } from './ui.js';
import { today } from './time.js';
import { complete, dateCells, planDays, readLines } from './shiftplan.js';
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

const PROMPT = `This is a screenshot of a work schedule (shift plan) from a German employee's work app.
Copy it cell by cell. Do not interpret it, do not calculate dates, do not summarize.

First line: TITLE|<the month and year heading exactly as shown, empty if there is none>
Then one line for EVERY day cell in the picture, row by row, left to right, top to bottom:
<day number as shown>|<weekday: Mo, Di, Mi, Do, Fr, Sa or So>|<all text inside that cell, separated by spaces>

Rules:
- Include every single day: days without any text (leave the last part empty), days that are greyed out, and days of the previous or next month.
- A month calendar has 7 days in every row. Never stop after the first cell or the first row.
- If the picture shows full dates, write the date as shown (e.g. 28.12.) instead of the day number.
- Ignore week numbers (KW), menus, buttons, the phone's status bar and everything outside the schedule.
- Answer only with these lines, no other text.

Example:
TITLE|Mai 2031
28|Mo|07:00 15:30
29|Di|
30|Mi|FREI
1|Do|FT`;
const AGAIN = `

Your last answer did not contain all days. Go through the calendar row by row and write one line for every day cell, down to the last row.`;

async function ask(img, text) {
  const r = await generate({ contents: [{ role: 'user', parts: [{ text }, { inline_data: { mime_type: img.mime, data: img.data } }] }] });
  return (r.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('');
}

/**
 * Liest Schichten aus einem Bild. Gemini schreibt nur ab, das Datum rechnet shiftplan.js aus. Fehlen Tage,
 * wird einmal nachgefragt, und die vollständigere Antwort zählt.
 * @returns {Promise<{days: Array<{date,type,start,end,label}>, full: boolean, count: number}>}
 */
export async function readShifts(blob, todayIso = today()) {
  if (!hasKey()) throw new Error('Bitte zuerst einen Gemini-Schlüssel eintragen.');
  const img = await prepareImage(blob);
  const read = async (text) => dateCells(readLines(await ask(img, text)), todayIso);
  let best = await read(PROMPT);
  if (!complete(best)) {
    try {
      const more = await read(PROMPT + AGAIN);
      if (complete(more) || more.length > best.length) best = more;
    } catch (e) { if (!best.length) throw e; }
  }
  return { days: planDays(best), full: complete(best), count: best.length };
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

