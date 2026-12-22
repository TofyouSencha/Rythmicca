// Schichtplan-Import aus einem Screenshot: Bild wählen/einfügen/teilen -> Gemini liest
// die Schichten -> Ergebnis prüfen und anpassen -> übernehmen (+ Plan aktualisieren).

import { esc, icon, openSheet, toast } from '../ui.js';
import { fmt, addDays, parseIso, weekdayIdx, weekStart, today, WEEKDAYS, fmtDateShort } from '../time.js';
import { get, put, recentShiftTimes } from '../store.js';
import { generatePlan } from '../logic.js';
import * as gemini from '../gemini.js';
import { SHIFT_DEFAULTS, SHIFT_LABEL, isWork } from './common.js';
import { timeInput } from '../timefield.js';

/** Fehlende Tage zwischen dem ersten und letzten erkannten Tag als frei ergänzen */
function fillGaps(days) {
  if (!days.length) return days;
  const have = new Map(days.map((d) => [d.date, d]));
  const out = [];
  for (let d = days[0].date; d <= days[days.length - 1].date; d = addDays(d, 1)) {
    out.push(have.get(d) || { date: d, type: 'off', start: null, end: null, label: '', filled: true });
  }
  return out;
}

function describe(s) {
  if (!s) return 'noch leer';
  return isWork(s.type) ? `${SHIFT_LABEL[s.type]} ${fmt(s.start)}–${fmt(s.end)}` : SHIFT_LABEL[s.type];
}

function rowHtml(d, i) {
  const cur = get('shifts', d.date);
  const same = cur && cur.type === d.type && (!isWork(d.type) || (cur.start === d.start && cur.end === d.end));
  return `
    <div class="imp-row ${d.type}" data-i="${i}">
      <label class="imp-on"><input type="checkbox" name="on${i}" ${same ? '' : 'checked'} aria-label="${fmtDateShort(d.date)} übernehmen"></label>
      <div class="imp-date"><b>${WEEKDAYS[weekdayIdx(d.date)]}</b> ${parseIso(d.date).getDate()}.${parseIso(d.date).getMonth() + 1}.</div>
      <select name="type${i}" data-act="impType" data-i="${i}">
        ${Object.entries(SHIFT_LABEL).map(([k, l]) => `<option value="${k}" ${k === d.type ? 'selected' : ''}>${l}</option>`).join('')}
      </select>
      <div class="imp-times" ${isWork(d.type) ? '' : 'hidden'}>
        ${timeInput(`start${i}`, d.start, 'aria-label="Beginn"')}<span>–</span>${timeInput(`end${i}`, d.end, 'aria-label="Ende"')}
      </div>
      <div class="imp-note small muted">${[
        same ? 'schon so eingetragen' : cur ? `bisher: ${esc(describe(cur))}` : '',
        d.filled ? 'nicht im Bild, als frei angenommen' : '',
        d.unsure ? `${icon('alert', 12)} bitte prüfen` : '',
        d.label ? `„${esc(d.label)}“` : '',
      ].filter(Boolean).join(' · ')}</div>
    </div>`;
}

/**
 * Öffnet den Import. `initial` = Bild, das schon da ist (z. B. über "Teilen").
 * `onDone(firstWeek)` springt danach zur passenden Woche.
 */
export function importSheet(initial = null, onDone = () => {}) {
  let blob = initial;
  let days = [];
  let note = '';
  let busy = false;

  const pickHtml = () => `
    <p class="muted small">Mach einen Screenshot deines Schichtplans in der Arbeits-App und wähle ihn hier aus.<span class="pc-only"> Auf dem PC kannst du ihn auch mit <kbd>Strg</kbd>+<kbd>V</kbd> einfügen oder hierher ziehen.</span></p>
    <label class="drop ${blob ? 'has' : ''}">
      <input type="file" accept="image/*" data-act="file" hidden>
      ${blob ? `<img class="imp-prev" alt="Dein Screenshot" src="${URL.createObjectURL(blob)}">` : `${icon('image', 28)}<span>Screenshot auswählen</span>`}
    </label>
    ${gemini.hasKey() ? '' : `<p class="hint warn">${icon('key', 14)} Zum Erkennen braucht die App einmalig einen kostenlosen Gemini-Schlüssel. <button type="button" class="link" data-act="key">Jetzt eintragen</button></p>`}
    <p class="imp-msg small"></p>
    <div class="row end gap">
      <button type="button" class="btn primary" data-act="read" ${blob && gemini.hasKey() ? '' : 'disabled'}>${icon('sparkle', 16)} Schichten erkennen</button>
    </div>`;

  const resultHtml = () => `
    <form data-act="apply" class="stack">
      <p class="muted small">Kurz prüfen und übernehmen.</p>
      ${note ? `<p class="hint">${icon('alert', 14)} ${esc(note)}</p>` : ''}
      <div class="imp-list">${days.map(rowHtml).join('')}</div>
      <p class="hint warn same-time" role="alert" hidden></p>
      <label class="switch"><input type="checkbox" name="replan" checked><span>Danach gleich neu planen</span></label>
      <div class="row between gap">
        <button type="button" class="btn ghost" data-act="again">Anderes Bild</button>
        <button class="btn primary">${icon('check', 16)} Übernehmen</button>
      </div>
    </form>`;

  const body = () => `<div class="imp-body">${days.length ? resultHtml() : pickHtml()}</div>`;
  const { dlg, close } = openSheet({
    title: 'Schichtplan aus Screenshot',
    body: body(),
    draft: {
      key: 'import',
      get: () => ({ days, note }),
      set: (d) => { days = d.days; note = d.note; },
      html: body,
      after: (root) => root.querySelectorAll('.imp-row').forEach((row) => {
        const t = row.querySelector('select').value;
        row.className = `imp-row ${t}`;
        row.querySelector('.imp-times').hidden = !isWork(t);
      }),
    },
    wide: true,
    onClose: () => window.removeEventListener('paste', onPaste),
    handlers: {
      change: {
        file: (el) => { if (el.files?.[0]) { blob = el.files[0]; draw(); } },
        impType: (el) => {
          const row = el.closest('.imp-row');
          const off = !isWork(el.value);
          row.className = `imp-row ${el.value}`;
          row.querySelector('.imp-times').hidden = off;
          row.querySelector('[type=checkbox]').checked = true;
          if (!off) {
            const s = row.querySelector('[name^=start]');
            const e = row.querySelector('[name^=end]');
            if (!s.value) { s.value = SHIFT_DEFAULTS[el.value].start; e.value = SHIFT_DEFAULTS[el.value].end; }
          }
        },
      },
      click: {
        key: () => gemini.keySheet(draw),
        again: () => { blob = null; days = []; draw(); },
        read: async (btn) => {
          if (busy || !blob) return;
          busy = true; btn.disabled = true;
          const msg = dlg.querySelector('.imp-msg');
          msg.className = 'imp-msg small muted';
          msg.textContent = 'Lese deinen Schichtplan… (dauert ein paar Sekunden)';
          try {
            const r = await gemini.readShifts(blob, today());
            if (!r.days.length) throw new Error('Auf dem Bild wurden keine Schichten gefunden. Ist der Kalender gut sichtbar?');
            days = fillGaps(r.days).map((d) => {
              if (!isWork(d.type) || d.start) return d;
              const t = recentShiftTimes(d.type, 1)[0] || SHIFT_DEFAULTS[d.type];
              return { ...d, start: t.start, end: t.end };
            });
            note = r.note;
            draw();
          } catch (e) {
            console.error(e);
            msg.className = 'imp-msg small warn-text';
            msg.textContent = e.message;
            btn.disabled = false;
          } finally { busy = false; }
        },
      },
      submit: {
        apply: (form) => {
          const f = new FormData(form);
          // Beginn gleich Ende ergäbe eine Schicht von 24 Stunden
          const same = days.findIndex((_, i) => f.get(`on${i}`) === 'on' && isWork(f.get(`type${i}`)) && f.get(`start${i}`) && f.get(`start${i}`) === f.get(`end${i}`));
          const warn = form.querySelector('.same-time');
          warn.hidden = same < 0;
          if (same >= 0) {
            warn.textContent = `${fmtDateShort(days[same].date)}: Beginn und Ende sind gleich. Bitte eine der Zeiten ändern.`;
            warn.scrollIntoView({ block: 'nearest' });
            return;
          }
          let n = 0;
          const weeks = new Set();
          days.forEach((d, i) => {
            if (f.get(`on${i}`) !== 'on') return;
            const type = f.get(`type${i}`);
            if (!isWork(type)) put('shifts', d.date, { type, start: null, end: null, deleted: false });
            else {
              const start = f.get(`start${i}`), end = f.get(`end${i}`);
              if (!start || !end) return;
              put('shifts', d.date, { type, start, end, deleted: false });
            }
            weeks.add(weekStart(d.date));
            n++;
          });
          const cur = weekStart(today());
          const replanned = [];
          if (f.get('replan') === 'on') {
            for (const w of [...weeks].sort()) if (w >= cur) { generatePlan(w); replanned.push(w); }
          }
          close();
          toast(n ? `${n} ${n === 1 ? 'Tag' : 'Tage'} übernommen${replanned.length ? ' – Plan ist aktualisiert ✨' : ''}` : 'Nichts geändert');
          const first = [...weeks].sort().find((w) => w >= cur) || [...weeks].sort()[0];
          if (first) onDone(first);
        },
      },
    },
  });

  function draw() {
    dlg.querySelector('.imp-body').innerHTML = days.length ? resultHtml() : pickHtml();
  }

  function onPaste(e) {
    if (days.length) return;
    const item = [...(e.clipboardData?.items || [])].find((x) => x.type.startsWith('image/'));
    if (item) { blob = item.getAsFile(); draw(); e.preventDefault(); }
  }
  window.addEventListener('paste', onPaste);

  // Bild per Drag & Drop (PC)
  dlg.addEventListener('dragover', (e) => e.preventDefault());
  dlg.addEventListener('drop', (e) => {
    const file = [...(e.dataTransfer?.files || [])].find((x) => x.type.startsWith('image/'));
    if (file && !days.length) { e.preventDefault(); blob = file; draw(); }
  });
}
