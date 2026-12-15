import { esc, icon, toast, confirmSheet, openSheet } from '../ui.js';
import { fmt, fmtDur, fmtRange, isoWeek, weekDates, weekStart, addDays, today, WEEKDAYS, parseIso, DAY } from '../time.js';
import { get, put, getState, list } from '../store.js';
import { getPlan, generatePlan, planIsStale } from '../logic.js';
import { blockRow, blockSheet, shiftSheet, onCheck, SHIFT_LABEL } from './common.js';
import * as google from '../google.js';
import { planToIcs, download } from '../ics.js';
import { importSheet } from './import.js';

let ws = weekStart(today());

export function setWeek(w) { ws = w; }

function shiftStrip() {
  return `<div class="shift-strip">${weekDates(ws).map((d, i) => {
    const s = get('shifts', d);
    const isToday = d === today();
    const label = !s ? '<span class="add">+</span>' :
      s.type === 'off' ? '<span class="st off">Frei</span>' :
      `<span class="st ${s.type}">${SHIFT_LABEL[s.type]}</span><span class="tm">${esc(s.start)}</span>`;
    return `<button class="shift-day ${isToday ? 'today' : ''} ${s ? 'set' : ''}" data-act="setShift" data-date="${d}">
      <span class="wd">${WEEKDAYS[i]}</span><span class="dt">${parseIso(d).getDate()}</span>${label}
    </button>`;
  }).join('')}</div>`;
}

function weekGrid(plan) {
  const dates = weekDates(ws);
  const nights = plan.nights || {};
  const wakes = dates.map((d) => nights[d]?.wake).filter((x) => x != null);
  const beds = dates.map((d) => nights[d]?.bed).filter((x) => x != null);
  const lo = Math.floor((Math.min(...wakes, 7 * 60) - 30) / 60) * 60;
  const hi = Math.ceil((Math.max(...beds, 23 * 60) + 30) / 60) * 60;
  const k = 0.62; // px pro Minute
  const H = (hi - lo) * k;
  const hours = [];
  for (let m = lo; m <= hi; m += 120) hours.push(`<div class="gh" style="top:${(m - lo) * k}px">${fmt(m)}</div>`);
  const col = (d) => {
    const n = nights[d] || {};
    const bs = plan.blocks.filter((b) => b.date === d && b.kind !== 'sleep');
    const shade = [];
    if (n.wake != null && n.wake > lo) shade.push(`<div class="g-sleep" style="top:0;height:${(n.wake - lo) * k}px"></div>`);
    if (n.bed != null && n.bed < hi) shade.push(`<div class="g-sleep" style="top:${(n.bed - lo) * k}px;height:${(hi - n.bed) * k}px"><span>${fmt(n.bed)}</span></div>`);
    return `<div class="g-col ${d === today() ? 'today' : ''}" style="height:${H}px">
      ${shade.join('')}
      ${bs.map((b) => {
        const h = Math.max(6, (b.end - b.start) * k - 2);
        return `<div class="g-blk k-${b.kind} ${b.color ? 'c-' + b.color : ''} ${b.important ? 'imp' : ''}" data-act="block" data-id="${b.id}" data-date="${d}"
          style="top:${(b.start - lo) * k + 1}px;height:${h}px" title="${fmt(b.start)}–${fmt(b.end)} ${esc(b.title)}">
          ${h > 16 ? `<span class="gt">${esc(b.emoji || '')} ${esc(b.title)}</span>` : ''}
          ${h > 32 ? `<span class="gs">${fmt(b.start)}</span>` : ''}
        </div>`;
      }).join('')}
    </div>`;
  };
  return `
    <div class="week-grid">
      <div class="g-headrow"><div></div>${dates.map((d, i) => `<div class="g-head ${d === today() ? 'today' : ''}">${WEEKDAYS[i]} <b>${parseIso(d).getDate()}</b></div>`).join('')}</div>
      <div class="g-body"><div class="g-axis" style="height:${H}px">${hours.join('')}</div>${dates.map(col).join('')}</div>
    </div>`;
}

function dayCards(plan) {
  return `<div class="day-cards">${weekDates(ws).map((d, i) => {
    const n = plan.nights?.[d] || {};
    const bs = plan.blocks.filter((b) => b.date === d && b.kind !== 'sleep');
    const past = d < today();
    return `<details class="card day-card ${d === today() ? 'today' : ''}" ${!past ? 'open' : ''}>
      <summary>
        <span class="dc-title">${WEEKDAYS[i]} ${parseIso(d).getDate()}.</span>
        <span class="dc-meta">${n.wake != null ? `☀ ${fmt(n.wake)}` : ''} ${n.bed != null ? `· 🌙 ${fmt(n.bed)}` : ''}</span>
      </summary>
      <div class="blk-list">${bs.map((b) => blockRow(b, { showNow: true })).join('') || '<p class="muted small">Nichts geplant.</p>'}</div>
    </details>`;
  }).join('')}</div>`;
}

const autoCal = () => getState().settings.autoCalendar && google.isConfigured() && google.hasToken();

export function render() {
  const plan = getPlan(ws);
  const stale = planIsStale(ws);
  const dates = weekDates(ws);
  const missing = dates.filter((d) => !get('shifts', d)).length;
  const prevHas = weekDates(addDays(ws, -7)).some((d) => get('shifts', d));

  let html = `
    <header class="page-head row between">
      <div>
        <p class="eyebrow">KW ${isoWeek(ws)}</p>
        <h1>${fmtRange(ws)}</h1>
      </div>
      <div class="row gap-s">
        <button class="icon-btn" data-act="prev" aria-label="Vorherige Woche">${icon('left')}</button>
        ${ws !== weekStart(today()) ? `<button class="btn ghost small" data-act="now">Heute</button>` : ''}
        <button class="icon-btn" data-act="next" aria-label="Nächste Woche">${icon('right')}</button>
      </div>
    </header>

    <section class="card">
      <div class="card-head"><h2>Schichten</h2>
        <div class="row gap-s wrap end">
          ${missing === 7 && prevHas ? `<button class="btn ghost small" data-act="copyPrev">Wie letzte Woche</button>` : ''}
          <button class="btn ghost small" data-act="importShot">${icon('image', 15)} Aus Screenshot</button>
        </div>
      </div>
      ${shiftStrip()}
      ${missing && missing < 7 ? `<p class="hint">${missing} ${missing === 1 ? 'Tag' : 'Tage'} ohne Eintrag zählen als frei.</p>` : ''}
    </section>`;

  if (!plan) {
    html += `
      <section class="card cta">
        <h2>Bereit für deinen Plan?</h2>
        <p class="muted">Die App plant zuerst deinen Schlaf, dann Arbeitswege, deine Gewohnheiten und zuletzt die Aufgaben. Danach kannst du alles verschieben.</p>
        <button class="btn primary" data-act="generate">${icon('sparkle', 18)} Plan vorschlagen</button>
      </section>`;
    return html;
  }

  const unplaced = plan.unplaced || [];
  const warnings = plan.warnings || [];
  html += `
    <section class="card actions-card">
      <div class="row wrap gap">
        <button class="btn ${stale ? 'primary' : 'ghost'}" data-act="regen">${icon('shuffle', 16)} ${stale ? 'Plan aktualisieren' : 'Neu vorschlagen'}</button>
        <button class="btn ${stale ? 'ghost' : 'primary'}" data-act="export">${icon('calendar', 16)} ${plan.exportedAt ? 'Kalender aktualisieren' : 'In Google Kalender übernehmen'}</button>
        <button class="btn ghost" data-act="ics" title="Kalenderdatei für jeden Kalender">.ics</button>
      </div>
      ${autoCal() ? `<p class="hint ok">${icon('sync', 14)} Kalender wird automatisch aktuell gehalten${plan.exportedAt ? ` · zuletzt ${new Date(plan.exportedAt).toLocaleString('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}</p>` :
        plan.exportedAt ? `<p class="hint ok">${icon('check', 14)} Im Kalender seit ${new Date(plan.exportedAt).toLocaleString('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}</p>` : ''}
      ${stale ? `<p class="hint">${icon('alert', 14)} Schichten oder Einstellungen haben sich seit dem Vorschlag geändert.</p>` : ''}
      ${warnings.map((w) => `<p class="hint warn">${icon('moon', 14)} ${WEEKDAYS[(parseIso(w.date).getDay() + 6) % 7]}: ${esc(w.text)}</p>`).join('')}
      ${unplaced.length ? `<div class="unplaced"><p class="small strong">Nicht untergebracht</p>${unplaced.map((u) =>
        `<p class="small muted">• ${esc(u.title)}${u.missing ? ` – ${u.missing}× fehlt diese Woche` : ''}${u.reason ? ` – ${esc(u.reason)}` : ''}</p>`).join('')}</div>` : ''}
    </section>
    ${weekGrid(plan)}
    ${dayCards(plan)}`;
  return html;
}

async function doExport(btn) {
  const plan = getPlan(ws);
  if (!google.isConfigured()) {
    openSheet({
      title: 'Google noch nicht verbunden',
      body: `<p class="muted">Für die direkte Kalender-Verbindung muss einmalig eine Google-Client-ID eingetragen werden (siehe ANLEITUNG.md).</p>
        <p class="muted">Bis dahin kannst du die Woche als <strong>.ics-Datei</strong> herunterladen und in Google Kalender importieren.</p>
        <div class="row end"><button class="btn primary" data-act="ics">.ics herunterladen</button></div>`,
      handlers: { click: { ics: (_, __, { close }) => { handlers.click.ics(); close(); } } },
    });
    return;
  }
  try {
    if (!google.hasToken()) await google.connect();
    btn.disabled = true;
    const r = await google.exportWeek(plan, (done, total) => { btn.textContent = `Übertrage… ${Math.round((done / total) * 100)} %`; });
    put('plans', ws, { exportedAt: Date.now() });
    toast(r.changed ? `${r.total} Termine im Kalender „Rhythmus“ ✓` : 'Kalender ist schon aktuell ✓');
  } catch (e) {
    console.error(e);
    toast(e.message === 'needsLogin' ? 'Bitte erneut anmelden und nochmal tippen.' : `Das hat nicht geklappt: ${e.message}`);
    btn.disabled = false;
  }
}

export const handlers = {
  click: {
    prev: () => { ws = addDays(ws, -7); },
    next: () => { ws = addDays(ws, 7); },
    now: () => { ws = weekStart(today()); },
    setShift: (el) => shiftSheet(el.dataset.date),
    copyPrev: () => {
      weekDates(addDays(ws, -7)).forEach((d, i) => {
        const s = get('shifts', d);
        if (s) put('shifts', addDays(ws, i), { type: s.type, start: s.start, end: s.end, deleted: false });
      });
      toast('Schichten übernommen – passe abweichende Tage an.');
    },
    generate: () => { generatePlan(ws); toast('Dein Wochenplan ist da ✨'); },
    regen: async () => {
      const plan = getPlan(ws);
      if (plan?.exportedAt && !autoCal() && !(await confirmSheet('Neu vorschlagen?', 'Der Plan ändert sich. Übernimm ihn danach erneut in den Kalender, damit beides zusammenpasst.', 'Neu vorschlagen'))) return;
      generatePlan(ws, { reshuffle: !planIsStale(ws) });
      toast('Neuer Vorschlag');
    },
    export: (el) => doExport(el),
    importShot: () => importSheet(null, (w) => { ws = w; window.dispatchEvent(new Event('rhythmus:refresh')); }),
    ics: () => {
      const plan = getPlan(ws);
      if (!plan) return;
      download(`rhythmus-KW${isoWeek(ws)}.ics`, planToIcs(plan));
    },
    block: (el) => blockSheet(getPlan(ws), el.dataset.id),
    check: (el, e) => { e.stopPropagation(); onCheck(getPlan(ws), el.dataset.id); },
  },
};
