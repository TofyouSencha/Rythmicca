// Gemeinsame Bausteine für Heute- und Wochenansicht.

import { esc, icon, openSheet, confirmSheet, pick, segmented, toast } from '../ui.js';
import { fmt, hhmm, fmtDur, fmtDateLong, weekDates, weekStart, weekdayIdx, toMin, nowMin, today, fmtClock, fmtDateShort, diffDays, addDays, uid, DAY, DAY_START, WEEKDAYS } from '../time.js';
import { put, remove, get, getState, list, recentShiftTimes } from '../store.js';
import { FEELINGS, getCheck, setCheck, updateBlock, removeBlock, showerOf, setShower, saveEvent, removeEvent, restoreEvent, skipEvent, nextOf, repeatText, saveDays, getDay, setDay, weekDone, findSpontan, openToday, addSpontan, changeSpontan, removeSpontan, toggleTask, toggleSub, setSubFlower, subsOf, isBig, spareFor, usualDur, getPlan, calDefault, itemInCalendar, calChoice, setItemCalendar, setKindCalendar, meteorBlock, meteorsOn } from '../logic.js';
import * as google from '../google.js';
import { BETA } from '../env.js';
import { levelOf } from '../strength.js';
import { DEFAULT_SHOWER } from '../settings-defaults.js';
import { timeInput } from '../timefield.js';
import { dateInput } from '../datefield.js';
import { startTimer, timeable, timerFor } from './timer.js';
import { FLOWERS, TREES, MINIS, GRASSES, plantOf, grassOf, sprite, grow, blockOf } from '../garden.js';
import { eventBlock } from '../planner.js';

export const SHIFT_LABEL = { early: 'Früh', late: 'Spät', off: 'Frei', vacation: 'Urlaub', sick: 'Krank' };
export const ABSENT_EMOJI = { vacation: '🌴', sick: '🤒' };
export const isAbsent = (type) => type in ABSENT_EMOJI;
/** Hat diese Art von Tag Arbeitszeiten? */
export const isWork = (type) => type === 'early' || type === 'late';
export const SHIFT_DEFAULTS = { early: { start: '07:00', end: '15:30' }, late: { start: '13:30', end: '22:00' } };

/** Minuten jetzt, gerechnet ab dem Tag des Blocks */
const nowFor = (b) => nowMin() + DAY * diffDays(b.on || b.date, today());
/** Schon vorbei? Gilt für alles im Plan, auch ohne Haken (Schicht, Wege, Termine …) */
export const isPast = (b) => nowFor(b) >= b.end;

export function blockRow(b, { checkable = true, showNow = false, timer = false } = {}) {
  const check = getCheck(b.date, b.id);
  const isCheck = checkable && (b.kind === 'routine' || b.kind === 'task');
  const done = isDone(b);
  const skipped = check && check.done === false && check.skipped;
  const n = nowFor(b);
  const now = showNow && n >= b.start && n < b.end;
  const past = showNow && isPast(b);
  const dur = b.end - b.start;
  let sub = b.sub ? esc(b.sub) : '', title = b.title;
  if (b.kind === 'routine' || b.kind === 'task') {
    const mini = done && check ? !!check.mini : !!b.mini; // gemacht zählt mehr als geplant
    const r = get('routines', b.refId), real = mini === !!b.mini ? dur : mini ? r?.mini?.dur : b.full?.dur || r?.minDur;
    if (b.spontan) { sub = [fmtDur(dur), done && mini && 'Mini-Version', 'spontan'].filter(Boolean).join(' · '); } else {
    if (b.mini && !mini) title = b.full?.title || r?.name || title;
    sub = [real && fmtDur(real), mini && 'Mini-Version', b.alt && 'Ausweichzeit', b.fixed && 'feste Zeit', b.locked && icon('lock', 12)].filter(Boolean).join(' · ');
    }
  }
  if (b.kind === 'sleep') sub = `bis ${fmt(b.end)} · ${fmtDur(dur).replace(' Std', ' Std')}`;
  if (b.kind === 'shift') sub = `bis ${fmt(b.end)}`;
  if (b.kind === 'shower') sub = fmtDur(dur);
  if (b.kind === 'event') sub = `bis ${fmt(b.end)}${b.buffer ? ` · ${b.buffer} Min davor und danach frei` : ''}`;
  const feel = check?.feeling ? `<span class="feel-tag" title="${FEELINGS[check.feeling].label}">${FEELINGS[check.feeling].emoji}</span>` : '';
  return `
  <div class="blk k-${b.kind} ${b.color ? 'c-' + b.color : ''} ${b.important ? 'imp' : ''} ${done ? 'done' : ''} ${skipped ? 'skipped' : ''} ${now ? 'now' : ''} ${past ? 'past' : ''}"
       data-act="block" data-id="${b.id}" data-date="${b.date}" role="button" tabindex="0">
    <div class="blk-time">${fmt(b.start)}</div>
    <div class="blk-bar"></div>
    <div class="blk-main">
      <div class="blk-title"><span class="emo">${esc(b.emoji || '')}</span> ${esc(title)} ${feel}</div>
      ${sub ? `<div class="blk-sub">${sub}</div>` : ''}
    </div>
    ${isCheck ? `<span class="blk-act">${timer && timeable(b, done) ? `<button class="tm-btn" data-act="timer" data-id="${b.id}" data-date="${b.date}" aria-label="Timer für ${esc(b.title)}" title="${timerFor(b) || 'Timer starten'}">${icon('timer', 17)}</button>` : ''}<button class="chk ${done ? 'on' : ''}" data-act="check" data-id="${b.id}" data-date="${b.date}" aria-label="${done ? 'Erledigt' : 'Als erledigt markieren'}">${icon('check', 16)}</button></span>` : ''}
  </div>`;
}

/** Balken 😊/😐/😕. `n` = { good, ok, bad } */
export function feelBar(n) {
  const all = n.good + n.ok + n.bad;
  if (!all) return '';
  return `<div class="feelbar" role="img" aria-label="${n.good} gut, ${n.ok} okay, ${n.bad} nicht so">${Object.entries(FEELINGS).map(([k, f]) =>
    (n[k] ? `<span class="fb ${k}" style="width:${(n[k] / all) * 100}%" title="${n[k]}× ${f.label.toLowerCase()}"></span>` : '')).join('')}</div>`;
}

/** Pflanze, die mit der Stärke wächst: vom Keim mit einem Blattpaar bis zu vier */
function plant(v) {
  const h = 7 + 21 * v, top = 35 - h, pairs = Math.max(1, Math.ceil(v * 4));
  const leaf = (y, s, side) => `<path class="pl-leaf" d="M20 ${y.toFixed(1)}q${side * 4 * s} ${-7 * s} ${side * 11 * s} ${-6 * s}q${-side * 1 * s} ${8 * s} ${-side * 11 * s} ${6 * s}z"/>`;
  const leaves = Array.from({ length: pairs }, (_, i) => {
    const y = top + 1 + (i * (h - 3)) / pairs, s = 0.62 + 0.14 * Math.min(i, 2);
    return leaf(y, s, -1) + leaf(y, s, 1);
  }).join('');
  return `<svg class="plant" viewBox="0 0 40 40" aria-hidden="true"><path class="pl-soil" d="M8 36q12 -5 24 0z"/><path class="pl-stem" d="M20 35V${top.toFixed(1)}"/>${leaves}</svg>`;
}

/** Weiche Linie durch die Punkte, ohne über sie hinauszuschwingen */
function softLine(pts) {
  return pts.map(([x, y], i) => {
    if (!i) return `M${x} ${y}`;
    const [a, b] = pts[i - 1], mid = ((a + x) / 2).toFixed(1);
    return `C${mid} ${b} ${mid} ${y} ${x} ${y}`;
  }).join('');
}

/** Stärke einer Gewohnheit: Pflanze, sanfter Verlauf über 12 Wochen, Wort und Prozent. `s` aus strengths() */
export function strengthRow(s, { name = '' } = {}) {
  if (!s) return `<span class="strength empty">${plant(0)}<span class="st-txt">Wartet auf das erste Mal</span></span>`;
  const W = 240, H = 44, pct = Math.round(s.value * 100), word = levelOf(s.value);
  const n = s.curve.length;
  // rechts ist heute; ist die Gewohnheit jünger als 12 Wochen, beginnt die Linie weiter rechts
  const pts = s.curve.map((c, i) => [+(W - 5 - ((n - 1 - i) * (W - 10)) / 11).toFixed(1), +(H - 5 - c.v * (H - 10)).toFixed(1)]);
  const line = softLine(pts), [lx, ly] = pts[n - 1];
  return `<span class="strength" role="img" aria-label="Stärke${name ? ` von ${esc(name)}` : ''}: ${word}, ${pct} von 100">
    ${plant(s.value)}
    <svg class="st-curve" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
      <path class="st-base" d="M5 ${H - 4}H${W - 5}"/>
      ${n > 1 ? `<path class="st-area" d="${line}V${H - 4}H${pts[0][0]}Z"/><path class="st-line" d="${line}"/>` : ''}
      <path class="st-dot" d="M${lx} ${ly}h.01"/>
    </svg>
    <span class="st-txt"><b>${word}</b><span>${pct} %</span></span>
  </span>`;
}

function findBlock(plan, id) { return plan?.blocks.find((b) => b.id === id) || findSpontan(id); }

/** Erledigt? Aufgaben merken es sich selbst, Gewohnheiten im Check-in des Tages */
export const isDone = (b) => !!(b.kind === 'task' ? get('tasks', b.refId)?.done : getCheck(b.date, b.id)?.done);

/** Häkchen-Klick: sofort abhaken; bei Gewohnheiten danach eine Blume pflanzen und nach dem Gefühl fragen (freiwillig) */
export function onCheck(plan, id) {
  const b = findBlock(plan, id);
  if (!b) return;
  const c = getCheck(b.date, b.id);
  if (b.kind === 'task') {
    const wasDone = !!get('tasks', b.refId)?.done;
    setCheck(b, { done: !wasDone });
    if (!wasDone) taskPlant(b.refId);
    return;
  }
  if (c?.done && b.spontan) { removeSpontan(b); toast(`„${b.title}“ wieder entfernt`); return; }
  if (c?.done) { setCheck(b, { done: false, feeling: null, skipped: false }); return; }
  setCheck(b, { done: true, skipped: false });
  doneSheet(b);
}

/** Knopf „Geschafft“ im Fenster eines Eintrags. Schon abgehakt: führt zur Pflanze. */
const tickBtn = (b) => {
  if (!isDone(b)) return `<button type="button" class="btn soft" data-act="tick">${icon('check', 17)} Geschafft</button>`;
  const tree = b.kind === 'task' && isBig(get('tasks', b.refId)), f = (b.kind === 'task' ? get('tasks', b.refId) : getCheck(b.date, b.id))?.flower;
  return `<button type="button" class="btn soft ticked" data-act="tick">${sprite(plantOf(f, tree), 26)} Geschafft <span class="muted small">· Pflanze ändern</span></button>`;
};
/** Eintrag im Fenster abhaken oder, wenn er es schon ist, seine Pflanze zeigen */
function tick(plan, b) {
  const later = isDone(b);
  if (b.kind === 'event') { if (!later) setCheck(b, { done: true }); eventPlant(b, { later }); return; }
  if (!later) onCheck(plan, b.id); else if (b.kind === 'task') taskPlant(b.refId, { later }); else doneSheet(b, { later });
}

/** „Geschafft“ im Timer: abhaken, dann wie beim Häkchen. Wurde inzwischen neu geplant, zählt der heutige Platz oder sonst spontan. */
export function complete(plan, { id, refId }) {
  const b = findBlock(plan, id) || (refId && (openToday(refId) || addSpontan(refId)));
  if (!b) return;
  if (!isDone(b)) setCheck(b, { done: true, skipped: false });
  if (b.kind === 'task') taskPlant(b.refId); else doneSheet(b);
}

/** Timer für einen Block starten */
export function timerStart(plan, id) { const b = findBlock(plan, id); if (b) startTimer(b); }

/** Blume oder Baum in der Landschaft angetippt: zeigen, was dahintersteht, und ändern lassen */
export function flowerSheet(key) {
  const [kind, id] = key.replace(/^(sub\|[^|]*)\|/, '$1/').split('|');
  if (kind === 'task') { taskPlant(id, { later: true }); return; }
  if (kind === 'sub') { subPlant(...id.split('/')); return; }
  if (kind === 'week') { weekPlant(id); return; }
  const b = blockOf(key);
  if (b?.kind === 'event') eventPlant(b, { later: true }); else if (b) doneSheet(b, { later: true });
}

/** Gewohnheit an einem bestimmten Tag (Punkt im Rückblick): nachtragen oder ansehen, was eingetragen ist */
export function habitDaySheet(refId, date) {
  const plan = getPlan(weekStart(date));
  const all = (plan?.blocks || []).filter((b) => b.kind === 'routine' && b.refId === refId && b.date === date);
  const b = all.find((x) => !isDone(x)) || all[0];
  if (b) { dayBlockSheet(plan, b); return; }
  // Geschafft, aber nicht mehr im Plan
  const c = list('checks').find((x) => x.kind === 'routine' && x.refId === refId && x.date === date && x.done);
  if (c) flowerSheet(`${c.date}|${c.blockId}`);
}

/** Dasselbe Fenster wie nach dem Abhaken. Noch offen: Erst eine Auswahl oder „Erledigt“ trägt etwas ein. */
function dayBlockSheet(plan, b) {
  const done = isDone(b);
  doneSheet(b, { later: done, open: !done, cal: true, edit: b.spontan ? null : () => blockSheet(plan, b.id, { edit: true }) });
}

const pickerHtml = (items, cur) => `
    <div class="fl-pick ${items === TREES ? 'trees' : items === MINIS || items === GRASSES ? 'minis' : ''}" role="group" aria-label="${items === TREES ? 'Baum' : items === MINIS ? 'Mini-Pflanze' : items === GRASSES ? 'Gras' : 'Blume'} aussuchen">
      ${items.map((f) => `<button type="button" class="${cur === f.id ? 'on' : ''}" data-act="plant" data-val="${f.id}" aria-pressed="${cur === f.id}" aria-label="${f.name}" title="${f.name}">${sprite(f, items === TREES ? 84 : items === MINIS || items === GRASSES ? 64 : 52)}</button>`).join('')}
    </div>`;

/** Nur aussuchen: Ein Tipp pflanzt und schließt das Fenster. `undo` = nimmt den Haken zurück */
function plantSheet({ title, line, tree, grass = false, cur, save, key, where = '', undo = null, undoText = ['Haken entfernen', 'Haken entfernt'] }) {
  let now = cur;
  openSheet({
    title,
    body: `<p class="ok-line">${icon('check', 16)} <span>${line}</span></p>${pickerHtml(tree ? TREES : grass ? GRASSES : FLOWERS, cur)}
      <p class="fl-name muted">${cur ? `Gepflanzt: ${plantOf(cur, tree).name}` : `Ohne Auswahl wächst hier ${tree ? 'ein Setzling' : 'eine Knospe'}.`}</p>
      ${undo ? '<div class="row"><button type="button" class="btn ghost" data-act="undo">' + undoText[0] + '</button></div>' : ''}`,
    onClose: () => {
      if (!now || now === cur) return;
      grow(key);
      toast(`${plantOf(now, tree).name} gepflanzt${where}`);
    },
    handlers: {
      click: {
        plant: (el, _, { close }) => { now = el.dataset.val; save(now); pick(el); close(); },
        undo: (_, __, { close }) => { undo(); close(); toast(undoText[1]); },
      },
    },
  });
}

/** Aufgabe geschafft: Blume aussuchen, bei großen einen Baum. `all` = eben war der letzte Schritt dran */
export function taskPlant(id, { later = false, all = false } = {}) {
  const t = getState().tasks[id];
  if (!t?.done) return;
  const tree = isBig(t), what = t.important ? 'Wichtige Aufgabe, erledigt' : tree ? 'Große Aufgabe, erledigt' : 'Erledigt';
  plantSheet({
    title: t.title, tree, cur: plantOf(t.flower, tree).id === t.flower ? t.flower : null, key: `task|${id}`,
    line: later ? `${what} am ${fmtDateLong(today(t.doneAt))}`
      : `${all ? 'Alle Schritte geschafft!' : t.important ? 'Wichtiges geschafft!' : tree ? 'Großes geschafft!' : 'Erledigt!'} ${tree ? 'Dafür darfst du einen Baum pflanzen.' : 'Such dir eine Blume aus.'}`,
    save: (flower) => put('tasks', id, { flower }), undo: later || all ? () => toggleTask(id, false) : null,
    ...(all ? { undoText: ['Noch nicht fertig', 'Aufgabe bleibt offen'] } : {}),
  });
}

/** Gras angetippt: zeigen, für welchen Schritt es steht, und eine andere Art aussuchen lassen */
function subPlant(taskId, id) {
  const t = getState().tasks[taskId], s = subsOf(t).find((x) => x.id === id);
  if (!s?.done) return;
  plantSheet({
    title: s.title, grass: true, cur: grassOf(s).id, key: `sub|${taskId}|${id}`, line: `Schritt von „${esc(t.title)}“, erledigt am ${fmtDateLong(today(s.doneAt))}`,
    save: (flower) => setSubFlower(taskId, id, flower), undo: () => toggleSub(taskId, id, false),
  });
}

/** Schritte einer Aufgabe zum Abhaken */
export const subList = (t) => `<ul class="subs">${subsOf(t).map((s) => `
    <li><button type="button" class="sub ${s.done ? 'on' : ''}" data-act="sub" data-id="${t.id}|${s.id}" role="checkbox" aria-checked="${!!s.done}">
      <i class="chk ${s.done ? 'on' : ''}">${icon('check', 13)}</i><span>${esc(s.title)}</span></button></li>`).join('')}</ul>`;

/** Schritt angetippt: Sein Gras wächst sofort. War es der letzte, ist die ganze Aufgabe geschafft. Gibt zurück, ob das so ist. */
export function onSub(key) {
  const [taskId, id] = key.split('|'), s = subsOf(get('tasks', taskId)).find((x) => x.id === id);
  if (!s) return false;
  const all = toggleSub(taskId, id, !s.done);
  if (all) { toggleTask(taskId, true); taskPlant(taskId, { all }); return true; }
  if (!s.done) { toast(`${grassOf({ ...s, flower: null }).name} gepflanzt`); requestAnimationFrame(() => requestAnimationFrame(() => grow(`sub|${key}`))); }
  return false;
}

/** Termin geschafft: Blume aussuchen */
function eventPlant(b, { later = false } = {}) {
  const c = getCheck(b.date, b.id);
  if (!c?.done) return;
  plantSheet({
    title: `${b.emoji || ''} ${b.title}`, cur: plantOf(c.flower).id === c.flower ? c.flower : null, key: `${b.date}|${b.id}`,
    line: later ? `Geschafft am ${fmtDateLong(b.date)}` : 'Geschafft! Such dir eine Blume aus.',
    save: (flower) => setCheck(b, { flower }), undo: later ? () => setCheck(b, { done: false }) : null,
  });
}

/** Alle geplanten Gewohnheiten einer Woche geschafft: ein Baum für die Wochenwiese */
function weekPlant(ws) {
  const cur = getDay(ws).weekTree || null;
  plantSheet({
    title: 'Ganze Woche geschafft', tree: true, cur, key: `week|${ws}`, where: cur ? '' : '. Der Baum steht unten in „Woche“.',
    line: 'Jede geplante Gewohnheit dieser Woche ist abgehakt. Dafür gibt es einen Baum.',
    save: (weekTree) => setDay(ws, { weekTree }),
  });
}

/** Nach dem Abhaken: volle Einheit oder Mini-Version, Pflanze aussuchen, dann Gefühl und Notiz. Ein Tipp speichert sofort.
 *  `later` = schon länger erledigt, `open` = noch nicht abgehakt, `edit` = öffnet das Fenster zum Verschieben,
 *  `cal` = mit Schalter für den Google Kalender */
function doneSheet(b, { later = false, open = false, edit = null, cal = false } = {}) {
  const c = getCheck(b.date, b.id) || {};
  let feeling = c.feeling || null, flower = c.flower || null, mini = !!(c.done ? c : b).mini;
  const before = flower, wasMini = mini;
  let spare = b.spontan && !later ? spareFor(b) : null;
  const picks = { [mini]: flower }; // je Version gemerkt: Umschalten und zurück verliert die Auswahl nicht
  const past = b.date < today();
  const day = b.date === today() ? 'heute' : b.date === addDays(today(), -1) ? 'gestern' : `am ${fmtDateLong(b.date)}`;
  const ask = () => open && !isDone(b);
  const mark = (patch) => setCheck(b, { done: true, skipped: false, mini, ...patch });
  let then = null;
  const line = () => (ask() ? `${day[0].toUpperCase()}${day.slice(1)} geschafft?` : later ? `Geschafft am ${fmtDateLong(b.date)}` : mini ? 'Auch klein zählt! Such dir etwas aus.' : b.spontan ? 'Spontan geschafft, wie schön! Such dir eine Blume aus.' : 'Geschafft! Such dir eine Blume aus.');
  const chosen = () => (flower ? plantOf(flower).name : 'Noch keine ausgesucht');
  const when = () => `${fmt(b.start)} bis ${fmt(b.end)}`;
  const retime = (el, patch) => { b = changeSpontan(b, patch); el.closest('dialog').querySelector('.sp-when summary span').textContent = when(); };
  /** Zeile und Knöpfe passend zum Stand: noch offen oder eingetragen */
  const show = (dlg) => {
    dlg.querySelector('.ok-line').classList.toggle('ask', ask());
    dlg.querySelector('.ok-line span').textContent = line();
    dlg.querySelector('.fl-name').textContent = chosen();
    dlg.querySelector('[data-act=save]').textContent = ask() ? 'Erledigt' : 'Fertig';
  };
  const body = () => `
    <p class="ok-line ${ask() ? 'ask' : ''}">${icon('check', 16)} <span>${line()}</span></p>
    <div class="how">${segmented('how', { full: 'Volle Einheit', mini: 'Mini-Version' }, mini ? 'mini' : 'full', 'how')}</div>
    <div class="fl-swap ${mini ? 'is-mini' : ''}">${pickerHtml(FLOWERS, flower)}${pickerHtml(MINIS, flower)}</div>
    <p class="fl-name" role="status">${chosen()}</p>
    <p class="muted">Wie hat es sich angefühlt?</p>
    <div class="feel-pick">
      ${Object.entries(FEELINGS).map(([k, f]) => `
        <button class="feel ${feeling === k ? 'on' : ''}" data-act="feel" data-val="${k}">
          <span class="big">${f.emoji}</span><span>${f.label}</span>
        </button>`).join('')}
    </div>
    <label class="field"><span>Notiz (optional)</span>
      <textarea rows="2" name="note" placeholder="z. B. „Draußen laufen war super“">${esc(c.note || '')}</textarea>
    </label>
    ${b.spontan ? `<details class="sp-when"><summary>${icon('timer', 16)} <span>${when()}</span> <u>ändern</u></summary><div class="sp-time">
      <label class="field"><span>Beginn</span>${timeInput('', hhmm(b.start), 'data-act="spStart"')}</label>
      <label class="field"><span>Dauer (Min)</span><input type="number" min="5" step="5" inputmode="numeric" value="${b.end - b.start}" data-act="spDur"></label>
    </div></details>` : ''}
    ${spare ? `<div class="sp-spare"><span><b>${esc(b.title)}</b> ist diese Woche jetzt einmal öfter dabei als gewünscht.</span>
      <button type="button" class="btn small" data-act="spare">${WEEKDAYS[weekdayIdx(spare.date)]}, ${fmt(spare.start)} weglassen</button></div>` : ''}
    <div class="row between gap wrap">
      ${b.spontan ? `<button class="btn ghost danger-text" data-act="unSpontan">${icon('trash', 16)} Entfernen</button>` : later ? '<button class="btn ghost" data-act="uncheck">Haken entfernen</button>' : `<button class="btn ghost" data-act="skip">${past ? 'Diesmal' : 'Heute'} nicht – auch okay</button>`}
      <button class="btn primary" data-act="save">${ask() ? 'Erledigt' : 'Fertig'}</button>
    </div>
    ${edit || cal ? `<div class="done-foot">${edit ? '<button type="button" class="link" data-act="edit">Bearbeiten</button>' : ''}${cal ? calFoot(b, null, true) : ''}</div>` : ''}`;
  openSheet({
    title: `${b.emoji || ''} ${b.title}`,
    body: body(),
    draft: { key: `feel:${b.date}:${b.id}` }, // nur die Notiz; alles andere wird beim Antippen gespeichert
    onClose: () => {
      if (then) { then(); return; }
      if (flower && flower !== before) {
        grow(`${b.date}|${b.id}`);
        toast(`${plantOf(flower).name} ${past ? `für ${day.replace('am ', '')} ` : ''}gepflanzt`);
      }
      const ws = weekStart(b.date);
      if (!later && isDone(b) && weekDone(ws) && !getDay(ws).weekTree) weekPlant(ws);
    },
    handlers: {
      click: {
        how: (el, _, { dlg }) => {
          mini = el.dataset.val === 'mini';
          flower = picks[mini] || null;
          if (b.spontan) { // übliche Dauer der gewählten Version, das Ende bleibt
            retime(el, { start: Math.max(DAY_START, b.end - usualDur(b.refId, mini)) });
            dlg.querySelector('[data-act=spStart]').value = hhmm(b.start);
            dlg.querySelector('[data-act=spDur]').value = b.end - b.start;
          }
          if (!ask()) mark({ flower }); // noch offen: Die Version allein trägt nichts ein
          pick(el);
          dlg.querySelector('.fl-swap').classList.toggle('is-mini', mini);
          show(dlg);
        },
        plant: (el, _, { dlg }) => {
          flower = picks[mini] = el.dataset.val;
          mark({ flower });
          for (const x of el.parentNode.children) { x.classList.toggle('on', x === el); x.setAttribute('aria-pressed', x === el); }
          show(dlg);
        },
        spare: (el) => {
          removeBlock(weekStart(spare.date), spare.id);
          el.parentNode.innerHTML = `${icon('check', 16)} <span>${WEEKDAYS[weekdayIdx(spare.date)]}, ${fmt(spare.start)} ist wieder frei.</span>`;
          spare = null;
        },
        unSpontan: (_, __, { close }) => { flower = null; removeSpontan(b); close(); toast('Entfernt'); },
        feel: (el, _, { dlg }) => {
          feeling = el.dataset.val;
          mark({ feeling });
          pick(el);
          show(dlg);
        },
        edit: (_, __, { close }) => { then = edit; close(); },
        uncheck: (_, __, { close }) => {
          flower = null;
          setCheck(b, { done: false, skipped: false, feeling: null });
          close();
          toast('Haken entfernt');
        },
        save: (_, __, { close, dlg }) => {
          mark({ feeling, note: dlg.querySelector('[name=note]').value.trim() });
          close();
          if (flower === before || !flower) toast(mini && !wasMini ? 'Als Mini-Version gespeichert ✓' : feeling === 'good' ? 'Schön! 🌿' : 'Gespeichert ✓');
        },
        skip: (_, __, { close, dlg }) => {
          flower = null;
          setCheck(b, { done: false, skipped: true, feeling: null, note: dlg.querySelector('[name=note]').value.trim() });
          close();
          toast('Notiert 🌿');
        },
      },
      change: {
        cal: onCalFoot,
        spStart: (el) => {
          if (!el.value) return;
          let start = toMin(el.value);
          if (start < DAY_START) start += DAY; // nach Mitternacht gehört noch zum Tag davor
          retime(el, { start, end: start + b.end - b.start });
        },
        spDur: (el) => { retime(el, { end: b.start + Math.min(720, Math.max(5, Number(el.value) || 30)) }); },
      },
    },
  });
}

/** „Spontan geschafft“: aussuchen, was es war. Danach kommen Version, Pflanze, Gefühl und Uhrzeit. */
export function spontanSheet() {
  const t = today(), week = getPlan(weekStart(t))?.blocks || [];
  const note = (r) => {
    const open = openToday(r.id);
    if (open) return `heute um ${fmt(open.start)} geplant`;
    if (list('checks').some((c) => c.refId === r.id && c.date === t && c.done)) return 'heute schon geschafft';
    const next = week.find((b) => b.kind === 'routine' && b.refId === r.id && b.date > t);
    return next ? `geplant: ${WEEKDAYS[weekdayIdx(next.date)]}, ${fmt(next.start)}` : r.active ? '' : 'pausiert';
  };
  const all = list('routines').sort((a, b) => !!b.active - !!a.active);
  let then = null;
  openSheet({
    title: 'Spontan geschafft',
    body: `
      <p class="muted">Was hast du heute außer der Reihe geschafft?</p>
      <div class="sp-list">${all.map((r) => { const n = note(r); return `
        <button type="button" class="sp-row c-${r.color}" data-act="did" data-id="${r.id}">
          <span class="emo">${esc(r.emoji || '')}</span><span class="sp-name">${esc(r.name)}${n ? `<small>${n}</small>` : ''}</span>${icon('right', 18)}
        </button>`; }).join('')}</div>
      <form class="sp-other" data-act="other">
        <label class="field grow"><span>Etwas anderes</span><input name="title" placeholder="z. B. Keller aufgeräumt" autocomplete="off" required></label>
        <button class="btn">Eintragen</button>
      </form>`,
    onClose: () => then?.(),
    handlers: {
      click: {
        did: (el, _, { close }) => {
          let b = openToday(el.dataset.id);
          if (b) setCheck(b, { done: true, skipped: false }); else b = addSpontan(el.dataset.id);
          if (b) then = () => doneSheet(b);
          close();
        },
      },
      submit: {
        other: (form, _, { close }) => {
          const title = form.elements.title.value.trim(), id = uid(), now = Date.now();
          if (!title) return;
          // Kein eigener Ort nötig: eine Aufgabe, die schon erledigt ist
          put('tasks', id, { id, title, dur: 30, due: null, important: false, done: true, createdAt: now, doneAt: now });
          then = () => taskPlant(id);
          close();
        },
      },
    },
  });
}

/** Was in der Nacht zu erwarten ist. Die Zahl gilt für dunklen Himmel, in der Stadt sind es weniger. */
export const meteorText = (m) => `${m.name}, bei klarem und dunklem Himmel etwa ${m.rate} pro Stunde`;

/** Block antippen: Gewohnheiten/Aufgaben abhaken oder verschieben, Gewohnheiten vergangener Tage nachtragen, sonst Info */
export function blockSheet(plan, id, { edit = false } = {}) {
  if (id?.startsWith('ev-')) { // Serien: `ev-<Serie>@<Tag>`
    const [key, on] = id.slice(3).split('@');
    const e = get('events', key);
    if (e) eventSheet(e, { on });
    return;
  }
  if (id?.startsWith('meteor-')) {
    const b = meteorBlock(id.slice(7)), m = meteorsOn(id.slice(7));
    if (b) {
      openSheet({
        title: `${b.emoji} Viele Sternschnuppen`,
        body: `<p class="big-time">${fmtClock(m.from)} – ${fmtClock(m.to)}</p><p class="muted">${meteorText(m)}</p>${calFoot(b, plan)}`,
        handlers: { change: { cal: onCalFoot } },
      });
    }
    return;
  }
  const b = findBlock(plan, id);
  if (!b) return;
  if (b.spontan && isDone(b)) { doneSheet(b, { later: true, cal: true }); return; }
  if (b.kind === 'routine' && b.date < today() && !edit) { dayBlockSheet(plan, b); return; }
  const editable = b.kind === 'routine' || b.kind === 'task';
  if (b.kind === 'shower') {
    const parent = plan.blocks.find((x) => x.id === b.parent);
    openSheet({
      title: '🚿 Duschen',
      body: `<p class="big-time">${fmt(b.start)} – ${fmt(b.end)}</p>
        <p class="muted">Gehört zu ${parent ? `<strong>${esc(parent.title)}</strong>` : 'der Einheit davor'}.</p>
        <div class="row end"><button class="btn ghost danger-text" data-act="del">${icon('trash', 16)} Duschen entfernen</button></div>${calFoot(b, plan)}`,
      handlers: { change: { cal: onCalFoot }, click: { del: (_, __, { close }) => { const undo = removeBlock(plan.weekStart, b.id); close(); toast('Entfernt', { label: 'Rückgängig', run: undo }); } } },
    });
    return;
  }
  if (!editable) {
    const info = {
      shift: 'Ändern unter Woche → Schichten.',
      prep: 'Dauer in den Einstellungen.',
      commute: 'Fahrzeit und Puffer in den Einstellungen.',
      sleep: 'Die App hält deine Schlafenszeit möglichst gleich.',
      winddown: 'Bildschirme weg, Licht dimmen, vielleicht Tee.',
    }[b.kind] || '';
    openSheet({
      title: `${b.emoji || ''} ${b.title}`,
      body: `<p class="big-time">${fmt(b.start)} – ${fmt(b.end)}</p><p class="muted">${esc(info)}</p>${calFoot(b, plan)}`,
      handlers: { change: { cal: onCalFoot } },
    });
    return;
  }
  const days = weekDates(weekStart(b.date));
  const existing = showerOf(plan, b.id);
  const hasShower = !!existing;
  const r = b.kind === 'routine' ? get('routines', b.refId) : null;
  const showerDur = existing ? existing.end - existing.start : (r?.shower?.dur || DEFAULT_SHOWER.dur);
  const body = `
    <div class="row gap wrap tick-row">${tickBtn(b)}${timeable(b, isDone(b)) ? `<button type="button" class="btn soft" data-act="timer">${icon('timer', 17)} ${timerFor(b) ? `Timer öffnen (${timerFor(b)})` : 'Timer starten'}</button>` : ''}</div>${b.kind === 'task' && subsOf(get('tasks', b.refId)).length ? subList(get('tasks', b.refId)) : ''}
    <form data-act="saveBlock" class="stack">
      <label class="field"><span>Tag</span>
        <select name="date">${days.map((d) => `<option value="${d}" ${d === b.date ? 'selected' : ''}>${fmtDateShort(d)}</option>`).join('')}</select>
      </label>
      <div class="row gap">
        <label class="field grow"><span>Beginn</span>${timeInput('start', hhmm(b.start), 'required')}</label>
        <label class="field grow"><span>Dauer (Min)</span><input type="number" name="dur" min="5" max="720" step="5" value="${b.end - b.start}" required></label>
      </div>
      ${b.kind === 'routine' ? `<label class="switch"><input type="checkbox" name="shower" ${hasShower ? 'checked' : ''}><span>🚿 Danach duschen <span class="muted">(${showerDur} Min)</span></span></label>` : ''}
      <p class="hint">${icon('lock', 14)} Bleibt beim Neu-Planen an seinem Platz.</p>
      <div class="row between gap">
        <button type="button" class="btn ghost danger-text" data-act="del">${icon('trash', 16)} Aus Plan entfernen</button>
        <button class="btn primary">Speichern</button>
      </div>
    </form>${calFoot(b, plan)}`;
  openSheet({
    title: `${b.emoji || ''} ${b.title}`,
    body,
    draft: { key: `block:${b.id}` },
    handlers: {
      change: { cal: onCalFoot },
      submit: {
        saveBlock: (form, _, { close }) => {
          const f = new FormData(form);
          let start = toMin(f.get('start'));
          if (start < DAY_START) start += DAY; // nach Mitternacht gehört noch zum Abend dieses Tages
          const dur = Math.max(5, Number(f.get('dur')) || 30);
          const date = f.get('date');
          const wantShower = b.kind === 'routine' && f.get('shower') === 'on';
          updateBlock(plan.weekStart, b.id, { date, start, end: start + dur });
          if (b.kind === 'routine' && wantShower !== hasShower) setShower(plan.weekStart, b.id, wantShower, showerDur);
          close();
          const end = start + dur + (wantShower ? showerDur : 0);
          const clash = plan.blocks.filter((x) => x.id !== b.id && x.parent !== b.id && x.date === date && x.kind !== 'sleep' && x.start < end && x.end > start);
          toast(clash.length
            ? `Verschoben, liegt neben ${clash.map((x) => x.title).join(', ')}`
            : 'Verschoben');
        },
      },
      click: {
        del: (_, __, { close }) => { const undo = removeBlock(plan.weekStart, b.id); close(); toast('Aus dem Plan entfernt', { label: 'Rückgängig', run: undo }); },
        tick: (_, __, { close }) => { close(); tick(plan, b); },
        sub: (el, _, { close }) => { if (onSub(el.dataset.id)) close(); else el.closest('.subs').outerHTML = subList(get('tasks', b.refId)); },
        timer: (_, __, { close }) => { close(); startTimer(b); },
      },
    },
  });
}

// ---------- Im Google Kalender oder nur hier ----------

/** Arten von Einträgen, wie sie in den Einstellungen heißen */
export const CAL_LABEL = {
  shift: 'Schichten', event: 'Termine', commute: 'Wege zur Arbeit', prep: 'Fertigmachen & Essen', routine: 'Gewohnheiten', shower: 'Duschen',
  task: 'Wichtige Aufgaben', taskRest: 'Andere Aufgaben', winddown: 'Abschalten', bedtime: 'Schlafenszeit (Erinnerung)', meteor: 'Sternschnuppen (Erinnerung)',
};
/** Ohne Google braucht es die Schalter in den Fenstern nicht */
const showCal = () => google.isLinked() || BETA;

/** Schalter in den Formularen von Gewohnheit, Aufgabe und Termin */
export const calField = (kind, rec) => (showCal()
  ? `<label class="switch"><input type="checkbox" name="cal" ${itemInCalendar(kind, rec) ? 'checked' : ''}><span>Im Google Kalender</span></label>` : '');
/** Auswahl aus dem Formular, oder unverändert, wenn es den Schalter nicht gibt. `rec` = Stand nach dem Speichern */
export const calOf = (form, kind, rec) => (form.elements.cal ? calChoice(kind, rec, form.elements.cal.checked) : rec.cal ?? null);
/** Wird eine Aufgabe wichtig (oder nicht mehr), folgt der Schalter der passenden Grundregel, außer er stand schon anders */
export function followImportant(el) {
  const cal = el.form.elements.cal;
  if (cal && cal.checked === calDefault('task', { important: !el.checked })) cal.checked = calDefault('task', { important: el.checked });
}

/** Schalter unter dem Fenster eines Blocks: wirkt sofort, für die ganze Gewohnheit bzw. diese Art von Eintrag. `short` = ohne Namen */
function calFoot(b, plan, short = b.kind === 'task') {
  if (!showCal()) return '';
  const item = b.kind === 'routine' || b.kind === 'task', rec = item && get(b.kind === 'routine' ? 'routines' : 'tasks', b.refId);
  const key = b.kind === 'sleep' ? 'bedtime' : b.kind;
  if (item ? !rec : !(key in CAL_LABEL)) return '';
  if (key === 'shower') { // ohne seine Gewohnheit steht auch das Duschen nicht im Kalender
    const p = plan.blocks.find((x) => x.id === b.parent), r = p && get('routines', p.refId);
    if (r && !itemInCalendar('routine', r)) return '';
  }
  const on = item ? itemInCalendar(b.kind, rec) : calDefault(key);
  return `<label class="switch cal-foot"><input type="checkbox" data-act="cal" data-kind="${key}" data-id="${item ? b.refId : ''}" ${on ? 'checked' : ''}>
    <span>${short ? '' : `${esc(item ? rec.name : CAL_LABEL[key].replace(' (Erinnerung)', ''))}<br>`}${short ? 'Im Google Kalender' : '<span class="muted small">im Google Kalender</span>'}</span></label>`;
}
const onCalFoot = (el) => { if (el.dataset.id) setItemCalendar(el.dataset.kind, el.dataset.id, el.checked); else setKindCalendar(el.dataset.kind, el.checked); };

const EVENT_EMOJIS = ['📅', '🥂', '🍽️', '🎂', '🎬', '🩺', '✂️', '☎️'];

const REPEAT = { no: 'Nie', day: 'Jeden Tag', w1: 'Jede Woche', w2: 'Alle 2 Wochen', w3: 'Alle 3 Wochen', w4: 'Alle 4 Wochen' };

/**
 * Termin anlegen oder bearbeiten. `e` = vorhandener Termin oder { date }. `on` = der angetippte Tag
 * einer Serie. `instead` = { id, date }: ersetzt diesen einen Tag der Serie.
 */
export function eventSheet(e = {}, { on = null, instead = null } = {}) {
  const isNew = !e.id;
  const v = { title: '', emoji: '📅', date: today(), start: '18:00', end: '20:00', buffer: 30, note: '', overWork: false, ...e };
  const r = e.repeat;
  // Auswahl im Fenster: Art der Wiederholung, Wochentage, ausgelassene Tage
  Object.assign(v, { rep: !r ? 'no' : r.every === 1 && !r.days?.length ? 'day' : `w${r.every}`, days: [...(r?.days || [])], skip: [...(r?.skip || [])] });
  const weekly = () => v.rep[0] === 'w';
  const repeatOf = (f) => (v.rep === 'no' ? null : {
    every: weekly() ? Number(v.rep[1]) : 1, days: weekly() && v.days.length < 7 ? [...v.days].sort() : [],
    until: f.until.value || null, skip: v.skip, anchor: r && f.date.value === e.date ? r.anchor : weekStart(f.date.value || v.date),
  });
  /** Die nächsten Termine, so wie es gerade eingestellt ist */
  const preview = (f) => {
    const el = f.querySelector('.rep-next');
    if (v.rep === 'no' || !f.date.value) return;
    const s = { date: f.date.value, repeat: repeatOf(f) };
    const out = [];
    for (let d = nextOf(s); d && out.length < 3; d = nextOf(s, addDays(d, 1))) out.push(fmtDateShort(d));
    el.textContent = out.length ? `Nächste Termine: ${out.join(' · ')}${out.length === 3 ? ' …' : ''}` : 'Mit diesen Angaben gibt es keinen Termin mehr.';
  };
  const showRepeat = (f) => {
    f.querySelector('.rep-only').hidden = v.rep === 'no';
    f.querySelector('.rep-days').hidden = !weekly();
    f.querySelector('.date-label').textContent = v.rep === 'no' ? 'Tag' : 'Beginnt am';
    f.querySelectorAll('.rep-days .day').forEach((b) => {
      const sel = v.days.includes(Number(b.dataset.i));
      b.classList.toggle('on', sel);
      b.setAttribute('aria-pressed', sel);
    });
    preview(f);
  };
  // Abhaken lässt sich ein bestimmter Termin, sobald sein Tag da ist (bei einer Serie der angetippte)
  const day = r ? on : e.date;
  const done = !isNew && !instead && day && day <= today() ? eventBlock({ ...e, date: day, ...(r ? { id: `${e.id}@${day}`, series: e.id } : {}) }) : null;
  const buffers = [...new Set([0, 15, 30, 45, 60, 90, 120, v.buffer])].sort((a, b) => a - b);
  const nextDay = (f) => { f.querySelector('.ev-next').hidden = !(f.end.value && f.start.value && toMin(f.end.value) <= toMin(f.start.value)); };
  let lastDate = v.date, single = null;
  const body = () => `
      ${done ? `<div class="row gap wrap tick-row">${tickBtn(done)}</div>` : ''}
      ${r && on ? `<div class="occ">
        <p><strong>${fmtDateLong(on)}</strong><br><span class="muted small">Gehört zu einer Serie: ${esc(repeatText(e))}</span></p>
        <div class="row gap wrap">
          <button type="button" class="btn soft small" data-act="onlyThis">${icon('edit', 15)} Nur diesen ändern</button>
          <button type="button" class="btn ghost small" data-act="skipThis">Diesen auslassen</button>
        </div>
      </div><h3 class="occ-all">Ganze Serie</h3>` : ''}
      <form data-act="saveEvent" class="stack">
        <label class="field"><span>Was?</span><input name="title" value="${esc(v.title)}" placeholder="z. B. Verabredung mit Alex" required autocomplete="off" ${isNew && !instead ? 'autofocus' : ''}></label>
        <div class="chips" role="group" aria-label="Symbol">${[...new Set([v.emoji, ...EVENT_EMOJIS])].map((x) =>
          `<button type="button" class="chip ev-emo ${x === v.emoji ? 'on' : ''}" data-act="evEmoji" data-val="${esc(x)}" aria-pressed="${x === v.emoji}">${esc(x)}</button>`).join('')}</div>
        <label class="field"><span class="date-label">${v.rep === 'no' ? 'Tag' : 'Beginnt am'}</span>${dateInput('date', v.date, 'data-act="evDate" required')}</label>
        <div class="row gap">
          <label class="field grow"><span>Beginn</span>${timeInput('start', v.start, 'data-act="evStart" required')}</label>
          <label class="field grow"><span>Ende</span>${timeInput('end', v.end, 'data-act="evEnd" required')}</label>
        </div>
        <p class="hint ev-next" ${toMin(v.end) <= toMin(v.start) ? '' : 'hidden'}>${icon('moon', 14)} Endet am nächsten Tag.</p>
        ${instead ? '' : `<div class="field"><span>Wiederholen</span>${segmented('rep', REPEAT, v.rep, 'evRep')}</div>`}
        <div class="stack rep-only" ${v.rep === 'no' ? 'hidden' : ''}>
          <div class="field rep-days" ${weekly() ? '' : 'hidden'}><span>An diesen Tagen</span>
            <div class="days">${WEEKDAYS.map((w, i) => `<button type="button" class="day ${v.days.includes(i) ? 'on' : ''}" data-act="evDay" data-i="${i}" aria-pressed="${v.days.includes(i)}">${w}</button>`).join('')}</div>
          </div>
          <label class="field"><span>Letzter Tag (leer = ohne Ende)</span>${dateInput('until', r?.until, 'data-act="evUntil"')}</label>
          <label class="switch"><input type="checkbox" name="overWork" ${v.overWork ? 'checked' : ''}><span>Auch an Arbeitstagen eintragen</span></label>
          ${v.skip.length ? `<button type="button" class="btn ghost small-btn" data-act="evUnskip">Ausgelassene Termine wieder aufnehmen (${v.skip.length})</button>` : ''}
          <p class="muted small rep-next" role="status"></p>
          ${r && e.date < today() ? '<p class="muted small">Gilt ab jetzt.</p>' : ''}
        </div>
        <label class="field"><span>Davor und danach freihalten (Weg, Fertigmachen)</span>
          <select name="buffer">${buffers.map((m) => `<option value="${m}" ${m === v.buffer ? 'selected' : ''}>${m ? `je ${fmtDur(m)}` : 'nichts extra'}</option>`).join('')}</select>
        </label>
        <label class="field"><span>Notiz (optional)</span><textarea name="note" rows="2">${esc(v.note || '')}</textarea></label>
        ${calField('event', v)}
        <div class="row between gap">
          ${isNew ? '<span></span>' : `<button type="button" class="btn ghost danger-text" data-act="delEvent">${icon('trash', 16)} ${r ? 'Serie löschen' : 'Löschen'}</button>`}
          <button class="btn primary">${isNew && !instead ? 'Eintragen' : 'Speichern'}</button>
        </div>
      </form>`;
  const { dlg: sheet } = openSheet({
    title: instead ? 'Nur dieser Termin' : isNew ? 'Neuer Termin' : 'Termin',
    body: body(),
    draft: {
      key: `event:${instead ? `${instead.id}@${instead.date}` : isNew ? 'new' : v.id}`,
      get: () => ({ emoji: v.emoji, rep: v.rep, days: v.days, skip: v.skip }),
      set: (d) => Object.assign(v, d),
      html: body,
      after: (dlg) => { const f = dlg.querySelector('form'); lastDate = f.date.value || lastDate; nextDay(f); showRepeat(f); },
    },
    handlers: {
      click: {
        evEmoji: (el) => { v.emoji = el.dataset.val; pick(el); },
        evRep: (el) => {
          const f = el.closest('form');
          v.rep = el.dataset.val;
          pick(el);
          if (weekly() && !v.days.length) v.days = [weekdayIdx(f.date.value || v.date)];
          // Aus der Serie wird ein einzelner Termin: der angetippte oder der nächste, nicht der allererste
          if (r && v.rep === 'no' && f.date.value === e.date) f.date.value = lastDate = single = on || nextOf(e) || e.date;
          else if (single && v.rep !== 'no' && f.date.value === single) { f.date.value = lastDate = e.date; single = null; }
          showRepeat(f);
        },
        evDay: (el) => {
          const i = Number(el.dataset.i);
          const next = v.days.includes(i) ? v.days.filter((x) => x !== i) : [...v.days, i];
          if (next.length) v.days = next; // mindestens ein Tag
          showRepeat(el.closest('form'));
        },
        evUnskip: (el) => { v.skip = []; const f = el.closest('form'); el.remove(); preview(f); },
        tick: (_, __, { close }) => { close(); tick(null, done); },
        onlyThis: (_, __, { close }) => {
          close();
          const { id, repeat: _r, ...one } = e;
          eventSheet({ ...one, date: on }, { instead: { id, date: on } });
        },
        skipThis: (_, __, { close }) => { skipEvent(v.id, on); close(); toast(`${e.title}: am ${fmtDateShort(on)} ausgelassen`); },
        delEvent: async (_, __, { close }) => {
          close();
          if (r && !(await confirmSheet('Serie löschen?', `Vergangene Termine von „${e.title}“ bleiben.`, 'Serie löschen', true))) return;
          const check = removeEvent(v.id);
          if (r) toast('Serie gelöscht'); else toast('Termin gelöscht', { label: 'Rückgängig', run: () => restoreEvent(e, check) });
        },
      },
      change: {
        evDate: (el) => {
          if (!el.value) return;
          // Ist nur der Wochentag des Beginns gewählt, wandert er mit
          if (v.days.length === 1 && v.days[0] === weekdayIdx(lastDate)) v.days = [weekdayIdx(el.value)];
          lastDate = el.value;
          showRepeat(el.form);
        },
        evUntil: (el) => preview(el.form),
        evStart: (el) => nextDay(el.form), // das Ende bleibt, wie es eingetragen ist
        evEnd: (el) => nextDay(el.form),
      },
      submit: {
        saveEvent: (form, _, { close }) => {
          const f = new FormData(form);
          const title = String(f.get('title') || '').trim();
          if (!title) return;
          const date = f.get('date');
          const repeat = repeatOf(form);
          if (repeat && !nextOf({ date, repeat })) { form.until.focus(); return; } // der Hinweis steht darunter
          saveEvent(v.id, {
            title, emoji: v.emoji, date, start: f.get('start'), end: f.get('end'),
            buffer: Number(f.get('buffer')) || 0, note: String(f.get('note') || '').trim(),
            repeat, overWork: !!repeat && f.get('overWork') === 'on', cal: calOf(form, 'event', v),
          }, { instead });
          close();
          const when = repeat ? repeatText({ repeat }) : fmtDateShort(date);
          toast(`${title}: ${when}`);
        },
      },
    },
  });
  showRepeat(sheet.querySelector('form'));
}

/** Schicht für einen Tag eintragen */
export function shiftSheet(date) {
  const cur = get('shifts', date);
  let type = cur?.type || 'early';
  const times = () => {
    const c = cur && cur.type === type ? cur : null;
    return c?.start ? { start: c.start, end: c.end } : (recentShiftTimes(type, 1)[0] || SHIFT_DEFAULTS[type] || {});
  };
  const quick = (t) => {
    const r = recentShiftTimes(t);
    const list = r.length ? r : [SHIFT_DEFAULTS[t]];
    return `<div class="chips">${list.map((x) => `<button type="button" class="chip" data-act="quick" data-start="${x.start}" data-end="${x.end}">${fmt(x.start)}–${fmt(x.end)}</button>`).join('')}</div>`;
  };
  const renderFields = () => {
    const t = times();
    if (isAbsent(type)) {
      const s = getState().settings;
      const also = [s.vacationHabits && 'Gewohnheiten', s.vacationTasks && 'Aufgaben'].filter(Boolean).join(' und ');
      return `<p class="muted">${type === 'sick'
        ? 'Gute Besserung! Gewohnheiten und Aufgaben ruhen.'
        : `Schöne Zeit! ${also ? `${also} laufen weiter.` : 'Gewohnheiten und Aufgaben ruhen.'}`}</p>
        <label class="field"><span>Bis einschließlich</span>${dateInput('until', date, `min="${date}" max="${addDays(date, 59)}" required`)}</label>`;
    }
    return type === 'off'
      ? '<p class="muted">Frei 🌿</p>'
      : `${quick(type)}
         <div class="row gap">
           <label class="field grow"><span>Beginn</span>${timeInput('start', t.start, 'required')}</label>
           <label class="field grow"><span>Ende</span>${timeInput('end', t.end, 'required')}</label>
         </div>`;
  };
  const body = () => `
      <form data-act="saveShift" class="stack">
        ${segmented('type', SHIFT_LABEL, type, 'type')}
        <div class="shift-fields">${renderFields()}</div>
        <p class="hint warn same-time" role="status" hidden>Beginn und Ende sind gleich. Bitte eine der Zeiten ändern.</p>
        <div class="row between gap">
          ${cur ? '<button type="button" class="btn ghost danger-text" data-act="clear">Eintrag löschen</button>' : '<span></span>'}
          <button class="btn primary">Übernehmen</button>
        </div>
      </form>`;
  openSheet({
    title: fmtDateLong(date),
    body: body(),
    draft: { key: `shift:${date}`, get: () => ({ type }), set: (d) => { type = d.type; }, html: body },
    handlers: {
      click: {
        type: (el, _, { dlg: d }) => {
          type = el.dataset.val;
          pick(el);
          d.querySelector('.shift-fields').innerHTML = renderFields();
        },
        quick: (el, _, { dlg: d }) => {
          d.querySelector('[name=start]').value = el.dataset.start;
          d.querySelector('[name=end]').value = el.dataset.end;
        },
        clear: (_, __, { close }) => { if (isAbsent(cur.type)) saveDays([date], null); else remove('shifts', date); close(); },
      },
      submit: {
        saveShift: (form, _, { close }) => {
          const f = new FormData(form), same = isWork(type) && f.get('start') === f.get('end');
          form.querySelector('.same-time').hidden = !same;
          if (same) return;
          close();
          const shift = { type, start: f.get('start'), end: f.get('end') };
          if (isAbsent(type)) {
            const n = Math.max(0, Math.min(59, diffDays(date, f.get('until') || date)));
            saveDays(Array.from({ length: n + 1 }, (_, i) => addDays(date, i)), { type });
            toast(`${ABSENT_EMOJI[type]} ${SHIFT_LABEL[type]} ${n ? `bis ${fmtDateShort(addDays(date, n))} ` : ''}eingetragen`);
          } else if (cur && isAbsent(cur.type)) {
            saveDays([date], shift); // wieder gesund oder zurück aus dem Urlaub
            toast('Eingetragen');
          } else put('shifts', date, { ...shift, deleted: false });
        },
      },
    },
  });
}
