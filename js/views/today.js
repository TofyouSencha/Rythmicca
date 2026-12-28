import { esc, icon, segmented, toast } from '../ui.js';
import { CAF_MODES, caffeineTimes, caffeineNow } from '../caffeine.js';
import { meteorArt } from '../sky.js';
import { position } from '../astro.js';
import { nightDate } from '../meteors.js';
import { clock, fmt, fmtClock, hhmm, fmtDur, fmtDateLong, today, nowMin, weekStart, addDays, toMin, DAY, DAY_START } from '../time.js';
import { get, getState, list, setSettings } from '../store.js';
import { blocksOn, nightOf, getPlan, getDay, setDay, MOODS, getCheck, planIsStale, setMini, restOn, wakeOn, bedTypo, meteorsOn } from '../logic.js';
import { dayForm } from '../form.js';
import { blockRow, onCheck, blockSheet, shiftSheet, timerStart, flowerSheet, spontanSheet, SHIFT_LABEL, isWork, meteorText } from './common.js';
import { timeable, timerFor } from './timer.js';
import { timeInput } from '../timefield.js';
import { arrangeSheet, arrangeBtn, columnsHtml } from './arrange.js';
import { restBar, restSheet } from './rest.js';
import { taskBoard, handlers as taskHandlers } from './tasks.js';

let typo = null; // Bettzeit, die nicht stimmen kann: { date, value, text }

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

/** Zusatz-Widget: bis wann heute noch Koffein, gemessen an der geplanten Schlafenszeit */
function caffeineCard(bed, mode, n) {
  const times = caffeineTimes(bed, mode), can = caffeineNow(times, n);
  return `
    <section class="card caf">
      <div class="card-head"><h2>Koffein</h2><span class="muted small">Schlafen ${fmt(bed)}</span></div>
      <p class="caf-main">${can ? `${can.lead} <b>noch bis ${fmt(can.until)}</b>` : 'Ab jetzt besser koffeinfrei 🌿'}</p>
      <details class="fold" data-keep="caf"><summary>Alle Mengen</summary>
        <ul class="caf-list">
          ${times.map((s) => `<li class="${s.until > n ? '' : 'past'}">
            <span>${s.name} <small>${s.ex}</small></span>
            <b>${s.until > n ? `bis ${fmt(s.until)}` : 'für heute vorbei'}</b></li>`).join('')}
        </ul>
        ${segmented('caffeine', CAF_MODES, mode, 'caf')}
        <p class="muted small">Richtwerte aus Studien an gesunden Erwachsenen, keine Gesundheitsberatung. Wie schnell jemand Koffein abbaut, ist sehr verschieden – probiere aus, was für dich passt.</p>
      </details>
    </section>`;
}

/** Karte "Jetzt / Als Nächstes" – der laufende und der nächste Block */
function nowNext(blocks, night, n) {
  const list = blocks.filter((b) => b.kind !== 'sleep'), rest = restBar();
  if (!list.length) return '';
  const cur = list.filter((b) => b.start <= n && b.end > n).sort((a, b) => b.start - a.start)[0];
  let next = list.filter((b) => b.start > n).sort((a, b) => a.start - b.start)[0];
  if (!next && night?.bed != null && night.bed > n) next = { title: 'Schlafen', emoji: '🌙', start: night.bed, end: night.bed, kind: 'sleep' };
  if (!cur && !next) return rest ? `<section class="card now-next">${rest}</section>` : '';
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
          : '<span class="nn-title">Freie Zeit 🌿</span>'}
      </div>
      ${next ? `<div class="nn">
        <span class="lbl">Als Nächstes · ${until(next.start - n)}</span>
        <span class="nn-title"><span class="emo">${esc(next.emoji || '')}</span> ${esc(next.title)}</span>
        <span class="nn-meta">${fmt(next.start)}${next.kind !== 'sleep' ? `–${fmt(next.end)}` : ''}</span>
      </div>` : ''}
      ${rest}
    </section>`;
}

/** Hinweis zur Tagesform: nur ein Vorschlag, und nur wenn es etwas zu sagen gibt */
function formCard(d, blocks) {
  const day = getDay(d);
  if (day.formOff || restOn(d)?.routine || get('shifts', d)?.type === 'sick') return '';
  const { level } = dayForm(d);
  if (!level) return '';
  // Wofür es eine kleine Version gibt und was heute noch offen ist
  const open = blocks.filter((b) => b.kind === 'routine' && !getCheck(b.date, b.id)?.done && get('routines', b.refId)?.mini);
  if (level === 'good' && !open.some((b) => !b.mini)) return '';
  const btn = (b, on) => `<button class="btn ${on ? 'primary' : 'ghost'} small" data-act="mini" data-id="${b.id}" data-val="${on ? 1 : 0}">${on
    ? `${esc(get('routines', b.refId).mini.name)} statt ${esc(b.title)}` : `Doch ${esc(b.full?.title || get('routines', b.refId).name)}`}</button>`;
  const full = open.filter((b) => !b.mini), small = open.filter((b) => b.mini && b.full);
  // Nur nach vorn schauen: keine Gründe aufzählen, was gestern nicht gut war
  const rest = full.length ? `Für ${full.map((b) => esc(b.title)).join(' und ')} reicht heute die kleine Version.`
    : small.length ? 'Die kleine Version ist eingeplant. Das zählt genauso.' : 'Plane ruhig Pausen ein.';
  return `
    <section class="card form-hint ${level}">
      <div class="card-head"><h2>${icon(level === 'low' ? 'moon' : 'sun', 18)} ${level === 'low' ? 'Heute lieber sanft' : 'Gute Voraussetzungen'}</h2>
        <button class="icon-btn" data-act="formOff" aria-label="Hinweis für heute ausblenden" title="Für heute ausblenden">${icon('close', 16)}</button></div>
      <p>${level === 'low' ? rest : `Du hast gut geschlafen. ${esc(full[0].title)} passt heute gut.`}</p>
      ${level === 'low' && (full.length || small.length) ? `<div class="row gap wrap">${full.map((b) => btn(b, true)).join('')}${small.map((b) => btn(b, false)).join('')}</div>` : ''}
    </section>`;
}

/** Hinweis am Tag vor einer Nacht mit vielen Sternschnuppen, bis zum Morgengrauen */
function meteorCard() {
  const d = nightDate(clock(), position(getState().settings.place)), m = meteorsOn(d);
  if (!m) return '';
  return `
    <section class="card meteor-hint">
      ${meteorArt()}
      <h2>Heute Nacht viele Sternschnuppen</h2>
      <p>Am besten ${fmtClock(m.from)}–${fmtClock(m.to)}</p>
      <p class="small">${meteorText(m)}</p>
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
    : { off: 'Heute frei', vacation: 'Urlaub 🌴', sick: 'Gute Besserung 🤒' }[shift.type];

  let html = `
    <header class="page-head row between">
      <div>
      <p class="eyebrow">${fmtDateLong(d)}${n >= DAY ? ` · noch bis ${fmt(DAY_START)}` : ''}</p>
      <h1>${greeting(n)}</h1>
      ${shiftTxt ? `<p class="lede"><button class="day-pill" data-act="setShift" data-date="${d}" title="Schicht, Urlaub oder Krankheit ändern">${esc(shiftTxt)} ${icon('edit', 14)}</button></p>` : `<p class="lede"><button class="link" data-act="setShift" data-date="${d}">Schicht für heute eintragen</button></p>`}
      </div>
      ${arrangeBtn()}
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
        <a class="btn primary" href="#/woche">Woche planen ${icon('right', 16)}</a>
      </section>`;
  } else if (planIsStale(weekStart(d))) {
    html += `<section class="card notice">${icon('alert', 18)} <span>Es gibt Änderungen. <a href="#/woche">Plan aktualisieren</a></span></section>`;
  }

  html += meteorCard();

  // Inhalt je Kachel. Reihenfolge und Spalten bestimmt die Anordnung (tiles.js, arrange.js).
  const tile = { now: '', morning: '', tasks: '', habits: '', sky: '', timeline: '', evening: '' };

  // Jetzt & gleich
  tile.now = nowNext(blocks, night, n);

  // Morgen-Check-in: Schlaf
  const wrong = typo?.date === d ? typo : null;
  if (n < 14 * 60 && (!dayLog.sleep || wrong)) {
    const planned = yesterdayNight?.bed != null ? hhmm(yesterdayNight.bed) : st.settings.bedtime;
    tile.morning = `
      <section class="card checkin">
        <h2>Wie hast du geschlafen?</h2>
        ${scale('Schlaf', dayLog.sleep, ['😴', '🥱', '😐', '🙂', '✨'], 'sleep')}
        <label class="field inline"><span>Ins Bett gegangen um</span>
          ${timeInput('', wrong?.value || dayLog.bedActual || planned, 'data-act="bedActual"')}
        </label>
        ${wrong ? `<p class="hint" role="alert">${wrong.text}</p>` : ''}
      </section>`;
  }

  tile.morning += formCard(d, blocks);

  // Aufgabentafel: Wichtiges zuerst, samt Uhrzeit, wenn es heute eingeplant ist
  if (st.meta.onboarded || list('tasks').length) tile.tasks = taskBoard();

  // Gewohnheiten von heute
  const focus = blocks.filter((b) => b.kind === 'routine');
  if (focus.length || (st.meta.onboarded && list('routines').length)) {
    const doneN = focus.filter((b) => getCheck(b.date, b.id)?.done).length;
    tile.habits = `
      <section class="card">
        <div class="card-head"><h2>Gewohnheiten heute</h2>${focus.length ? `<span class="count">${doneN}/${focus.length}</span>` : ''}</div>
        ${focus.length ? `<div class="blk-list">${focus.map((b) => blockRow(b, { timer: true })).join('')}</div>` : '<p class="muted small">Heute nichts eingeplant.</p>'}
        <button class="btn ghost small sp-add" data-act="spontan">${icon('plus', 16)} Spontan geschafft</button>
      </section>`;
  }

  // Heute Abend: Schlafen & Wecker, daneben Sonnen- bzw. Mondstand
  const wakeTomorrow = wakeOn(addDays(d, 1));
  const wd = blocks.find((b) => b.kind === 'winddown');
  tile.sky = `
    <section class="card night">
      <div class="night-row">
        ${night?.bed != null ? `<div class="night-vals">
          ${wd ? `<div><span class="lbl">Abschalten</span><span class="val">${fmt(wd.start)}</span></div>` : ''}
          <div><span class="lbl">Schlafen</span><span class="val">${fmt(night.bed)}</span></div>
          ${wakeTomorrow != null ? `<div><span class="lbl">Wecker</span><span class="val">${fmt(wakeTomorrow)}</span></div>` : ''}
        </div>` : ''}
        <sky-view></sky-view>
      </div>
      <p class="sky-cap"></p><p class="sky-cap wx-cap" hidden></p>
      ${night?.shortBy > 0 ? `<p class="hint">${icon('moon', 14)} Ein ruhiger Abend tut heute gut.</p>` : ''}
    </section>`;

  tile.caffeine = caffeineCard(night?.bed ?? toMin(st.settings.bedtime), st.settings.caffeine, n);

  // Tagesablauf
  const timeline = blocks.filter((b) => b.kind !== 'sleep');
  if (timeline.length) {
    const wake = night?.wake;
    tile.timeline = `
      <section class="card">
        <div class="card-head"><h2>Tagesablauf</h2>${wake != null ? `<span class="muted small">Aufstehen ${fmt(wake)}</span>` : ''}</div>
        <div class="blk-list timeline">${timeline.map((b) => blockRow(b, { showNow: true })).join('')}</div>
      </section>`;
  }

  // Abend-Check-in
  const showEvening = n >= 16 * 60 || dayLog.mood;
  tile.evening = `
    <section class="card checkin ${showEvening ? '' : 'quiet'}">
      <h2>Wie war dein Tag?</h2>
      <div class="scale-row"><span class="lbl">Stimmung</span>${scale('Stimmung', dayLog.mood, MOODS, 'mood')}</div>
      <div class="scale-row"><span class="lbl">Energie</span>${scale('Energie', dayLog.energy, ['▁', '▂', '▄', '▆', '█'], 'energy')}</div>
      <label class="field"><span>Was war schön?</span>
        <textarea rows="2" data-act="dayNote" placeholder="Ein Satz genügt.">${esc(dayLog.note || '')}</textarea>
      </label>
    </section>`;

  return html + columnsHtml('today', tile);
}

/** Passt die Bettzeit zur letzten Nacht? Sonst steht der Hinweis darunter, und gesichert wird sie nicht. */
function checkBed(value) {
  const text = bedTypo(addDays(today(), -1), value);
  typo = text ? { date: today(), value, text } : null;
  return !text;
}

export const handlers = {
  click: {
    ...taskHandlers.click,
    check: (el, e) => { e.stopPropagation(); onCheck(getPlan(weekStart(el.dataset.date)), el.dataset.id); },
    timer: (el) => timerStart(getPlan(weekStart(el.dataset.date)), el.dataset.id),
    block: (el) => blockSheet(getPlan(weekStart(el.dataset.date)), el.dataset.id),
    setShift: (el) => shiftSheet(el.dataset.date),
    spontan: () => spontanSheet(),
    rest: () => restSheet(),
    arrange: () => arrangeSheet('today'),
    caf: (el) => setSettings({ caffeine: el.dataset.val }),
    flower: (el) => flowerSheet(el.dataset.id),
    mini: (el) => { setMini(weekStart(today()), el.dataset.id, el.dataset.val === '1'); toast(el.dataset.val === '1' ? 'Kleine Version eingeplant' : 'Volle Einheit eingeplant'); },
    formOff: () => setDay(today(), { formOff: true }),
    mood: (el) => { setDay(today(), { mood: Number(el.dataset.val) }); },
    energy: (el) => { setDay(today(), { energy: Number(el.dataset.val) }); },
    sleep: (el) => {
      const value = document.querySelector('[data-act=bedActual]')?.value || null, ok = checkBed(value);
      setDay(today(), { sleep: Number(el.dataset.val), ...(ok ? { bedActual: value } : {}) });
      if (ok) toast('Danke! Guten Start in den Tag.', { label: 'Ändern', run: () => setDay(today(), { sleep: null }) });
    },
  },
  // Schon beim Tippen gesichert: Schließt das Handy die App mitten im Satz, ist nichts weg
  input: {
    dayNote: (el) => setDay(today(), { note: el.value.trim() }),
  },
  change: {
    dayNote: (el) => setDay(today(), { note: el.value.trim() }),
    bedActual: (el) => { if (checkBed(el.value)) setDay(today(), { bedActual: el.value }); },
  },
};
