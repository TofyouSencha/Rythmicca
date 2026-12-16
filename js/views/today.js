import { esc, icon, toast, cols } from '../ui.js';
import '../sky.js';
import { fmt, hhmm, fmtDur, fmtDateLong, today, nowMin, weekStart, addDays, DAY, DAY_START } from '../time.js';
import { get, getState, list } from '../store.js';
import { blocksOn, nightOf, getPlan, getDay, setDay, MOODS, getCheck, planIsStale } from '../logic.js';
import { blockRow, onCheck, blockSheet, shiftSheet, timerStart, flowerSheet, SHIFT_LABEL, isWork } from './common.js';
import { timeable, timerFor } from './timer.js';
import { timeInput } from '../timefield.js';
import { taskBoard, handlers as taskHandlers } from './tasks.js';

function greeting(n) {
  if (n < 11 * 60) return 'Guten Morgen';
  if (n < 17 * 60) return 'Hallo';
  return n < DAY ? 'Guten Abend' : 'Gute Nacht';
}

function scale(name, value, labels, act) {
  return `<div class="scale" role="radiogroup" aria-label="${esc(name)}">${labels.map((l, i) =>
    `<button class="${value === i + 1 ? 'on' : ''}" data-act="${act}" data-val="${i + 1}" role="radio" aria-checked="${value === i + 1}" title="${i + 1}">${l}</button>`).join('')}</div>`;
}

function until(mins) {
  if (mins < 1) return 'gleich';
  if (mins < 60) return `in ${Math.round(mins)} Min`;
  const h = Math.floor(mins / 60), m = Math.round(mins % 60);
  return `in ${h} Std${m ? ` ${m} Min` : ''}`;
}

/** Karte "Jetzt / Als Nächstes" – der laufende und der nächste Block */
function nowNext(blocks, night, n) {
  const list = blocks.filter((b) => b.kind !== 'sleep');
  if (!list.length) return '';
  const cur = list.filter((b) => b.start <= n && b.end > n).sort((a, b) => b.start - a.start)[0];
  let next = list.filter((b) => b.start > n).sort((a, b) => a.start - b.start)[0];
  if (!next && night?.bed != null && night.bed > n) next = { title: 'Schlafen', emoji: '🌙', start: night.bed, end: night.bed, kind: 'sleep' };
  if (!cur && !next) return '';
  const pct = cur ? Math.round(((n - cur.start) / (cur.end - cur.start)) * 100) : 0;
  return `
    <section class="card now-next">
      <div class="nn ${cur ? '' : 'free'}">
        <span class="lbl">Jetzt</span>
        ${cur
          ? `<span class="nn-title"><span class="emo">${esc(cur.emoji || '')}</span> ${esc(cur.title)}</span>
             <span class="nn-meta">bis ${fmt(cur.end)} · noch ${fmtDur(cur.end - n)}</span>
             <span class="nn-bar k-${cur.kind} ${cur.color ? 'c-' + cur.color : ''}"><i style="width:${pct}%"></i></span>
             ${timeable(cur, getCheck(cur.date, cur.id)?.done) ? `<button class="btn soft small nn-timer" data-act="timer" data-id="${cur.id}" data-date="${cur.date}">${icon('timer', 16)} ${timerFor(cur) || 'Timer starten'}</button>` : ''}`
          : '<span class="nn-title muted">Gerade nichts geplant</span><span class="nn-meta">Freie Zeit 🌿</span>'}
      </div>
      ${next ? `<div class="nn">
        <span class="lbl">Als Nächstes · ${until(next.start - n)}</span>
        <span class="nn-title"><span class="emo">${esc(next.emoji || '')}</span> ${esc(next.title)}</span>
        <span class="nn-meta">${fmt(next.start)}${next.kind !== 'sleep' ? `–${fmt(next.end)}` : ''}</span>
      </div>` : ''}
    </section>`;
}

export function render() {
  const d = today();
  const st = getState();
  const shift = get('shifts', d);
  const plan = getPlan(weekStart(d));
  const blocks = blocksOn(d);
  const night = nightOf(d);
  const yesterdayNight = nightOf(addDays(d, -1));
  const dayLog = getDay(d);
  const n = nowMin();

  // Begrüßung / Status
  const shiftTxt = !shift ? '' : isWork(shift.type) ? `${SHIFT_LABEL[shift.type]}schicht ${fmt(shift.start)}–${fmt(shift.end)}`
    : { off: 'Heute frei', vacation: 'Urlaub 🌴 Genieß den Tag', sick: 'Krank 🤒 Ruh dich aus und werde gesund' }[shift.type];

  let html = `
    <header class="page-head">
      <p class="eyebrow">${fmtDateLong(d)}${n >= DAY ? ` · noch bis ${fmt(DAY_START)}` : ''}</p>
      <h1>${greeting(n)}</h1>
      ${shiftTxt ? `<p class="lede"><button class="day-pill" data-act="setShift" data-date="${d}" title="Schicht, Urlaub oder Krankheit ändern">${esc(shiftTxt)} ${icon('edit', 14)}</button></p>` : `<p class="lede"><button class="link" data-act="setShift" data-date="${d}">Schicht für heute eintragen</button></p>`}
    </header>`;

  // Willkommen / kein Plan
  if (!st.meta.onboarded) {
    html += `
      <section class="card welcome">
        <h2>Willkommen bei Rhythmicca 🌿</h2>
        <p class="muted">In drei Schritten zu deiner Woche:</p>
        <ol class="steps">
          <li><strong>Schichten eintragen</strong>: in der Wochenansicht, ein Tipp pro Tag.</li>
          <li><strong>Gewohnheiten prüfen</strong>: Sport, Hobby und Lesen sind schon angelegt.</li>
          <li><strong>Plan vorschlagen lassen</strong>, anpassen und in den Kalender übernehmen.</li>
        </ol>
        <a class="btn primary" href="#/woche">Zur Woche ${icon('right', 16)}</a>
      </section>`;
  } else if (!plan) {
    html += `
      <section class="card soft">
        <p>Für diese Woche gibt es noch keinen Plan.</p>
        <a class="btn primary" href="#/woche">Woche planen ${icon('right', 16)}</a>
      </section>`;
  } else if (planIsStale(weekStart(d))) {
    html += `<section class="card notice">${icon('alert', 18)} <span>Schichten, Termine oder Einstellungen haben sich geändert. <a href="#/woche">Plan aktualisieren</a></span></section>`;
  }

  // Bereiche: a = jetzt, Aufgaben & Gewohnheiten, b = Nacht/Himmel, t = Tagesablauf, c = Abend-Check-in
  const col = { a: '', b: '', t: '', c: '' };

  // Jetzt & gleich
  col.a += nowNext(blocks, night, n);

  // Morgen-Check-in: Schlaf
  if (n < 14 * 60 && !dayLog.sleep) {
    const planned = yesterdayNight?.bed != null ? hhmm(yesterdayNight.bed) : st.settings.bedtime;
    col.a += `
      <section class="card checkin">
        <h2>Wie hast du geschlafen?</h2>
        ${scale('Schlaf', dayLog.sleep, ['😴', '🥱', '😐', '🙂', '✨'], 'sleep')}
        <label class="field inline"><span>Ins Bett gegangen um</span>
          ${timeInput('', dayLog.bedActual || planned, 'data-act="bedActual"')}
        </label>
      </section>`;
  }

  // Aufgabentafel: Wichtiges zuerst, samt Uhrzeit, wenn es heute eingeplant ist
  if (st.meta.onboarded || list('tasks').length) col.a += taskBoard();

  // Gewohnheiten von heute
  const focus = blocks.filter((b) => b.kind === 'routine');
  if (focus.length) {
    const doneN = focus.filter((b) => getCheck(b.date, b.id)?.done).length;
    col.a += `
      <section class="card">
        <div class="card-head"><h2>Gewohnheiten heute</h2><span class="count">${doneN}/${focus.length}</span></div>
        <div class="blk-list">${focus.map((b) => blockRow(b, { timer: true })).join('')}</div>
      </section>`;
  }

  // Heute Abend: Schlafen & Wecker, daneben Sonnen- bzw. Mondstand
  const wakeTomorrow = nightOf(addDays(d, 1))?.wake;
  const wd = blocks.find((b) => b.kind === 'winddown');
  col.b += `
    <section class="card night">
      <div class="night-row">
        ${night?.bed != null ? `<div class="night-vals">
          ${wd ? `<div><span class="lbl">Abschalten</span><span class="val">${fmt(wd.start)}</span></div>` : ''}
          <div><span class="lbl">Schlafen</span><span class="val">${fmt(night.bed)}</span></div>
          ${wakeTomorrow != null ? `<div><span class="lbl">Wecker</span><span class="val">${fmt(wakeTomorrow)}</span></div>` : ''}
        </div>` : ''}
        <sky-view></sky-view>
      </div>
      <p class="sky-cap"></p>
      ${night?.shortBy > 0 ? `<p class="hint">${icon('moon', 14)} Heute wird die Nacht kürzer. Ein ruhiger Abend hilft.</p>` : ''}
    </section>`;

  // Tagesablauf
  const timeline = blocks.filter((b) => b.kind !== 'sleep');
  if (timeline.length) {
    const wake = night?.wake;
    col.t += `
      <section class="card">
        <div class="card-head"><h2>Tagesablauf</h2>${wake != null ? `<span class="muted small">Aufstehen ${fmt(wake)}</span>` : ''}</div>
        <div class="blk-list timeline">${timeline.map((b) => blockRow(b, { showNow: true })).join('')}</div>
      </section>`;
  }

  // Abend-Check-in
  const showEvening = n >= 16 * 60 || dayLog.mood;
  col.c += `
    <section class="card checkin ${showEvening ? '' : 'quiet'}">
      <h2>Wie war dein Tag?</h2>
      <div class="scale-row"><span class="lbl">Stimmung</span>${scale('Stimmung', dayLog.mood, MOODS, 'mood')}</div>
      <div class="scale-row"><span class="lbl">Energie</span>${scale('Energie', dayLog.energy, ['▁', '▂', '▄', '▆', '█'], 'energy')}</div>
      <label class="field"><span>Was war gut? Was nicht? (optional)</span>
        <textarea rows="2" data-act="dayNote" placeholder="Ein Satz genügt.">${esc(dayLog.note || '')}</textarea>
      </label>
    </section>`;

  return html + cols('today', col);
}

export const handlers = {
  click: {
    ...taskHandlers.click,
    check: (el, e) => { e.stopPropagation(); onCheck(getPlan(weekStart(el.dataset.date)), el.dataset.id); },
    timer: (el) => timerStart(getPlan(weekStart(el.dataset.date)), el.dataset.id),
    block: (el) => blockSheet(getPlan(weekStart(el.dataset.date)), el.dataset.id),
    setShift: (el) => shiftSheet(el.dataset.date),
    flower: (el) => flowerSheet(el.dataset.id),
    mood: (el) => { setDay(today(), { mood: Number(el.dataset.val) }); },
    energy: (el) => { setDay(today(), { energy: Number(el.dataset.val) }); },
    sleep: (el) => {
      const inp = document.querySelector('[data-act=bedActual]');
      setDay(today(), { sleep: Number(el.dataset.val), bedActual: inp?.value || null });
      toast('Danke! Guten Start in den Tag.');
    },
  },
  change: {
    dayNote: (el) => setDay(today(), { note: el.value.trim() }),
    bedActual: (el) => setDay(today(), { bedActual: el.value }),
  },
};
