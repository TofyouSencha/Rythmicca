import { esc, icon, toast, confirmSheet, openSheet, pick, segmented } from '../ui.js';
import { fmt, fmtAxis, fmtClock, fmtDay, fmtRange, hhmm, isoWeek, weekDates, weekdayIdx, weekStart, addDays, today, WEEKDAYS, parseIso, toMin, DAY } from '../time.js';
import { get, put, getState, setExported } from '../store.js';
import { shownOn, getPlan, generatePlan, planIsStale, updateBlock, eventsBetween, repeatText, restOn, getDay, setDay, shownNight, bedTypo } from '../logic.js';
import { timeInput } from '../timefield.js';
import { blockRow, blockSheet, shiftSheet, eventSheet, flowerSheet, onCheck, isDone, isPast, isWork, isAbsent, SHIFT_LABEL, ABSENT_EMOJI } from './common.js';
import * as google from '../google.js';
import { planToIcs, download } from '../ics.js';
import { arrangeSheet, arrangeBtn, flowHtml, tileOrder } from './arrange.js';
import { importSheet } from './import.js';
import { meadow } from '../garden.js';
import { PREFIX } from '../env.js';
import { gameOn } from '../spiel.js';
import { weekIsle } from './spiel.js';

let ws = weekStart(today());

export function setWeek(w) { ws = w; }
export const shownWeek = () => ws;

// Bleibt die App über den Sonntag hinaus offen, geht die Ansicht mit in die neue Woche
let current = ws;
function follow() {
  const now = weekStart(today());
  if (ws === current) ws = now;
  current = now;
}

// Handy: Liste oder Raster, am PC immer Raster (Breite wie in app.css)
const VIEW_KEY = `${PREFIX}weekView`;
const viewMode = () => (localStorage.getItem(VIEW_KEY) === 'grid' ? 'grid' : 'list');
export const isWide = matchMedia('(min-width: 960px)');

// ---------- Ziehen & Ablegen im Wochenraster ----------
// Maus: einfach ziehen. Touch: kurz gedrückt halten, dann ziehen (sonst scrollt die Seite normal).
const DRAG_KINDS = new Set(['routine', 'task']);
const SNAP = 5;
let drag = null;
let swallowUntil = 0;

function dragTarget(x, y) {
  const cols = [...drag.grid.querySelectorAll('.g-col')];
  const rects = cols.map((c) => c.getBoundingClientRect());
  let i = rects.findIndex((r) => x >= r.left && x <= r.right);
  if (i < 0) i = x < rects[0].left ? 0 : x > rects[rects.length - 1].right ? cols.length - 1
    : rects.reduce((bi, r, j) => (Math.abs(x - (r.left + r.right) / 2) < Math.abs(x - (rects[bi].left + rects[bi].right) / 2) ? j : bi), 0);
  const dur = drag.b.end - drag.b.start;
  let start = drag.lo + (y - drag.offY - rects[i].top) / drag.k;
  start = Math.round(start / SNAP) * SNAP;
  start = Math.max(drag.lo, Math.min(drag.hi - dur, start));
  return { col: cols[i], date: cols[i].dataset.date, start, end: start + dur };
}

function dragMove(x, y) {
  const t = dragTarget(x, y);
  drag.target = t;
  if (drag.ghost.parentNode !== t.col) t.col.appendChild(drag.ghost);
  drag.ghost.style.top = `${(t.start - drag.lo) * drag.k + 1}px`;
  drag.ghost.dataset.time = `${fmt(t.start)}–${fmt(t.end)}`;
  // am Rand mitscrollen (Raster auf dem Handy scrollt seitlich, die Seite nach oben/unten)
  const sc = drag.grid.querySelector('.g-scroll');
  const r = sc.getBoundingClientRect();
  if (x > r.right - 36) sc.scrollLeft += 14; else if (x < r.left + 60) sc.scrollLeft -= 14;
  if (y > window.innerHeight - 50) window.scrollBy(0, 14); else if (y < 70) window.scrollBy(0, -14);
}

function dragStart() {
  if (!drag || drag.active) return;
  drag.active = true;
  navigator.vibrate?.(12);
  const g = drag.el.cloneNode(true);
  g.classList.add('ghost');
  g.classList.remove('half');
  g.removeAttribute('data-act');
  g.style.left = g.style.right = ''; // beim Ziehen über die ganze Breite, auch wenn es sich den Platz teilt
  drag.ghost = g;
  drag.el.classList.add('dragging');
  document.body.classList.add('is-dragging');
  dragMove(drag.x, drag.y);
}

function dragEnd(commit) {
  if (!drag) return;
  clearTimeout(drag.timer);
  const d = drag;
  drag = null;
  document.body.classList.remove('is-dragging');
  if (!d.active) return;
  swallowUntil = Date.now() + 500;
  d.ghost?.remove();
  d.el.classList.remove('dragging');
  const t = d.target;
  if (!commit || !t || (t.date === d.b.date && t.start === d.b.start)) return;
  const plan = getPlan(ws);
  updateBlock(ws, d.b.id, { date: t.date, start: t.start, end: t.end });
  const clash = (plan?.blocks || []).filter((o) => o.date === t.date && o.id !== d.b.id && o.parent !== d.b.id &&
    o.kind !== 'sleep' && o.start < t.end && o.end > t.start);
  toast(`${d.b.title}: ${WEEKDAYS[weekdayIdx(t.date)]} ${fmt(t.start)} 🔒${clash.length ? ` – überschneidet sich mit ${clash[0].title}` : ''}`);
}

document.addEventListener('pointerdown', (e) => {
  const el = e.target.closest?.('.week-grid .g-blk.drag');
  if (!el || e.button > 0 || e.target.closest('.ghost')) return;
  const b = getPlan(ws)?.blocks.find((x) => x.id === el.dataset.id);
  const grid = el.closest('.week-grid');
  if (!b || !grid) return;
  const r = el.getBoundingClientRect();
  drag = {
    el, grid, b, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, offY: e.clientY - r.top,
    lo: Number(grid.dataset.lo), hi: Number(grid.dataset.hi), k: Number(grid.dataset.k),
    touch: e.pointerType !== 'mouse', pid: e.pointerId, active: false, timer: null,
  };
  if (drag.touch) drag.timer = setTimeout(dragStart, 320);
});
document.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.pid) return;
  drag.x = e.clientX; drag.y = e.clientY;
  if (!drag.active) {
    const dist = Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0);
    if (drag.touch) { if (dist > 10) dragEnd(false); return; } // Finger bewegt sich vorher: normal scrollen
    if (dist < 5) return;
    dragStart();
  }
  e.preventDefault();
  dragMove(e.clientX, e.clientY);
});
document.addEventListener('pointerup', (e) => { if (drag && e.pointerId === drag.pid) dragEnd(true); });
document.addEventListener('pointercancel', (e) => { if (drag && e.pointerId === drag.pid) dragEnd(false); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && drag?.active) dragEnd(false); });
// Während des Ziehens nicht scrollen und kein Kontextmenü
document.addEventListener('touchmove', (e) => { if (drag?.active) e.preventDefault(); }, { passive: false });
document.addEventListener('contextmenu', (e) => { if (drag || e.target.closest?.('.week-grid .g-blk.drag')) e.preventDefault(); });
// Klick nach dem Ablegen nicht als "Block öffnen" werten
document.addEventListener('click', (e) => {
  if (Date.now() < swallowUntil) { e.stopPropagation(); e.preventDefault(); swallowUntil = 0; }
}, true);

function shiftStrip() {
  return `<div class="shift-strip">${weekDates(ws).map((d, i) => {
    const s = get('shifts', d);
    const isToday = d === today();
    const past = s && isWork(s.type) ? eventOver({ date: d, start: s.start, end: s.end }) : d < today();
    const label = !s ? '<span class="add">+</span>' :
      `<span class="st ${s.type}">${SHIFT_LABEL[s.type]}</span>${isWork(s.type) ? `<span class="tm">${fmt(s.start)}</span>` : isAbsent(s.type) ? `<span class="tm" aria-hidden="true">${ABSENT_EMOJI[s.type]}</span>` : ''}`;
    return `<button class="shift-day ${isToday ? 'today' : ''} ${s ? 'set' : ''} ${past ? 'past' : ''}" data-act="setShift" data-date="${d}">
      <span class="wd">${WEEKDAYS[i]}</span><span class="dt">${parseIso(d).getDate()}</span>${label}
    </button>`;
  }).join('')}</div>`;
}

/** Ist der Termin schon zu Ende? Ein Ende vor dem Beginn liegt am nächsten Tag (wie im Planer). */
export function eventOver(e, now = Date.now()) {
  const start = toMin(e.start);
  let end = toMin(e.end);
  if (end <= start) end += DAY;
  const d = parseIso(e.date);
  d.setMinutes(end);
  return d.getTime() <= now;
}

/** Hinweise zum Plan: zugeklappt, damit die Woche ruhig bleibt */
function notes(warnings, resting, unplaced) {
  const items = [
    ...warnings.map((w) => `<li>${icon('moon', 14)} ${WEEKDAYS[weekdayIdx(w.date)]}: ${esc(w.text)}</li>`),
    ...(resting.length ? [`<li>${icon('habits', 14)} ${resting.map((d) => WEEKDAYS[weekdayIdx(d)]).join(', ')}: Gewohnheiten ruhen</li>`] : []),
    ...unplaced.map((u) => `<li>${esc(get(u.kind === 'task' ? 'tasks' : 'routines', u.refId)?.[u.kind === 'task' ? 'title' : 'name'] || u.title)}${u.time ? ` um ${fmt(u.time)}` : ''}${u.missing ? ` · ${u.missing}× noch ohne Platz` : ''}${u.reason ? ` · ${esc(u.reason)}` : ''}</li>`),
  ];
  if (!items.length) return '';
  return `<details class="plan-notes fold" data-keep="hinweise"><summary>${items.length} ${items.length === 1 ? 'Hinweis' : 'Hinweise'}</summary><ul>${items.join('')}</ul></details>`;
}

function eventsCard() {
  // Einzelne Termine nach Tag, darunter jede Serie nur einmal
  const all = eventsBetween(ws, addDays(ws, 6), { all: true });
  const real = new Set(eventsBetween(ws, addDays(ws, 6)).map((e) => e.id));
  const evs = all.filter((e) => !e.series);
  const series = [...new Map(all.filter((e) => e.series).map((e) => [e.series, e])).values()].map((e) => {
    const out = all.filter((x) => x.series === e.series && !real.has(x.id)).map((x) => WEEKDAYS[weekdayIdx(x.date)]);
    return { ...e, out };
  });
  // Vorbei ist ein Termin, sobald sein Ende erreicht ist; eine Serie, wenn ihr letzter Termin dieser Woche vorbei ist.
  // Vorbeiziehende Termine wandern durchgestrichen ans Ende der Liste.
  const now = Date.now();
  const rows = [
    ...evs.map((e) => ({ e, past: eventOver(e, now), html: (cls) => `
        <button class="ev-row${cls}" data-act="editEvent" data-id="${e.id}">
          <span class="ev-day">${fmtDay(e.date)}</span>
          <span class="ev-title">${esc(e.emoji || '📅')} ${esc(e.title)}</span>
          <span class="ev-time">${fmt(e.start)}–${fmt(e.end)}</span>${cls ? '<span class="sr-only">, vorbei</span>' : ''}
        </button>` })),
    ...series.map((e) => ({ e, past: eventOver(e, now), html: (cls) => `
        <button class="ev-row series${cls}" data-act="editEvent" data-id="${e.series}">
          <span class="ev-day">${icon('sync', 17)}</span>
          <span class="ev-title">${esc(e.emoji || '📅')} ${esc(e.title)}<small>${repeatText(e)}${e.out.length ? ` · pausiert ${e.out.join(', ')}` : ''}</small></span>
          <span class="ev-time">${fmt(e.start)}–${fmt(e.end)}</span>${cls ? '<span class="sr-only">, diese Woche vorbei</span>' : ''}
        </button>` })),
  ];
  const ordered = [...rows.filter((r) => !r.past), ...rows.filter((r) => r.past)];
  return `
    <section class="card">
      <div class="card-head"><h2>Termine</h2>
        <button class="btn ghost small" data-act="newEvent">${icon('plus', 15)} Termin</button>
      </div>
      ${all.length ? `<div class="ev-list">${ordered.map((r) => r.html(r.past ? ' past' : '')).join('')}</div>`
        : '<p class="muted small">Die App plant um deine Termine herum.</p>'}
    </section>`;
}

/** Stunden Schlaf einer Nacht (shownNight): "8,5 Std", oder leer */
const sleepHours = (s) => (s?.end > s?.bed ? `${String(Math.round((s.end - s.bed) / 6) / 10).replace('.', ',')} Std` : '');

/** Nacht nach diesem Tag: Bettzeit nachtragen, wenn es anders kam als geplant, und wie der Schlaf war */
const SLEEP_FACES = ['😴', '🥱', '😐', '🙂', '✨'];
export function nightSheet(d) {
  const next = addDays(d, 1), log = getDay(next), night = shownNight(getPlan(weekStart(d)), d), planned = night?.planned;
  let q = log.sleep || null;
  openSheet({
    title: `Nacht von ${WEEKDAYS[weekdayIdx(d)]} auf ${WEEKDAYS[weekdayIdx(next)]}`,
    body: `<form data-act="save" class="night-form">
      ${planned != null ? `<p class="muted small">Geplant war ${fmt(planned)}.</p>` : ''}
      <label class="field inline"><span>Ins Bett gegangen um</span>
        ${timeInput('bed', log.bedActual || (planned != null ? hhmm(planned) : getState().settings.bedtime))}
      </label>
      <p class="hint" role="alert" hidden></p>
      <p class="field-lbl">Wie hast du geschlafen?</p>
      <div class="scale" role="radiogroup" aria-label="Schlaf">${SLEEP_FACES.map((l, i) =>
        `<button type="button" class="${q === i + 1 ? 'on' : ''}" data-act="q" data-val="${i + 1}" role="radio" aria-checked="${q === i + 1}">${l}</button>`).join('')}</div>
      <div class="row between gap wrap">
        ${log.bedActual ? '<button type="button" class="btn ghost" data-act="planned">Wie geplant</button>' : '<span></span>'}
        <button class="btn primary">Speichern</button>
      </div>
    </form>`,
    handlers: {
      click: {
        q: (el) => { q = Number(el.dataset.val); pick(el); for (const b of el.parentNode.children) b.setAttribute('aria-checked', b === el); },
        planned: (_, __, { close }) => { setDay(next, { bedActual: null }); close(); },
      },
      submit: {
        save: (form, _, { close }) => {
          const bed = form.elements.bed.value;
          if (!bed) return;
          const text = bedTypo(d, bed);
          if (text) {
            const hint = form.querySelector('.hint');
            hint.textContent = text;
            hint.hidden = false;
            return;
          }
          setDay(next, { bedActual: bed, sleep: q });
          close();
          toast('Eingetragen');
        },
      },
    },
  });
}

/**
 * Was gleichzeitig liegt, teilt sich die Breite: { [id]: [Spur, Spuren] }. Arbeit, Wege und Abschalten bleiben breit
 * dahinter, denn darin liegt ein Termin meist mit Absicht.
 */
const WIDE = new Set(['shift', 'prep', 'commute', 'winddown']);
export function lanes(blocks) {
  const out = new Map();
  let group = [], ends = [];
  const close = () => { for (const [id, i] of group) if (ends.length > 1) out.set(id, [i, ends.length]); group = []; ends = []; };
  for (const b of blocks.filter((x) => !WIDE.has(x.kind)).sort((x, y) => x.start - y.start || y.end - x.end)) {
    if (ends.every((e) => e <= b.start)) close();
    let i = ends.findIndex((e) => e <= b.start);
    if (i < 0) i = ends.length;
    ends[i] = b.end;
    group.push([b.id, i]);
  }
  close();
  return out;
}

/** Nächte, die schon angefangen haben, lassen sich antippen */
const nightOpen = (d) => d <= today();
function weekGrid(plan) {
  const dates = weekDates(ws);
  const sleeps = new Map(dates.map((d) => [d, shownNight(plan, d)]).filter(([, s]) => s));
  const wakes = [...sleeps.values()].map((s) => s.wake).filter((x) => x != null);
  const beds = [...sleeps.values()].map((s) => s.bed);
  // Termine, Spontanes und von Hand Verschobenes dürfen auch vor dem Aufstehen oder nach der Schlafenszeit liegen
  const shown = new Map(dates.map((d) => [d, shownOn(d)]));
  const all = [...shown.values()].flat();
  const lo = Math.floor(Math.min(Math.min(...wakes, 7 * 60) - 30, ...all.map((b) => b.start)) / 60) * 60;
  const lates = all.map((b) => b.end + (b.kind === 'event' || b.spontan ? 30 : 0));
  const hi = Math.ceil(Math.max(...beds.map((b) => b + 55), ...lates, 23 * 60 + 30) / 60) * 60;
  // px pro Minute: am PC so hoch, dass die ganze Woche auf den Bildschirm passt
  const k = isWide.matches ? Math.round(100 * Math.min(1.2, Math.max(0.62, (window.innerHeight - 170) / (hi - lo)))) / 100 : 0.62;
  const H = (hi - lo) * k;
  const hours = [];
  for (let m = lo; m <= hi; m += 120) hours.push(`<div class="gh" style="top:${(m - lo) * k}px">${fmtAxis(m)}</div>`);
  const col = (d) => {
    const s = sleeps.get(d);
    const bs = shown.get(d), side = lanes(bs);
    const at = (id) => { const [i, n] = side.get(id) || [0, 1]; return n > 1 ? `left:calc(3px + (100% - 4px) * ${i} / ${n});right:calc(1px + (100% - 4px) * ${n - 1 - i} / ${n} + 2px);` : ''; };
    const shade = [];
    if (s?.wake > lo) shade.push(`<div class="g-sleep" style="top:0;height:${(s.wake - lo) * k}px"></div>`);
    if (s) {
      const { bed } = s;
      const inner = `<span>${fmt(bed)}<b>${sleepHours(s)}</b></span>`, pos = `top:${(bed - lo) * k}px;height:${(hi - bed) * k}px`;
      shade.push(nightOpen(d)
        ? `<button type="button" class="g-sleep open" data-act="night" data-date="${d}" style="${pos}" aria-label="Schlaf ${fmtDay(d)}: ${fmt(bed)}, ändern">${inner}</button>`
        : `<div class="g-sleep" style="${pos}">${inner}</div>`);
    }
    return `<div class="g-col ${d === today() ? 'today' : ''}" data-date="${d}" style="height:${H}px">
      ${shade.join('')}
      ${bs.map((b) => {
        const h = Math.max(6, (b.end - b.start) * k - 2);
        const tiny = h > 11 && h <= 16 && (b.kind === 'routine' || b.kind === 'task'); // z. B. 20 Minuten Lesen: der Name klein
        return `<div class="g-blk k-${b.kind} ${b.color ? 'c-' + b.color : ''} ${b.important ? 'imp' : ''} ${DRAG_KINDS.has(b.kind) && !b.spontan ? 'drag' : ''} ${isDone(b) ? 'done' : ''} ${isPast(b) ? 'past' : ''} ${side.has(b.id) ? 'half' : ''} ${tiny ? 'tiny' : ''}" data-act="block" data-id="${b.id}" data-date="${d}"
          style="${at(b.id)}top:${(b.start - lo) * k + 1}px;height:${h}px" title="${fmt(b.start)}–${fmt(b.end)} ${esc(b.title)}">
          ${h > 16 || tiny ? `<span class="gt"><i>${esc(b.emoji || '')} </i>${esc(b.title)}</span>` : ''}
          ${h > (side.has(b.id) && !isWide.matches ? 48 : 32) ? `<span class="gs">${fmt(b.start)}</span>` : ''}
        </div>`;
      }).join('')}
    </div>`;
  };
  return `
    <div class="week-grid" data-ws="${ws}" data-lo="${lo}" data-hi="${hi}" data-k="${k}"><div class="g-scroll"><div class="g-inner">
      <div class="g-headrow"><div></div>${dates.map((d, i) => `<div class="g-head ${d === today() ? 'today' : d < today() ? 'past' : ''}">${WEEKDAYS[i]} <b>${parseIso(d).getDate()}</b></div>`).join('')}</div>
      <div class="g-body"><div class="g-axis" style="height:${H}px">${hours.join('')}</div>${dates.map(col).join('')}</div>
    </div></div>
    <p class="g-tip muted small">${matchMedia('(pointer: coarse)').matches ? 'Gedrückt halten und ziehen zum Verschieben.' : 'Mit der Maus verschieben, auch auf andere Tage.'}</p>
    </div>`;
}

function dayCards(plan) {
  return `<div class="day-cards">${weekDates(ws).map((d, i) => {
    const s = shownNight(plan, d);
    const bs = shownOn(d);
    const past = d < today();
    return `<details class="card day-card ${d === today() ? 'today' : past ? 'past' : ''}" data-keep="${d}" ${!past ? 'open' : ''}>
      <summary>
        <span class="dc-title">${WEEKDAYS[i]} ${parseIso(d).getDate()}.</span>
        <span class="dc-meta">${s?.wake != null ? `☀ ${fmt(s.wake)}` : ''} ${s ? `· 🌙 ${[fmt(s.bed), sleepHours(s)].filter(Boolean).join(' · ')}` : ''}</span>
      </summary>
      <div class="blk-list">${bs.map((b) => blockRow(b, { showNow: true })).join('') || '<p class="muted small">Nichts geplant.</p>'}
        ${nightOpen(d) && s ? `<button type="button" class="dc-night" data-act="night" data-date="${d}">${icon('moon', 15)} Ins Bett um ${fmt(s.bed)}<span>ändern</span></button>` : ''}</div>
    </details>`;
  }).join('')}</div>`;
}

/** "Di., 22:56" */
const stamp = (ts) => `${new Date(ts).toLocaleDateString('de-DE', { weekday: 'short' })}, ${fmtClock(ts)}`;

const autoCal = () => getState().settings.autoCalendar && google.isConfigured() && google.hasToken();

/** Wiese mit den Pflanzen dieser Woche, ganz unten. In kommenden Wochen gibt es noch nichts zu sehen. */
function land() {
  const cur = weekStart(today());
  if (ws > cur) return '';
  if (gameOn()) return weekIsle(weekDates(ws), ws === cur ? 'Jedes Abhaken bringt eine Pflanze für die Insel.' : 'In dieser Woche wurde nichts gepflanzt.');
  return ws === cur ? meadow(weekDates(ws), 'Deine Wiese diese Woche', 'Jedes Abhaken pflanzt eine Blume, wichtige Aufgaben einen Baum.')
    : meadow(weekDates(ws), `Deine Wiese aus KW ${isoWeek(ws)}`, 'In dieser Woche wurde nichts gepflanzt.');
}

export function render() {
  follow();
  const plan = getPlan(ws);
  const over = addDays(ws, 6) < today(); // vergangene Woche: nur noch anschauen
  const stale = !over && planIsStale(ws);
  const dates = weekDates(ws);
  const missing = dates.filter((d) => !get('shifts', d)).length;
  const prevHas = weekDates(addDays(ws, -7)).some((d) => get('shifts', d));

  const head = `
    <header class="page-head row between nav-head">
      <div>
        <p class="eyebrow">KW ${isoWeek(ws)}</p>
        <h1>${fmtRange(ws)}</h1>
      </div>
      <div class="row gap-s">
        <button class="icon-btn" data-act="prev" aria-label="Vorherige Woche">${icon('left')}</button>
        ${ws !== weekStart(today()) ? `<button class="btn ghost small" data-act="now">Heute</button>` : ''}
        <button class="icon-btn" data-act="next" aria-label="Nächste Woche">${icon('right')}</button>
        ${arrangeBtn()}
      </div>
    </header>`;

  const tile = { events: eventsCard(), meadow: land() };
  tile.shifts = `
    <section class="card shifts-card">
      <div class="card-head"><h2>Schichten</h2>
        <div class="row gap-s wrap end">
          ${missing === 7 && prevHas ? `<button class="btn ghost small" data-act="copyPrev">Wie letzte Woche</button>` : ''}
          <button class="btn ghost small" data-act="importShot">${icon('image', 15)} Aus Screenshot</button>
        </div>
      </div>
      ${shiftStrip()}
      ${missing && missing < 7 && !over ? `<p class="hint">${missing} ${missing === 1 ? 'Tag' : 'Tage'} ohne Eintrag zählen als frei.</p>` : ''}
    </section>`;

  if (!plan && over) return head + flowHtml('week', tile);
  if (!plan) {
    const cta = `
      <section class="card cta">
        <h2>Bereit für deinen Plan?</h2>
        <button class="btn primary" data-act="generate">${icon('sparkle', 18)} Plan vorschlagen</button>
      </section>`;
    // Ohne diesen Knopf ginge es nicht weiter: Er steht auch da, wenn seine Kachel ausgeblendet ist
    return tileOrder('week').includes('plan') ? head + flowHtml('week', { ...tile, plan: cta }) : head + cta + flowHtml('week', tile);
  }

  // Aufgaben, die inzwischen einen Platz haben oder erledigt sind, stehen nicht mehr hier
  const unplaced = (plan.unplaced || []).filter((u) => (u.kind === 'routine' ? get('routines', u.refId)?.active : true)).filter((u) => u.kind !== 'task' || (get('tasks', u.refId) && !get('tasks', u.refId).done && !plan.blocks.some((b) => b.refId === u.refId)));
  const warnings = plan.warnings || [];
  const resting = dates.filter((d) => restOn(d)?.routine);
  tile.plan = over ? '' : `<section class="card actions-card">
      <div class="row wrap gap">
        <button class="btn ${stale ? 'primary' : 'ghost'}" data-act="regen">${icon('shuffle', 16)} ${stale ? 'Plan aktualisieren' : 'Neu vorschlagen'}</button>
        <button class="btn ${stale ? 'ghost' : 'primary'}" data-act="export">${icon('calendar', 16)} ${plan.exportedAt ? 'Kalender aktualisieren' : 'In Google Kalender übernehmen'}</button>
        <button class="btn ghost" data-act="ics" title="Kalenderdatei für jeden Kalender">.ics</button>
      </div>
      ${autoCal() ? `<p class="hint ok">${icon('sync', 14)} Kalender ist automatisch aktuell</p>` :
        plan.exportedAt ? `<p class="hint ok">${icon('check', 14)} Im Kalender seit ${stamp(plan.exportedAt)}</p>` : ''}
      ${notes(warnings, resting, unplaced)}
    </section>`;
  tile.calendar = `
    <div class="wk-toggle">${segmented('wkview', { list: 'Liste', grid: 'Raster' }, viewMode(), 'wkview')}</div>
    ${isWide.matches || viewMode() === 'grid' ? weekGrid(plan) : dayCards(plan)}`;
  return head + flowHtml('week', tile);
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
    setExported(plan.weekStart);
    toast(r.changed ? `${r.total} Termine im Kalender „Rhythmicca“ ✓` : 'Kalender ist schon aktuell ✓');
  } catch (e) {
    console.error(e);
    toast(e.message === 'needsLogin' ? 'Bitte erneut anmelden und nochmal tippen.' : `Das hat nicht geklappt: ${e.message}`);
    btn.disabled = false;
  }
}

export const handlers = {
  click: {
    arrange: () => arrangeSheet('week'),
    prev: () => { ws = addDays(ws, -7); },
    next: () => { ws = addDays(ws, 7); },
    now: () => { ws = weekStart(today()); },
    setShift: (el) => shiftSheet(el.dataset.date),
    night: (el) => nightSheet(el.dataset.date),
    newEvent: () => eventSheet({ date: ws <= today() && today() <= addDays(ws, 6) ? today() : ws }),
    flower: (el) => flowerSheet(el.dataset.id),
    editEvent: (el) => eventSheet(get('events', el.dataset.id)),
    copyPrev: () => {
      weekDates(addDays(ws, -7)).forEach((d, i) => {
        const s = get('shifts', d);
        if (s && !isAbsent(s.type)) put('shifts', addDays(ws, i), { type: s.type, start: s.start, end: s.end, deleted: false });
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
    wkview: (el) => { localStorage.setItem(VIEW_KEY, el.dataset.val); },
    importShot: () => importSheet(null, (w) => { ws = w; window.dispatchEvent(new Event('rhythmus:refresh')); }),
    ics: () => {
      const plan = getPlan(ws);
      if (!plan) return;
      download(`rhythmicca-KW${isoWeek(ws)}.ics`, planToIcs(plan));
    },
    block: (el) => blockSheet(getPlan(ws), el.dataset.id),
    check: (el, e) => { e.stopPropagation(); onCheck(getPlan(ws), el.dataset.id); },
  },
};
