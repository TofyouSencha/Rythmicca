import { esc, icon, toast, confirmSheet, segmented } from '../ui.js';
import { fmt, toMin } from '../time.js';
import { getState, setSettings, snapshot, replaceAll, resetAll } from '../store.js';
import * as google from '../google.js';
import { download } from '../ics.js';

function num(name, label, value, unit = 'Min', step = 5, min = 0, max = 600) {
  return `<label class="field set-row"><span>${label}</span>
    <span class="with-unit"><input type="number" data-act="num" name="${name}" value="${value}" step="${step}" min="${min}" max="${max}"><em>${unit}</em></span></label>`;
}

const EXPORT_LABELS = {
  shift: 'Schichten', commute: 'Wege zur Arbeit', prep: 'Fertigmachen & Essen', routine: 'Gewohnheiten',
  task: 'Aufgaben', winddown: 'Abschalten', bedtime: 'Schlafenszeit (Erinnerung)',
};

export function render() {
  const s = getState().settings;
  const gs = google.getStatus();
  const sleepH = String(s.sleepHours).replace('.', ',');
  const wake = fmt(toMin(s.bedtime) + s.sleepHours * 60);

  let googleCard;
  if (!google.isConfigured()) {
    googleCard = `<p class="muted">Noch nicht eingerichtet. Trage einmalig deine Google-Client-ID in <code>config.js</code> ein – Schritt für Schritt erklärt in <strong>ANLEITUNG.md</strong>. Bis dahin funktioniert alles lokal, und du kannst Wochen als .ics-Datei exportieren.</p>`;
  } else if (google.hasToken()) {
    googleCard = `<p class="ok-line">${icon('check', 16)} Verbunden${gs.last ? ` · zuletzt synchronisiert ${new Date(gs.last).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}` : ''}</p>
      ${gs.state === 'error' ? `<p class="hint warn">${esc(gs.message)}</p>` : ''}
      <div class="row gap wrap"><button class="btn ghost" data-act="syncNow">${icon('sync', 16)} Jetzt synchronisieren</button>
      <button class="btn ghost danger-text" data-act="disconnect">Trennen</button></div>`;
  } else {
    googleCard = `<p class="muted">Verbinde dein Google-Konto: Deine Daten werden dann über einen versteckten App-Ordner in deinem Google Drive zwischen Handy und PC abgeglichen, und dein Plan landet im eigenen Kalender „Rhythmus“.</p>
      ${google.isLinked() ? '<p class="hint">Die Anmeldung gilt aus Sicherheitsgründen eine Stunde. Ein Tipp genügt, um weiterzumachen.</p>' : ''}
      <button class="btn primary" data-act="connect">${icon('cloud', 16)} ${google.isLinked() ? 'Wieder verbinden' : 'Mit Google verbinden'}</button>`;
  }

  return `
    <header class="page-head"><p class="eyebrow">Rhythmus</p><h1>Einstellungen</h1></header>

    <section class="card">
      <div class="card-head"><h2>${icon('moon', 18)} Schlaf</h2></div>
      <label class="field set-row"><span>Ziel-Schlafenszeit</span><input type="time" data-act="text" name="bedtime" value="${s.bedtime}"></label>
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
    </section>

    <section class="card">
      <div class="card-head"><h2>${icon('cloud', 18)} Google (Sync & Kalender)</h2></div>
      ${googleCard}
    </section>

    <section class="card">
      <div class="card-head"><h2>${icon('calendar', 18)} In den Kalender übernehmen</h2></div>
      <div class="checks">${Object.entries(EXPORT_LABELS).map(([k, l]) =>
        `<label class="switch"><input type="checkbox" data-act="exp" name="${k}" ${s.export[k] ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
    </section>

    <section class="card">
      <div class="card-head"><h2>Darstellung</h2></div>
      ${segmented('theme', { auto: 'Automatisch', light: 'Hell', dark: 'Dunkel' }, s.theme, 'theme')}
    </section>

    <section class="card">
      <div class="card-head"><h2>Daten</h2></div>
      <p class="muted small">Alles liegt auf deinem Gerät${google.isLinked() ? ' und in deinem Google Drive' : ''}. Niemand sonst hat Zugriff.</p>
      <div class="row gap wrap">
        <button class="btn ghost" data-act="exportJson">Sicherung herunterladen</button>
        <label class="btn ghost file-btn">Sicherung laden<input type="file" accept="application/json" data-act="importJson" hidden></label>
        <button class="btn ghost danger-text" data-act="reset">Alles zurücksetzen</button>
      </div>
    </section>
    <p class="muted small center">Rhythmus · v1.0</p>`;
}

export const handlers = {
  change: {
    num: (el) => {
      const v = Number(el.value);
      if (Number.isFinite(v)) setSettings({ [el.name]: v });
    },
    text: (el) => { if (el.value) setSettings({ [el.name]: el.value }); },
    bool: (el) => setSettings({ [el.name]: el.checked }),
    exp: (el) => setSettings({ export: { ...getState().settings.export, [el.name]: el.checked } }),
    importJson: async (el) => {
      const f = el.files?.[0];
      if (!f) return;
      try {
        const data = JSON.parse(await f.text());
        if (!data.settings || !data.routines) throw new Error('Keine Rhythmus-Sicherung');
        if (await confirmSheet('Sicherung laden?', 'Die Sicherung wird mit deinen aktuellen Daten zusammengeführt (neuere Einträge gewinnen).', 'Laden')) {
          replaceAll(data);
          toast('Sicherung geladen ✓');
        }
      } catch (e) { toast(`Konnte nicht laden: ${e.message}`); }
    },
  },
  click: {
    theme: (el) => setSettings({ theme: el.dataset.val }),
    connect: async () => {
      try { await google.connect(); toast('Verbunden ✓'); await google.syncNow(); }
      catch (e) { toast(e.message); }
    },
    disconnect: async () => {
      if (await confirmSheet('Google trennen?', 'Deine Daten bleiben auf diesem Gerät und in deinem Drive erhalten. Der Kalender „Rhythmus“ bleibt bestehen.', 'Trennen')) google.disconnect();
    },
    syncNow: async () => { if (await google.syncNow()) toast('Synchronisiert ✓'); },
    exportJson: () => download(`rhythmus-sicherung-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(snapshot(), null, 1), 'application/json'),
    reset: async () => {
      if (await confirmSheet('Alles zurücksetzen?', 'Löscht alle Schichten, Pläne, Aufgaben und Rückblick-Daten auf diesem Gerät. Lade vorher eine Sicherung herunter, wenn du unsicher bist. Das lässt sich nicht rückgängig machen.', 'Zurücksetzen', true)) {
        resetAll();
        toast('Zurückgesetzt');
      }
    },
  },
};
