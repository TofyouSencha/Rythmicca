import { esc, icon, toast, confirmSheet, segmented, openSheet, gcalSwatches, gcalChip, clearDrafts, cols } from '../ui.js';
import { GCAL_COLORS } from '../settings-defaults.js';
import * as gemini from '../gemini.js';
import * as google from '../google.js';
import { download } from '../ics.js';
import { widgetHelp } from './widget.js';
import { fmt, fmtClock, toMin } from '../time.js';
import { timeInput } from '../timefield.js';
import { getState, setSettings, snapshot, importData, resetAll } from '../store.js';
import { applyEmojis } from '../logic.js';
import { PLACES, position } from '../astro.js';
import { BETA } from '../env.js';

const EMOJI_ROWS = [['commuteTo', 'Anfahrt'], ['commuteHome', 'Heimweg'], ['prep', 'Fertigmachen & Essen'], ['shift', 'Schicht'], ['winddown', 'Abschalten']];
const EMOJI_SUGGEST = { commuteTo: ['🚗', '🚌', '🚆', '🚲', '🛵', '🚶'], commuteHome: ['🏠', '🚗', '🚌', '🚆', '🚲', '🚶'], prep: ['🍳', '🥣', '☕', '🪥'], shift: ['💼', '🏥', '🏭', '🛒', '🍽️', '🧑‍💻'], winddown: ['🕯️', '🌙', '🛋️', '📵'] };

function emojiCard(s) {
  const E = s.emojis;
  return `
    <section class="card">
      <div class="card-head"><h2>Symbole</h2></div>
      <p class="muted small">Für Wege und feste Blöcke – im Plan und im Kalender. Antippen und ein Emoji eintippen oder einen Vorschlag wählen.</p>
      ${EMOJI_ROWS.map(([k, label]) => `
        <div class="emo-row">
          <label class="emo-label"><input class="emo-in" data-act="emoji" name="${k}" value="${esc(E[k])}" maxlength="8" aria-label="Symbol für ${label}"><span>${label}</span></label>
          <span class="emo-sugg">${EMOJI_SUGGEST[k].map((e) => `<button type="button" class="emo-pick ${e === E[k] ? 'on' : ''}" data-act="emojiPick" data-key="${k}" data-val="${e}" aria-label="${e}">${e}</button>`).join('')}</span>
        </div>`).join('')}
    </section>`;
}

function setEmoji(key, val) {
  const v = String(val || '').trim();
  if (!v) return;
  setSettings({ emojis: { ...getState().settings.emojis, [key]: v } });
  applyEmojis();
}

function num(name, label, value, unit = 'Min', step = 5, min = 0, max = 600) {
  return `<label class="field set-row"><span>${label}</span>
    <span class="with-unit"><input type="number" data-act="num" name="${name}" value="${value}" step="${step}" min="${min}" max="${max}"><em>${unit}</em></span></label>`;
}

// [Export-Schalter, Farbschlüssel, Bezeichnung]
const CAL_ROWS = [
  ['shift', 'shift', 'Schichten'],
  ['event', 'event', 'Termine'],
  ['commute', 'commute', 'Wege zur Arbeit'],
  ['prep', 'prep', 'Fertigmachen & Essen'],
  ['routine', null, 'Gewohnheiten'],
  ['shower', 'shower', 'Duschen'],
  ['task', 'taskImportant', 'Wichtige Aufgaben'],
  [null, 'task', 'Andere Aufgaben'],
  ['winddown', 'winddown', 'Abschalten'],
  ['bedtime', 'bedtime', 'Schlafenszeit (Erinnerung)'],
];
const COLOR_LABEL = Object.fromEntries(CAL_ROWS.filter((r) => r[1]).map((r) => [r[1], r[2]]));

function calendarCard(s) {
  const cc = s.calColors, ex = s.export;
  const rows = CAL_ROWS.map(([exp, col, label]) => {
    const left = exp
      ? `<label class="switch"><input type="checkbox" data-act="exp" name="${exp}" ${ex[exp] ? 'checked' : ''}><span>${label}</span></label>`
      : `<span class="cal-sub">${label}</span>`;
    const right = col
      ? `<button type="button" class="gchip-btn" data-act="pickColor" data-key="${col}" aria-label="Farbe für ${label}: ${GCAL_COLORS[cc[col]]?.name || ''}">${gcalChip(cc[col])}</button>`
      : `<a class="small" href="#/gewohnheiten">je Gewohnheit</a>`;
    return `<div class="cal-row ${exp ? '' : 'sub'}">${left}${right}</div>`;
  }).join('');
  return `
    <section class="card">
      <div class="card-head"><h2>${icon('calendar', 18)} Google Kalender</h2></div>
      <label class="switch"><input type="checkbox" data-act="bool" name="autoCalendar" ${s.autoCalendar ? 'checked' : ''}><span>Änderungen automatisch übertragen<br><span class="muted small">Neue Pläne und verschobene Blöcke landen nach ein paar Sekunden im Kalender „Rhythmicca“, solange du verbunden bist.</span></span></label>
      <p class="small strong cal-title">Was übernommen wird – und in welcher Farbe</p>
      <div class="cal-rows">${rows}</div>
      <button class="btn ghost" data-act="widgetHelp">${icon('widget', 16)} Widget für den Startbildschirm</button>
    </section>`;
}

function placeCard(s) {
  const p = s.place;
  const key = !p ? 'auto' : Object.keys(PLACES).find((k) => PLACES[k].name === p.name) || 'own';
  return `
    <section class="card">
      <div class="card-head"><h2>${icon('pin', 18)} Ort für Himmel und Wetter</h2></div>
      <p class="muted small">Damit Auf- und Untergang und das Wetter in der Übersicht „Heute“ stimmen. Die App speichert den Ort nur auf etwa 10 km genau.</p>
      <label class="field"><span>Ort</span><select data-act="place">
        <option value="auto" ${key === 'auto' ? 'selected' : ''}>Automatisch (${esc(position(null).name)})</option>
        ${key === 'own' ? '<option value="own" selected>Mein Standort</option>' : ''}
        ${Object.entries(PLACES).map(([k, c]) => `<option value="${k}" ${k === key ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
      </select></label>
      ${'geolocation' in navigator ? `<button class="btn ghost" data-act="locate">${icon('pin', 16)} Standort dieses Geräts verwenden</button>` : ''}
      <label class="switch gap-top"><input type="checkbox" data-act="bool" name="weather" ${s.weather !== false ? 'checked' : ''}><span>Wetter anzeigen <span class="muted">(braucht einen Ort)</span></span></label>
      <p class="muted small">Das Wetter kommt vom freien Dienst <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>. Er erfährt dabei nur den ungefähren Ort, sonst nichts aus der App.</p>
    </section>`;
}

function geminiCard() {
  const has = gemini.hasKey();
  return `
    <section class="card">
      <div class="card-head"><h2>${icon('image', 18)} Schichtplan aus Screenshot</h2></div>
      <p class="muted small">Die App liest Schichtzeiten und freie Tage aus einem Screenshot deiner Arbeits-App. Dafür nutzt sie Googles KI <strong>Gemini</strong> mit deinem eigenen, kostenlosen Schlüssel. Der Schlüssel bleibt nur auf diesem Gerät.</p>
      ${has
        ? `<p class="ok-line">${icon('check', 16)} Schlüssel gespeichert</p>
           <div class="row gap wrap"><button class="btn ghost" data-act="geminiKey">${icon('key', 16)} Schlüssel ändern</button>
           <button class="btn ghost danger-text" data-act="geminiForget">Entfernen</button></div>`
        : `<button class="btn primary" data-act="geminiKey">${icon('key', 16)} Gemini-Schlüssel eintragen</button>`}
    </section>`;
}

const autoLoginSwitch = () => `
      <label class="switch gap-top"><input type="checkbox" data-act="autoLogin" ${google.autoLogin() ? 'checked' : ''}><span>Automatisch angemeldet bleiben<br><span class="muted small">Ist die Anmeldung abgelaufen, erneuert die App sie beim Öffnen hinter dem Startbild oder wenn du sie verlässt. Gilt nur für dieses Gerät.</span></span></label>`;

export function render() {
  const s = getState().settings;
  const gs = google.getStatus();
  const sleepH = String(s.sleepHours).replace('.', ',');
  const wake = fmt(toMin(s.bedtime) + s.sleepHours * 60);

  let googleCard;
  if (BETA) {
    googleCard = `<p class="muted">In der Beta ausgeschaltet: Sie gleicht nichts ab und schreibt nichts in deinen Kalender. So bleiben deine echten Daten unberührt.</p>`;
  } else if (!google.isConfigured()) {
    googleCard = `<p class="muted">Noch nicht eingerichtet. Trage einmalig deine Google-Client-ID in <code>config.js</code> ein – Schritt für Schritt erklärt in <strong>ANLEITUNG.md</strong>. Bis dahin funktioniert alles lokal, und du kannst Wochen als .ics-Datei exportieren.</p>`;
  } else if (google.hasToken()) {
    googleCard = `<p class="ok-line">${icon('check', 16)} Verbunden${gs.last ? ` · zuletzt synchronisiert ${fmtClock(gs.last)}` : ''}</p>
      ${gs.state === 'error' ? `<p class="hint warn">${esc(gs.message)}</p>` : ''}
      <div class="row gap wrap"><button class="btn ghost" data-act="syncNow">${icon('sync', 16)} Jetzt synchronisieren</button>
      <button class="btn ghost danger-text" data-act="disconnect">Trennen</button></div>${autoLoginSwitch()}`;
  } else {
    googleCard = `<p class="muted">Verbinde dein Google-Konto: Deine Daten werden dann über einen versteckten App-Ordner in deinem Google Drive zwischen Handy und PC abgeglichen, und dein Plan landet im eigenen Kalender „Rhythmicca“.</p>
      ${google.isLinked() ? `<p class="hint">${google.autoLogin() && google.silentFailed()
        ? 'Das automatische Anmelden hat gerade nicht geklappt. Tippe einmal auf „Wieder verbinden“. Kommt das jede Woche vor, steht dein Google-Projekt noch auf „Test“. Wie du es umstellst, steht in der Anleitung.'
        : 'Die Anmeldung gilt aus Sicherheitsgründen eine Stunde. Ein Tipp genügt, um weiterzumachen.'}</p>` : ''}
      <button class="btn primary" data-act="connect">${icon('cloud', 16)} ${google.isLinked() ? 'Wieder verbinden' : 'Mit Google verbinden'}</button>${google.isLinked() ? autoLoginSwitch() : ''}`;
  }

  return `
    <header class="page-head"><p class="eyebrow">Rhythmicca</p><h1>Einstellungen</h1></header>
    ${cols('settings', { a: `
    <section class="card">
      <div class="card-head"><h2>${icon('moon', 18)} Schlaf</h2></div>
      <label class="field set-row"><span>Ziel-Schlafenszeit</span>${timeInput('bedtime', s.bedtime, 'data-act="text"')}</label>
      ${num('sleepHours', 'Schlafdauer', s.sleepHours, 'Std', 0.25, 5, 11)}
      <p class="hint">→ Aufstehen an freien Tagen um ${wake} (${sleepH} Std Schlaf).</p>
      ${num('windDown', 'Abschalten vorher', s.windDown)}
      ${num('unwindAfterWork', 'Runterkommen nach der Schicht', s.unwindAfterWork)}
      <label class="switch"><input type="checkbox" data-act="bool" name="gentleShift" ${s.gentleShift ? 'checked' : ''}><span>Sanfte Übergänge: Muss ich bald früher ins Bett, gehe ich am Vorabend schon etwas früher.</span></label>
    </section>

    <section class="card">
      <div class="card-head"><h2>💼 Arbeit</h2></div>
      ${num('commute', 'Fahrzeit (eine Strecke)', s.commute)}
      ${num('workBuffer', 'Puffer vor Schichtbeginn', s.workBuffer)}
      ${num('prep', 'Fertigmachen & Essen', s.prep)}
    </section>

    <section class="card">
      <div class="card-head"><h2>🌤 Tagesgestaltung</h2></div>
      ${num('morningSlack', 'Ruhiger Start nach dem Aufstehen', s.morningSlack)}
      ${num('gap', 'Luft zwischen Blöcken', s.gap)}
      ${num('taskMinShiftDay', 'Max. Aufgaben an Arbeitstagen', s.taskMinShiftDay, 'Min', 15)}
      ${num('taskMinFreeDay', 'Max. Aufgaben an freien Tagen', s.taskMinFreeDay, 'Min', 15)}
      <p class="small strong cal-title">Im Urlaub</p>
      <label class="switch"><input type="checkbox" data-act="bool" name="vacationHabits" ${s.vacationHabits ? 'checked' : ''}><span>Gewohnheiten einplanen</span></label>
      <label class="switch"><input type="checkbox" data-act="bool" name="vacationTasks" ${s.vacationTasks ? 'checked' : ''}><span>Aufgaben einplanen</span></label>
      <p class="muted small">Urlaub und Krankheit trägst du ein, indem du in „Woche“ oder oben auf „Heute“ den Tag antippst. An Krankheitstagen ruht immer alles.</p>
    </section>`, b: `
    <section class="card">
      <div class="card-head"><h2>${icon('cloud', 18)} Google (Sync & Kalender)</h2></div>
      ${googleCard}
    </section>

    ${emojiCard(s)}
    ${calendarCard(s)}`, c: `
    ${geminiCard()}

    <section class="card">
      <div class="card-head"><h2>Darstellung</h2></div>
      ${segmented('theme', { auto: 'Automatisch', light: 'Hell', dark: 'Dunkel' }, s.theme, 'theme')}
      <p class="small strong cal-title">Uhrzeiten</p>
      ${segmented('timeFormat', { h24: '24 Stunden (17:30)', h12: '12 Stunden (5:30 PM)' }, s.timeFormat, 'timeFormat')}
      <label class="switch gap-top"><input type="checkbox" data-act="bool" name="quickAdd" ${s.quickAdd !== false ? 'checked' : ''}><span>Plus-Knopf zum schnellen Eintragen<br><span class="muted small">Schwebt unten rechts auf jeder Seite: Aufgabe, Termin oder „Spontan geschafft“.</span></span></label>
    </section>

    ${placeCard(s)}

    <section class="card">
      <div class="card-head"><h2>Daten</h2></div>
      <p class="muted small">Alles liegt auf deinem Gerät${google.isLinked() ? ' und in deinem Google Drive' : ''}. Niemand sonst hat Zugriff. Mehr dazu in der <a href="datenschutz.html">Datenschutzerklärung</a>.</p>
      <div class="row gap wrap">
        <button class="btn ghost" data-act="exportJson">Sicherung herunterladen</button>
        <label class="btn ghost file-btn">Sicherung laden<input type="file" accept="application/json" data-act="importJson" hidden></label>
        <button class="btn ghost danger-text" data-act="reset">Alles zurücksetzen</button>
      </div>
    </section>` })}
    <p class="muted small center">Rhythmicca${BETA ? " Beta" : ""} · v1.24 · <a href="datenschutz.html">Datenschutz</a></p>`;
}

export const handlers = {
  change: {
    num: (el) => {
      const v = Number(el.value);
      if (Number.isFinite(v)) setSettings({ [el.name]: v });
    },
    text: (el) => { if (el.value) setSettings({ [el.name]: el.value }); },
    bool: (el) => setSettings({ [el.name]: el.checked }),
    autoLogin: (el) => google.setAutoLogin(el.checked),
    place: (el) => {
      if (el.value === 'auto') setSettings({ place: null });
      else if (PLACES[el.value]) setSettings({ place: { ...PLACES[el.value] } });
    },
    emoji: (el) => setEmoji(el.name, el.value),
    exp: (el) => setSettings({ export: { ...getState().settings.export, [el.name]: el.checked } }),
    importJson: async (el) => {
      const f = el.files?.[0];
      if (!f) return;
      try {
        const data = JSON.parse(await f.text());
        if (!data.settings || !data.routines) throw new Error('Keine Rhythmicca-Sicherung');
        if (await confirmSheet('Sicherung laden?', 'Die Sicherung wird mit deinen aktuellen Daten zusammengeführt (neuere Einträge gewinnen).', 'Laden')) {
          importData(data);
          toast('Sicherung geladen ✓');
        }
      } catch (e) { toast(`Konnte nicht laden: ${e.message}`); }
    },
  },
  click: {
    theme: (el) => setSettings({ theme: el.dataset.val }),
    timeFormat: (el) => setSettings({ timeFormat: el.dataset.val }),
    locate: async (el) => {
      el.disabled = true;
      try {
        const { coords } = await new Promise((ok, no) => navigator.geolocation.getCurrentPosition(ok, no, { timeout: 15_000, maximumAge: 3_600_000 }));
        const r = (v) => Math.round(v * 10) / 10; // ca. 10 km genügen
        setSettings({ place: { lat: r(coords.latitude), lon: r(coords.longitude), name: 'Mein Standort' } });
        toast('Standort übernommen ✓');
      } catch (e) {
        toast(e.code === 1 ? 'Standort nicht freigegeben. Du kannst auch eine Stadt aus der Liste wählen.' : 'Standort nicht gefunden. Wähle bitte eine Stadt aus der Liste.');
      }
    },
    emojiPick: (el) => setEmoji(el.dataset.key, el.dataset.val),
    pickColor: (el) => {
      const key = el.dataset.key;
      const cur = getState().settings.calColors;
      openSheet({
        title: `Farbe: ${COLOR_LABEL[key] || ''}`,
        body: `<p class="muted small">So erscheinen diese Einträge in Google Kalender. „Kalenderfarbe“ übernimmt die Farbe des Kalenders „Rhythmicca“.</p>
          ${gcalSwatches('pick', cur[key])}`,
        handlers: { click: { pick: (b, _, { close }) => {
          setSettings({ calColors: { ...cur, [key]: b.dataset.val } });
          close();
        } } },
      });
    },
    widgetHelp: () => widgetHelp(),
    geminiKey: () => gemini.keySheet(),
    geminiForget: async () => {
      if (await confirmSheet('Schlüssel entfernen?', 'Der Gemini-Schlüssel wird von diesem Gerät gelöscht. Den Schlüssel selbst kannst du in Google AI Studio löschen.', 'Entfernen', true)) gemini.setKey('');
    },
    connect: async () => {
      try { await google.connect(); toast('Verbunden ✓'); await google.syncNow(); window.dispatchEvent(new Event('rhythmus:refresh')); }
      catch (e) { toast(e.message); }
    },
    disconnect: async () => {
      if (await confirmSheet('Google trennen?', 'Deine Daten bleiben auf diesem Gerät und in deinem Drive erhalten. Der Kalender „Rhythmicca“ bleibt bestehen.', 'Trennen')) google.disconnect();
    },
    syncNow: async () => { if (await google.syncNow()) toast('Synchronisiert ✓'); },
    exportJson: () => download(`rhythmus-sicherung-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(snapshot(), null, 1), 'application/json'),
    reset: async () => {
      if (await confirmSheet('Alles zurücksetzen?', 'Löscht alle Schichten, Pläne, Aufgaben und Rückblick-Daten auf diesem Gerät. Lade vorher eine Sicherung herunter, wenn du unsicher bist. Das lässt sich nicht rückgängig machen.' + (google.isLinked() ? ' Achtung: Solange Google verbunden ist, holt der nächste Abgleich deine Daten aus Drive zurück. Trenne Google vorher, wenn du neu anfangen willst.' : ''), 'Zurücksetzen', true)) {
        resetAll();
        clearDrafts();
        toast('Zurückgesetzt');
      }
    },
  },
};
