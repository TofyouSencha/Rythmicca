import { esc, icon, toast, confirmSheet, segmented, openSheet, gcalSwatches, gcalChip, clearDrafts, emojiOf } from '../ui.js';
import { GCAL_COLORS } from '../settings-defaults.js';
import * as gemini from '../gemini.js';
import { wrongShifts } from '../shiftcheck.js';
import * as google from '../google.js';
import { download } from '../ics.js';
import { clear as clearTimer } from './timer.js';
import { arrangeSheet, arrangeBtn, columnsHtml } from './arrange.js';
import { widgetHelp } from './widget.js';
import { fmt, fmtClock, fmtDateShort, today, toMin, iso } from '../time.js';
import { timeInput } from '../timefield.js';
import { getState, putMany, setSettings, snapshot, importData, resetAll, list } from '../store.js';
import { applyEmojis, setWorkToSleep, setBedStack, calDefault, itemInCalendar, setItemCalendar, setKindCalendar, nextOf, repeatText } from '../logic.js';
import { workToSleep } from '../planner.js';
import { SHIFT_DEFAULTS, CAL_LABEL } from './common.js';
import { PLACES, position } from '../astro.js';
import { BETA, PREFIX } from '../env.js';
import { gameOn, setGame, resetGame } from '../spiel.js';

const EMOJI_ROWS = [['commuteTo', 'Anfahrt'], ['commuteHome', 'Heimweg'], ['prep', 'Fertigmachen & Essen'], ['shift', 'Schicht'], ['winddown', 'Abschalten']];
const EMOJI_SUGGEST = { commuteTo: ['🚗', '🚌', '🚆', '🚲', '🛵', '🚶'], commuteHome: ['🏠', '🚗', '🚌', '🚆', '🚲', '🚶'], prep: ['🍳', '🥣', '☕', '🪥'], shift: ['💼', '🏥', '🏭', '🛒', '🍽️', '🧑‍💻'], winddown: ['🕯️', '🌙', '🛋️', '📵'] };

/** Karte, die erst auf Tipp aufklappt: für alles, was man selten braucht */
const foldCard = (key, title, body, open = false) => `
    <details class="card fold-card" data-keep="set-${key}" ${open ? 'open' : ''}>
      <summary class="card-head"><h2>${title}</h2></summary>
      <div class="fold-body">${body}</div>
    </details>`;

function emojiCard(s) {
  const E = s.emojis;
  return foldCard('symbole', 'Symbole', `
      ${EMOJI_ROWS.map(([k, label]) => `
        <div class="emo-row">
          <label class="emo-label"><input class="emo-in" data-act="emoji" name="${k}" value="${esc(E[k])}" maxlength="24" aria-label="Symbol für ${label}"><span>${label}</span></label>
          <span class="emo-sugg">${EMOJI_SUGGEST[k].map((e) => `<button type="button" class="emo-pick ${e === E[k] ? 'on' : ''}" data-act="emojiPick" data-key="${k}" data-val="${e}" aria-label="${e}">${e}</button>`).join('')}</span>
        </div>`).join('')}`);
}

function setEmoji(key, val) {
  const v = emojiOf(val);
  if (!v) return;
  setSettings({ emojis: { ...getState().settings.emojis, [key]: v } });
  applyEmojis();
}

function num(name, label, value, unit = 'Min', step = 5, min = 0, max = 600) {
  return `<label class="field set-row"><span>${label}</span>
    <span class="with-unit"><input type="number" data-act="num" name="${name}" value="${value}" step="${step}" min="${min}" max="${max}"><em>${unit}</em></span></label>`;
}

// [Export-Schalter, Farbschlüssel, Bezeichnung]
const COLOR_KEY = { routine: null, task: 'taskImportant', taskRest: 'task' }; // sonst heißen beide gleich
const CAL_ROWS = Object.entries(CAL_LABEL).map(([key, label]) => [key, key in COLOR_KEY ? COLOR_KEY[key] : key, label]);
const COLOR_LABEL = Object.fromEntries(CAL_ROWS.filter((r) => r[1]).map((r) => [r[1], r[2]]));

/** Gewohnheiten, Aufgaben und Termine einer Art, die noch anstehen: [Art, Einträge] */
function calItems(key) {
  const t = today();
  if (key === 'routine') return ['routine', list('routines').filter((r) => r.active).map((r) => ({ r, name: `${r.emoji || ''} ${r.name}` }))];
  if (key === 'event') {
    return ['event', list('events').map((r) => ({ r, at: r.repeat ? nextOf(r) : r.date >= t && r.date })).filter((x) => x.at)
      .sort((a, b) => a.at.localeCompare(b.at)).map(({ r, at }) => ({ r, name: `${r.emoji || '📅'} ${r.title}`, sub: r.repeat ? repeatText(r) : fmtDateShort(at) }))];
  }
  if (key === 'task' || key === 'taskRest') return ['task', list('tasks').filter((x) => !x.done && !!x.important === (key === 'task')).map((r) => ({ r, name: r.title }))];
  return [null, []];
}

/** Aufklappbare Liste unter einer Art: Jeder Eintrag lässt sich einzeln an- oder abwählen */
function calEach(key) {
  const [kind, items] = calItems(key);
  if (!items.length) return '';
  const on = items.filter((x) => itemInCalendar(kind, x.r)).length;
  return `<details class="cal-each" data-keep="cal-${key}"><summary>Einzeln auswählen <span>${on} von ${items.length}</span></summary>
    ${items.map((x) => `<label class="switch"><input type="checkbox" data-act="calOne" data-val="${kind}" data-id="${x.r.id}" ${itemInCalendar(kind, x.r) ? 'checked' : ''}><span>${esc(x.name)}${x.sub ? `<br><span class="muted small">${esc(x.sub)}</span>` : ''}</span></label>`).join('')}
  </details>`;
}

function calendarCard(s) {
  const cc = s.calColors;
  const rows = CAL_ROWS.map(([exp, col, label]) => {
    const on = calDefault(exp === 'taskRest' ? 'task' : exp, { important: exp === 'task' });
    const left = `<label class="switch"><input type="checkbox" data-act="exp" name="${exp}" ${on ? 'checked' : ''}><span>${label}</span></label>`;
    const right = col
      ? `<button type="button" class="gchip-btn" data-act="pickColor" data-key="${col}" aria-label="Farbe für ${label}: ${GCAL_COLORS[cc[col]]?.name || ''}">${gcalChip(cc[col])}</button>`
      : `<a class="small" href="#/gewohnheiten">je Gewohnheit</a>`;
    return `<div class="cal-item"><div class="cal-row">${left}${right}</div>${calEach(exp)}</div>`;
  }).join('');
  return foldCard('kalender', `${icon('calendar', 18)} Google Kalender`, `
      <label class="switch"><input type="checkbox" data-act="bool" name="autoCalendar" ${s.autoCalendar ? 'checked' : ''}><span>Änderungen automatisch übertragen</span></label>
      <p class="small strong cal-title">Was in deinen Kalender kommt</p>
      <div class="cal-rows">${rows}</div>
      <button class="btn ghost" data-act="widgetHelp">${icon('widget', 16)} Widget für den Startbildschirm</button>`);
}

function placeCard(s) {
  const p = s.place;
  const key = !p ? 'auto' : Object.keys(PLACES).find((k) => PLACES[k].name === p.name) || 'own';
  return `
    ${foldCard('ort', `${icon('pin', 18)} Ort für Himmel und Wetter`, `
      <label class="field"><span>Ort</span><select data-act="place">
        <option value="auto" ${key === 'auto' ? 'selected' : ''}>Automatisch (${esc(position(null).name)})</option>
        ${key === 'own' ? '<option value="own" selected>Mein Standort</option>' : ''}
        ${Object.entries(PLACES).map(([k, c]) => `<option value="${k}" ${k === key ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
      </select></label>
      ${'geolocation' in navigator ? `<button class="btn ghost" data-act="locate">${icon('pin', 16)} Standort dieses Geräts verwenden</button>` : ''}
      <label class="switch gap-top"><input type="checkbox" data-act="bool" name="weather" ${s.weather !== false ? 'checked' : ''}><span>Wetter anzeigen</span></label>
      <label class="switch"><input type="checkbox" data-act="bool" name="meteors" ${s.meteors !== false ? 'checked' : ''}><span>Bei vielen Sternschnuppen Bescheid geben<br><span class="muted small">Auf „Heute“, in der Woche und als Erinnerung im Google Kalender</span></span></label>
      <p class="muted small">Ort auf etwa 10 km genau, Wetter von <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>.</p>`)}`;
}

function geminiCard() {
  const has = gemini.hasKey();
  return `
    ${foldCard('screenshot', `${icon('image', 18)} Schichtplan aus Screenshot`, `
      <p class="muted small">Mit deinem kostenlosen Gemini-Schlüssel. Er bleibt auf diesem Gerät.</p>
      ${has
        ? `<p class="ok-line">${icon('check', 16)} Schlüssel gespeichert</p>
           <div class="row gap wrap"><button class="btn ghost" data-act="geminiKey">${icon('key', 16)} Schlüssel ändern</button>
           <button class="btn ghost danger-text" data-act="geminiForget">Entfernen</button></div>`
        : `<button class="btn primary" data-act="geminiKey">${icon('key', 16)} Gemini-Schlüssel eintragen</button>`}
      <p class="gap-top"><button class="btn ghost" data-act="shiftCheck">${icon('check', 16)} Eingetragene Schichten prüfen</button></p>`)}`;
}

/** Eine Zeile dazu, ob sich die Anmeldung von selbst erneuert. Bei einer Absage steht dort Googles Grund. */
function renewLine() {
  const r = google.autoLogin() && google.lastRenewal();
  if (!r) return '';
  const at = `${today(r.t) === today() ? 'heute' : fmtDateShort(today(r.t))}, ${fmtClock(r.t)}`;
  return `<p class="muted small gap-top">${!r.error ? `Von selbst erneuert: ${at}` : r.error === 'timeout' ? `Google hat nicht geantwortet: ${at}` : `Google hat das Erneuern abgelehnt: ${at} (${esc(r.error)})`}</p>`;
}

const autoLoginSwitch = () => `${renewLine()}
      <label class="switch gap-top"><input type="checkbox" data-act="autoLogin" ${google.autoLogin() ? 'checked' : ''}><span>Automatisch angemeldet bleiben<br><span class="muted small">auf diesem Gerät</span></span></label>`;

/** Mittlere Zeit bis zum ersten Bild bei den letzten Starts (js/app.js noteStart) */
function startTime() {
  let all = [];
  try { all = JSON.parse(localStorage.getItem(`${PREFIX}starts`) || '[]').sort((a, b) => a - b); } catch { /* egal */ }
  return all.length ? ` · öffnet in ${(all[Math.floor(all.length / 2)] / 1000).toFixed(2).replace('.', ',')} s` : '';
}

export function render() {
  const s = getState().settings;
  const gs = google.getStatus();
  const wake = fmt(toMin(s.bedtime) + s.sleepHours * 60);
  const lateEnd = toMin(SHIFT_DEFAULTS.late.end);

  let googleCard;
  if (BETA) {
    googleCard = `<p class="muted">In der Beta aus. Deine echten Daten bleiben unberührt.</p>`;
  } else if (!google.isConfigured()) {
    googleCard = `<p class="muted">Noch nicht eingerichtet (siehe ANLEITUNG.md). Alles funktioniert auch so.</p>`;
  } else if (google.hasToken()) {
    googleCard = `<p class="ok-line">${icon('check', 16)} Verbunden${gs.last ? ` · zuletzt synchronisiert ${fmtClock(gs.last)}` : ''}</p>
      ${gs.state === 'error' ? `<p class="hint warn">${esc(gs.message)}</p>` : ''}
      <div class="row gap wrap"><button class="btn ghost" data-act="syncNow">${icon('sync', 16)} Jetzt synchronisieren</button>
      <button class="btn ghost danger-text" data-act="disconnect">Trennen</button></div>${autoLoginSwitch()}`;
  } else {
    googleCard = `<p class="muted">Gleicht Handy und PC ab und trägt deinen Plan in den Kalender „Rhythmicca“ ein.</p>
      ${google.isLinked() ? `<p class="hint">${google.autoLogin() && google.silentFailed()
        ? 'Ein Tipp verbindet wieder. Passiert das jede Woche, hilft die Anleitung.'
        : 'Ein Tipp verbindet wieder.'}</p>` : ''}
      <button class="btn primary" data-act="connect">${icon('cloud', 16)} ${google.isLinked() ? 'Wieder verbinden' : 'Mit Google verbinden'}</button>${google.isLinked() ? autoLoginSwitch() : ''}`;
  }

  return `
    <header class="page-head row between"><div><p class="eyebrow">Rhythmicca</p><h1>Einstellungen</h1></div>${arrangeBtn()}</header>
    ${columnsHtml('settings', { sleep: foldCard('schlaf', `${icon('moon', 18)} Schlaf`, `
      <label class="field set-row"><span>Ziel-Schlafenszeit</span>${timeInput('bedtime', s.bedtime, 'data-act="text"')}</label>
      ${num('sleepHours', 'Schlafdauer', s.sleepHours, 'Std', 0.25, 5, 11)}
      <p class="hint">→ Aufstehen an freien Tagen um ${wake}</p>
      ${num('windDown', 'Abschalten vorher', s.windDown)}
      ${num('workToSleep', 'Zeit zwischen Arbeit und Schlaf', workToSleep(s), 'Min', 15, 0, 240)}
      <p class="hint">→ Nach Arbeit bis ${fmt(lateEnd)} schläfst du frühestens um ${fmt(lateEnd + Math.max(s.commute, workToSleep(s)))}</p>
      <label class="switch"><input type="checkbox" data-act="bool" name="gentleShift" ${s.gentleShift ? 'checked' : ''}><span>Sanfte Übergänge bei Schichtwechseln</span></label>
      <label class="switch"><input type="checkbox" data-act="bedStack" name="bedStack" ${s.bedStack ? 'checked' : ''}><span>Mehrere Gewohnheiten vor dem Schlafen nacheinander</span></label>`),

    work: foldCard('arbeit', `💼 Arbeit`, `
      ${num('commute', 'Fahrzeit (eine Strecke)', s.commute)}
      ${num('workBuffer', 'Puffer vor Schichtbeginn', s.workBuffer)}
      ${num('prep', 'Fertigmachen & Essen', s.prep)}`),

    day: foldCard('tag', `🌤 Tagesgestaltung`, `
      ${num('morningSlack', 'Ruhiger Start nach dem Aufstehen', s.morningSlack)}
      ${num('gap', 'Luft zwischen Blöcken', s.gap)}
      ${num('taskMinShiftDay', 'Max. Aufgaben an Arbeitstagen', s.taskMinShiftDay, 'Min', 15)}
      ${num('taskMinFreeDay', 'Max. Aufgaben an freien Tagen', s.taskMinFreeDay, 'Min', 15)}
      <p class="small strong cal-title">Im Urlaub</p>
      <label class="switch"><input type="checkbox" data-act="bool" name="vacationHabits" ${s.vacationHabits ? 'checked' : ''}><span>Gewohnheiten einplanen</span></label>
      <label class="switch"><input type="checkbox" data-act="bool" name="vacationTasks" ${s.vacationTasks ? 'checked' : ''}><span>Aufgaben einplanen</span></label>`),

    google: foldCard('google', `${icon('cloud', 18)} Google (Sync & Kalender)`, `
      ${googleCard}`, google.isConfigured() && !BETA && !google.hasToken()),

    emojis: emojiCard(s), calendar: calendarCard(s), gemini: geminiCard(), place: placeCard(s),

    look: foldCard('darstellung', `Darstellung`, `
      ${segmented('theme', { auto: 'Automatisch', light: 'Hell', dark: 'Dunkel' }, s.theme, 'theme')}
      <p class="small strong cal-title">Uhrzeiten</p>
      ${segmented('timeFormat', { h24: '24 Stunden (17:30)', h12: '12 Stunden (5:30 PM)' }, s.timeFormat, 'timeFormat')}
      <label class="switch gap-top"><input type="checkbox" data-act="bool" name="quickAdd" ${s.quickAdd !== false ? 'checked' : ''}><span>Plus-Knopf zum schnellen Eintragen</span></label>
      ${BETA ? `<label class="switch"><input type="checkbox" data-act="game" ${gameOn() ? 'checked' : ''}><span>Spiel zeigen</span></label>` : ''}`),

    data: foldCard('daten', `Daten`, `
      <p class="muted small">Alles liegt auf deinem Gerät${google.isLinked() ? ' und in deinem Google Drive' : ''}. Niemand sonst hat Zugriff.</p>
      <div class="row gap wrap">
        <button class="btn ghost" data-act="exportJson">Sicherung herunterladen</button>
        <label class="btn ghost file-btn">Sicherung laden<input type="file" accept="application/json" data-act="importJson" hidden></label>
        <button class="btn ghost danger-text" data-act="reset">Alles zurücksetzen</button>
      </div>`) })}
    <p class="muted small center">Rhythmicca${BETA ? " Beta" : ""} · v1.53${startTime()} · <a href="datenschutz.html">Datenschutz</a></p>`;
}

export const handlers = {
  change: {
    game: (el) => { setGame(el.checked); },
    num: (el) => {
      if (el.value.trim() === '' || !Number.isFinite(Number(el.value))) return; // leer: Der alte Wert kommt zurück
      const v = Math.max(Number(el.min), Math.min(Number(el.max), Number(el.value)));
      if (el.name === 'workToSleep') {
        if (setWorkToSleep(Math.round(v))) toast('Plan angepasst ✓');
      } else setSettings({ [el.name]: el.name === 'sleepHours' ? Math.round(v * 4) / 4 : Math.round(v) });
    },
    text: (el) => { if (el.value) setSettings({ [el.name]: el.value }); },
    bedStack: (el) => { if (setBedStack(el.checked)) toast('Plan angepasst ✓'); },
    bool: (el) => setSettings({ [el.name]: el.checked }),
    autoLogin: (el) => google.setAutoLogin(el.checked),
    place: (el) => {
      if (el.value === 'auto') setSettings({ place: null });
      else if (PLACES[el.value]) setSettings({ place: { ...PLACES[el.value] } });
    },
    emoji: (el) => setEmoji(el.name, el.value),
    exp: (el) => setKindCalendar(el.name, el.checked),
    calOne: (el) => setItemCalendar(el.dataset.val, el.dataset.id, el.checked),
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
    arrange: () => arrangeSheet('settings'),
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
        body: `<p class="muted small">„Kalenderfarbe“ = Farbe des Kalenders „Rhythmicca“.</p>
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
    shiftCheck: async () => {
      const wrong = wrongShifts(getState()), back = wrong.filter((x) => x.fix).length;
      if (!wrong.length) { toast('Keine falschen freien Tage gefunden ✓'); return; }
      const day = (d) => `${fmtDateShort(d)} ${d.slice(0, 4)}`;
      const text = `${wrong.length} Tage zwischen ${day(wrong[0].date)} und ${day(wrong.at(-1).date)} kommen aus einem falsch gelesenen Screenshot. ${back ? `${back === 1 ? 'Eine echte Schicht steht' : `${back} echte Schichten stehen`} noch in deinen Wochenplänen und ${back === 1 ? 'kommt' : 'kommen'} zurück, die übrigen Einträge werden entfernt.` : 'Sie werden entfernt.'}`;
      if (!await confirmSheet('Falsche Tage gefunden', text, 'Reparieren')) return;
      const before = wrong.map(({ date }) => [date, { ...getState().shifts[date] }]);
      putMany('shifts', wrong.map(({ date, fix }) => [date, fix ? { ...fix, deleted: false } : { deleted: true }]));
      toast('Repariert ✓', { label: 'Rückgängig', run: () => putMany('shifts', before.map(([date, { type, start, end }]) => [date, { type, start, end, deleted: false }])) });
    },
    connect: async () => {
      try { await google.connect(); toast('Verbunden ✓'); await google.syncNow(); window.dispatchEvent(new Event('rhythmus:refresh')); }
      catch (e) { toast(e.message); }
    },
    disconnect: async () => {
      if (await confirmSheet('Google trennen?', 'Deine Daten bleiben auf diesem Gerät und in deinem Drive erhalten. Der Kalender „Rhythmicca“ bleibt bestehen.', 'Trennen')) google.disconnect();
    },
    syncNow: async () => { if (await google.syncNow()) toast('Synchronisiert ✓'); },
    exportJson: () => download(`rhythmicca-sicherung-${iso(new Date())}.json`, JSON.stringify(snapshot(), null, 1), 'application/json'),
    reset: async () => {
      if (await confirmSheet('Alles zurücksetzen?', 'Löscht alle Schichten, Pläne, Aufgaben und Rückblick-Daten auf diesem Gerät. Lade vorher eine Sicherung herunter, wenn du unsicher bist. Das lässt sich nicht rückgängig machen.' + (google.isLinked() ? ' Achtung: Solange Google verbunden ist, holt der nächste Abgleich deine Daten aus Drive zurück. Trenne Google vorher, wenn du neu anfangen willst.' : ''), 'Zurücksetzen', true)) {
        resetAll();
        resetGame();
        clearDrafts();
        clearTimer();
        toast('Zurückgesetzt');
      }
    },
  },
};
