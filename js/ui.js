// Kleine UI-Bausteine: Escaping, Icons, Bottom-Sheets, Toasts.
import { GCAL_COLORS } from './settings-defaults.js';
import { PREFIX } from './env.js';

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const P = {
  today: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  week: '<rect x="3" y="4.5" width="18" height="16" rx="3"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/>',
  habits: '<path d="M12 21s-7-4.4-7-10.2A4.3 4.3 0 0 1 12 8a4.3 4.3 0 0 1 7 2.8C19 16.6 12 21 12 21z"/>',
  tasks: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="m8 12 3 3 5-6"/>',
  review: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  up: '<path d="m6 15 6-6 6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  grip: '<path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" stroke-width="2.6"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  sync: '<path d="M21 12a9 9 0 0 1-15.5 6.2L3 16M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M3 21v-5h5"/>',
  cloud: '<path d="M7 18a4.5 4.5 0 0 1-.5-9 6 6 0 0 1 11.6 1.5A3.8 3.8 0 0 1 17.5 18z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M4 4l16 16M9.9 5.8a9 9 0 0 1 2.1-.3c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-2.9 3.6M6.2 7.4A17 17 0 0 0 2.5 12S6 18.5 12 18.5a9 9 0 0 0 4.1-1M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  calendar: '<rect x="3" y="4.5" width="18" height="16" rx="3"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4M8 14h3"/>',
  shuffle: '<path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M5 7l1 13h12l1-13M9 7V4h6v3"/>',
  alert: '<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
  image: '<rect x="3" y="3.5" width="18" height="17" rx="3"/><circle cx="9" cy="9.5" r="1.8"/><path d="m4 18 5-5 3.5 3.5L15 14l5 4.5"/>',
  drop: '<path d="M12 3.5s-6 6.6-6 10.8a6 6 0 0 0 12 0C18 10.1 12 3.5 12 3.5z"/>',
  widget: '<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="17" height="7" rx="2"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z"/>',
  pin: '<path d="M12 21s7-6.2 7-11.3A7 7 0 0 0 5 9.7C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.8" r="2.4"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13 7 4 4"/>',
  timer: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.5 1.5M9.5 2.5h5"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3M15 8l2 2"/>',
  isle: '<path d="M2.5 15 12 10.5 21.5 15 12 19.5z"/><path d="M12 15V7.5M12 10c0-3 1.7-4.8 4.6-4.8 0 3-1.7 4.8-4.6 4.8zM12 8.3C12 5.8 10.4 4.3 7.8 4.3c0 2.5 1.6 4 4.2 4z"/>',
  sparkle: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',
};

export function icon(name, size = 20) {
  return `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;
}

// ---------- Sheets (Dialoge, die von unten hochfahren) ----------

// Nicht gespeicherte Eingaben: Wird ein Sheet ohne Speichern geschlossen (daneben getippt,
// ✕, Esc, Zurück), bleiben sie auf diesem Gerät liegen und lassen sich beim nächsten Öffnen
// zurückholen. Nach 7 Tagen verfallen sie.
const DRAFT_KEY = `${PREFIX}drafts`;
const DRAFT_TTL = 7 * 864e5;

function readDrafts() {
  try {
    const all = JSON.parse(localStorage.getItem(DRAFT_KEY) || '{}');
    return Object.fromEntries(Object.entries(all).filter(([, d]) => Date.now() - d.at < DRAFT_TTL));
  } catch { return {}; }
}

function writeDraft(key, data) {
  const all = readDrafts();
  if (data) all[key] = { ...data, at: Date.now() }; else delete all[key];
  try { localStorage.setItem(DRAFT_KEY, JSON.stringify(all)); } catch (e) { console.warn('Entwurf nicht gespeichert', e); }
}

export function clearDrafts() { localStorage.removeItem(DRAFT_KEY); }

const draftFields = (root) => [...root.querySelectorAll('[name]')].filter((el) => !['password', 'file'].includes(el.type));

/**
 * Öffnet ein Sheet. `handlers` = { click: {act: fn}, change: {...}, submit: {...} },
 * angesprochen über data-act="name" an Elementen im Sheet. `close` in den Handlern heißt
 * "fertig"; alles andere (daneben tippen, ✕, Esc) verwirft die Eingaben.
 *
 * `draft` macht verworfene Eingaben wiederherstellbar: { key, get, set, html, after }.
 * Felder mit `name` werden automatisch gemerkt. Für Auswahl-Knöpfe liefert `get()` den
 * Zustand, `set(state)` setzt ihn, `html()` baut den Inhalt damit neu auf, und `after(dlg)`
 * läuft, wenn auch die Felder wieder gefüllt sind.
 */
export function openSheet({ title, body, handlers = {}, onClose, wide = false, cls = '', draft = null }) {
  const dlg = document.createElement('dialog');
  dlg.className = `sheet ${wide ? 'wide' : ''} ${cls}`;
  dlg.innerHTML = `
    <div class="sheet-inner">
      <header class="sheet-head">
        <h2>${esc(title)}</h2>
        <button class="icon-btn" data-act="__close" aria-label="Schließen">${icon('close')}</button>
      </header>
      <div class="sheet-body">${body}</div>
    </div>`;
  document.body.appendChild(dlg);
  const bodyEl = dlg.querySelector('.sheet-body');
  const snap = () => ({
    fields: Object.fromEntries(draftFields(bodyEl).map((el) => [el.name, el.type === 'checkbox' ? el.checked : el.value])),
    state: draft?.get?.() ?? null,
  });
  let closing = false;
  const hide = () => {
    closing = true;
    dlg.classList.add('closing');
    setTimeout(() => dlg.close(), 160);
  };
  // Auch wenn der Browser das Fenster selbst schließt (Zurück-Geste)
  dlg.addEventListener('close', () => { dlg.remove(); onClose?.(); }, { once: true });
  const close = () => {
    if (closing) return;
    if (draft) writeDraft(draft.key, null);
    hide();
  };
  let initial = null;
  let restored = false;
  const dismiss = () => {
    if (closing) return;
    if (draft) {
      const now = snap();
      if (JSON.stringify(now) !== initial) {
        writeDraft(draft.key, now);
        toast('Nicht gespeichert. Beim nächsten Öffnen kannst du deine Eingaben wiederherstellen.');
      } else if (restored) writeDraft(draft.key, null);
    }
    hide();
  };
  const restore = () => {
    const d = readDrafts()[draft.key];
    dlg.querySelector('.draft-bar')?.remove();
    if (!d) return;
    if (d.state != null) draft.set?.(d.state);
    if (draft.html) bodyEl.innerHTML = draft.html();
    for (const el of draftFields(bodyEl)) {
      if (!(el.name in d.fields)) continue;
      if (el.type === 'checkbox') el.checked = d.fields[el.name]; else el.value = d.fields[el.name];
    }
    draft.after?.(dlg);
    restored = true;
  };
  if (draft) {
    initial = JSON.stringify(snap());
    if (readDrafts()[draft.key]) {
      bodyEl.insertAdjacentHTML('beforebegin', `<div class="draft-bar">
        <span>Deine letzten Eingaben wurden nicht gespeichert.</span>
        <button type="button" class="btn small" data-act="__restore">${icon('undo', 15)} Wiederherstellen</button>
        <button type="button" class="icon-btn" data-act="__forget" aria-label="Letzte Eingaben verwerfen">${icon('trash', 16)}</button>
      </div>`);
    }
  }
  // Nur schließen, wenn der Klick auch außerhalb begonnen hat (nicht beim Markieren von Text)
  let downOutside = false;
  dlg.addEventListener('pointerdown', (e) => { downOutside = e.target === dlg; });
  const route = (type) => (e) => {
    const el = e.target.closest('[data-act]');
    if (type === 'click' && e.target === dlg) { if (downOutside) dismiss(); return; }
    if (!el || !dlg.contains(el)) return;
    const act = el.dataset.act;
    if (type === 'click' && act === '__close') { dismiss(); return; }
    if (type === 'click' && act === '__restore') { restore(); return; }
    if (type === 'click' && act === '__forget') { writeDraft(draft.key, null); dlg.querySelector('.draft-bar')?.remove(); return; }
    const fn = handlers[type]?.[act];
    if (fn && type === 'submit') e.preventDefault();
    if (fn && !closing) fn(el, e, { close, dlg }); // geht schon zu: kein zweites Speichern durch Doppeltippen
  };
  dlg.addEventListener('click', route('click'));
  dlg.addEventListener('change', route('change'));
  dlg.addEventListener('input', route('input'));
  dlg.addEventListener('submit', route('submit'));
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); dismiss(); });
  dlg.showModal();
  const first = dlg.querySelector('[autofocus]');
  if (first) first.focus();
  return { close, dlg };
}

export function confirmSheet(title, text, okLabel = 'OK', danger = false) {
  return new Promise((resolve) => {
    let result = false;
    openSheet({
      title,
      body: `<p class="muted">${esc(text)}</p>
        <div class="row end gap">
          <button class="btn ghost" data-act="no">Abbrechen</button>
          <button class="btn ${danger ? 'danger' : 'primary'}" data-act="yes">${esc(okLabel)}</button>
        </div>`,
      handlers: { click: { no: (_, __, { close }) => close(), yes: (_, __, { close }) => { result = true; close(); } } },
      onClose: () => resolve(result),
    });
  });
}

/** Nur das erste Symbol (höchstens zwei). Manche bestehen aus vielen Zeichen: 👨‍👩‍👧 */
export function emojiOf(text, max = 2) {
  const s = String(text || '').trim();
  return (globalThis.Intl?.Segmenter ? [...new Intl.Segmenter('de', { granularity: 'grapheme' }).segment(s)].map((x) => x.segment) : [...s]).slice(0, max).join('');
}

let toastTimer = null;
/** Kurze Meldung. `action` = { label, run } zeigt dazu einen Knopf, z. B. „Rückgängig“. */
export function toast(msg, action = null) {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.setAttribute('role', 'status');
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.toggle('has-act', !!action);
  const hide = () => el.classList.remove('show', 'has-act');
  if (action) {
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: action.label });
    b.addEventListener('click', () => { hide(); action.run(); });
    el.append(' ', b);
  }
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hide, action ? 6000 : 2600);
}

/** In einer Auswahl genau das angetippte Element markieren (alle mit demselben data-act) */
export function pick(el) {
  el.closest('.sheet-body').querySelectorAll(`[data-act="${el.dataset.act}"]`).forEach((x) => {
    x.classList.toggle('on', x === el);
    for (const a of ['aria-checked', 'aria-pressed']) if (x.hasAttribute(a)) x.setAttribute(a, x === el);
  });
}

/** Segmentierte Auswahl */
export function segmented(name, options, value, act = 'seg') {
  return `<div class="seg" role="radiogroup">${Object.entries(options).map(([k, label]) =>
    `<button type="button" role="radio" aria-checked="${k === String(value)}" class="${k === String(value) ? 'on' : ''}" data-act="${act}" data-name="${esc(name)}" data-val="${esc(k)}">${label}</button>`).join('')}</div>`;
}

/** Auswahl einer Google-Kalender-Farbe (Farbkreise wie in Google Kalender) */
export function gcalSwatches(act, value, { name = '', withDefault = true } = {}) {
  return `<div class="gcal-sw" role="radiogroup">${Object.entries(GCAL_COLORS)
    .filter(([id]) => withDefault || id !== '0')
    .map(([id, c]) => `<button type="button" role="radio" aria-checked="${id === String(value)}" class="gsw ${id === String(value) ? 'on' : ''} ${c.hex ? '' : 'auto'}"
      style="${c.hex ? `--g:${c.hex}` : ''}" data-act="${act}" data-name="${esc(name)}" data-val="${id}" title="${esc(c.name)}" aria-label="${esc(c.name)}"></button>`).join('')}</div>`;
}

/** Farbpunkt + Name, z. B. für Einstellungszeilen */
export function gcalChip(id) {
  const c = GCAL_COLORS[String(id)] || GCAL_COLORS['0'];
  return `<span class="gchip"><span class="gdot ${c.hex ? '' : 'auto'}" style="${c.hex ? `--g:${c.hex}` : ''}"></span>${esc(c.name)}</span>`;
}
