// Gemeinsame Bausteine für Heute- und Wochenansicht.

import { esc, icon, openSheet, pick, segmented, toast } from '../ui.js';
import { fmt, hhmm, fmtDur, fmtDateLong, weekDates, weekStart, toMin, nowMin, today, fmtDateShort, diffDays, DAY } from '../time.js';
import { put, remove, get, recentShiftTimes } from '../store.js';
import { FEELINGS, getCheck, setCheck, updateBlock, removeBlock, showerOf, setShower, saveEvent, removeEvent } from '../logic.js';
import { DEFAULT_SHOWER } from '../settings-defaults.js';
import { timeInput } from '../timefield.js';

export const SHIFT_LABEL = { early: 'Früh', late: 'Spät', off: 'Frei' };
export const SHIFT_DEFAULTS = { early: { start: '07:00', end: '15:30' }, late: { start: '13:30', end: '22:00' } };

export function blockRow(b, { checkable = true, showNow = false } = {}) {
  const check = getCheck(b.date, b.id);
  const isCheck = checkable && (b.kind === 'routine' || b.kind === 'task');
  const done = isDone(b);
  const skipped = check && check.done === false && check.skipped;
  const n = nowMin() + DAY * diffDays(b.on || b.date, today()); // jetzt, gerechnet ab dem Tag des Blocks
  const now = showNow && n >= b.start && n < b.end;
  const dur = b.end - b.start;
  let sub = b.sub ? esc(b.sub) : '';
  if (b.kind === 'routine' || b.kind === 'task') sub = fmtDur(dur) + (b.mini ? ' · Mini-Version' : '') + (b.alt ? ' · Ausweichzeit' : '') + (b.fixed ? ' · feste Zeit' : '') + (b.locked ? ` · ${icon('lock', 12)}` : '');
  if (b.kind === 'sleep') sub = `bis ${fmt(b.end)} · ${fmtDur(dur).replace(' Std', ' Std')}`;
  if (b.kind === 'shift') sub = `bis ${fmt(b.end)}`;
  if (b.kind === 'shower') sub = fmtDur(dur);
  if (b.kind === 'event') sub = `bis ${fmt(b.end)}${b.buffer ? ` · ${b.buffer} Min davor und danach frei` : ''}`;
  const feel = check?.feeling ? `<span class="feel-tag" title="${FEELINGS[check.feeling].label}">${FEELINGS[check.feeling].emoji}</span>` : '';
  return `
  <div class="blk k-${b.kind} ${b.color ? 'c-' + b.color : ''} ${b.important ? 'imp' : ''} ${done ? 'done' : ''} ${skipped ? 'skipped' : ''} ${now ? 'now' : ''}"
       data-act="block" data-id="${b.id}" data-date="${b.date}" role="button" tabindex="0">
    <div class="blk-time">${fmt(b.start)}</div>
    <div class="blk-bar"></div>
    <div class="blk-main">
      <div class="blk-title"><span class="emo">${esc(b.emoji || '')}</span> ${esc(b.title)} ${feel}</div>
      ${sub ? `<div class="blk-sub">${sub}</div>` : ''}
    </div>
    ${isCheck ? `<button class="chk ${done ? 'on' : ''}" data-act="check" data-id="${b.id}" data-date="${b.date}" aria-label="${done ? 'Erledigt' : 'Als erledigt markieren'}">${icon('check', 16)}</button>` : ''}
  </div>`;
}

/** Balken 😊/😐/😕. `n` = { good, ok, bad } */
export function feelBar(n) {
  const all = n.good + n.ok + n.bad;
  if (!all) return '';
  return `<div class="feelbar" role="img" aria-label="${n.good} gut, ${n.ok} okay, ${n.bad} nicht so">${Object.entries(FEELINGS).map(([k, f]) =>
    (n[k] ? `<span class="fb ${k}" style="width:${(n[k] / all) * 100}%" title="${n[k]}× ${f.label.toLowerCase()}"></span>` : '')).join('')}</div>`;
}

function findBlock(plan, id) { return plan?.blocks.find((b) => b.id === id); }

/** Erledigt? Aufgaben merken es sich selbst, Gewohnheiten im Check-in des Tages */
export const isDone = (b) => !!(b.kind === 'task' ? get('tasks', b.refId)?.done : getCheck(b.date, b.id)?.done);

/** Häkchen-Klick: sofort abhaken; bei Gewohnheiten danach nach dem Gefühl fragen (freiwillig) */
export function onCheck(plan, id) {
  const b = findBlock(plan, id);
  if (!b) return;
  const c = getCheck(b.date, b.id);
  if (b.kind === 'task') {
    const wasDone = !!get('tasks', b.refId)?.done;
    setCheck(b, { done: !wasDone });
    if (!wasDone) toast('Erledigt ✓');
    return;
  }
  if (c?.done) { setCheck(b, { done: false, feeling: null, skipped: false }); return; }
  setCheck(b, { done: true, skipped: false });
  feelingSheet(b);
}

function feelingSheet(b) {
  const c = getCheck(b.date, b.id) || {};
  let feeling = c.feeling || null;
  const body = () => `
    <p class="ok-line">${icon('check', 16)} Abgehakt</p>
    <p class="muted">Wie hat sich <strong>${esc(b.title)}</strong> angefühlt? Wenn du magst, reicht ein Tipp. Du kannst das Fenster auch einfach schließen.</p>
    <div class="feel-pick">
      ${Object.entries(FEELINGS).map(([k, f]) => `
        <button class="feel ${feeling === k ? 'on' : ''}" data-act="feel" data-val="${k}">
          <span class="big">${f.emoji}</span><span>${f.label}</span>
        </button>`).join('')}
    </div>
    <label class="field"><span>Notiz (optional)</span>
      <textarea rows="2" name="note" placeholder="z. B. „Draußen laufen war super“">${esc(c.note || '')}</textarea>
    </label>
    <div class="row between gap wrap">
      <button class="btn ghost" data-act="skip">Heute nicht – auch okay</button>
      <button class="btn primary" data-act="save">Fertig</button>
    </div>`;
  openSheet({
    title: `${b.emoji || ''} ${b.title}`,
    body: body(),
    draft: { key: `feel:${b.date}:${b.id}` }, // nur die Notiz; das Gefühl wird beim Antippen gespeichert
    handlers: {
      click: {
        feel: (el) => {
          feeling = el.dataset.val;
          setCheck(b, { done: true, skipped: false, feeling });
          pick(el);
        },
        save: (_, __, { close, dlg }) => {
          setCheck(b, { done: true, skipped: false, feeling, note: dlg.querySelector('[name=note]').value.trim() });
          close();
          toast(feeling === 'good' ? 'Schön! 🌿' : 'Gespeichert ✓');
        },
        skip: (_, __, { close, dlg }) => {
          setCheck(b, { done: false, skipped: true, feeling: null, note: dlg.querySelector('[name=note]').value.trim() });
          close();
          toast('Notiert – morgen ist ein neuer Tag.');
        },
      },
    },
  });
}

/** Block antippen: Gewohnheiten/Aufgaben verschieben, sonst Info */
export function blockSheet(plan, id) {
  if (id?.startsWith('ev-')) { const e = get('events', id.slice(3)); if (e) eventSheet(e); return; }
  const b = findBlock(plan, id);
  if (!b) return;
  const editable = b.kind === 'routine' || b.kind === 'task';
  if (b.kind === 'shower') {
    const parent = plan.blocks.find((x) => x.id === b.parent);
    openSheet({
      title: '🚿 Duschen',
      body: `<p class="big-time">${fmt(b.start)} – ${fmt(b.end)}</p>
        <p class="muted">Gehört zu ${parent ? `<strong>${esc(parent.title)}</strong>` : 'der Einheit davor'} und wandert mit, wenn du sie verschiebst.</p>
        <div class="row end"><button class="btn ghost danger-text" data-act="del">${icon('trash', 16)} Duschen entfernen</button></div>`,
      handlers: { click: { del: (_, __, { close }) => { removeBlock(plan.weekStart, b.id); close(); toast('Entfernt'); } } },
    });
    return;
  }
  if (!editable) {
    const info = {
      shift: 'Deine Schicht. Ändern kannst du sie oben in der Wochenansicht unter „Schichten“.',
      prep: 'Fertigmachen & Essen vor dem Losgehen. Die Dauer stellst du in den Einstellungen ein.',
      commute: 'Weg zur Arbeit inklusive Puffer. Fahrzeit und Puffer findest du in den Einstellungen.',
      sleep: 'Dein Schlaffenster. Die App hält deine Ziel-Schlafenszeit so konstant wie möglich und verschiebt sie nur, wenn eine Schicht es erzwingt.',
      winddown: 'Zeit zum Runterkommen: Bildschirme weg, Licht dimmen, vielleicht Tee. Das hilft beim Einschlafen.',
    }[b.kind] || '';
    openSheet({
      title: `${b.emoji || ''} ${b.title}`,
      body: `<p class="big-time">${fmt(b.start)} – ${fmt(b.end)}</p><p class="muted">${esc(info)}</p>`,
    });
    return;
  }
  const days = weekDates(weekStart(b.date));
  const existing = showerOf(plan, b.id);
  const hasShower = !!existing;
  const r = b.kind === 'routine' ? get('routines', b.refId) : null;
  const showerDur = existing ? existing.end - existing.start : (r?.shower?.dur || DEFAULT_SHOWER.dur);
  const body = `
    <form data-act="saveBlock" class="stack">
      <label class="field"><span>Tag</span>
        <select name="date">${days.map((d) => `<option value="${d}" ${d === b.date ? 'selected' : ''}>${fmtDateShort(d)}</option>`).join('')}</select>
      </label>
      <div class="row gap">
        <label class="field grow"><span>Beginn</span>${timeInput('start', hhmm(b.start), 'required')}</label>
        <label class="field grow"><span>Dauer (Min)</span><input type="number" name="dur" min="5" step="5" value="${b.end - b.start}" required></label>
      </div>
      ${b.kind === 'routine' ? `<label class="switch"><input type="checkbox" name="shower" ${hasShower ? 'checked' : ''}><span>🚿 Danach duschen <span class="muted">(${showerDur} Min)</span></span></label>` : ''}
      <p class="hint">${icon('lock', 14)} Angepasste Blöcke bleiben beim „Neu vorschlagen“ an ihrem Platz.</p>
      <div class="row between gap">
        <button type="button" class="btn ghost danger-text" data-act="del">${icon('trash', 16)} Aus Plan entfernen</button>
        <button class="btn primary">Speichern</button>
      </div>
    </form>`;
  openSheet({
    title: `${b.emoji || ''} ${b.title}`,
    body,
    draft: { key: `block:${b.id}` },
    handlers: {
      submit: {
        saveBlock: (form, _, { close }) => {
          const f = new FormData(form);
          const start = toMin(f.get('start'));
          const dur = Math.max(5, Number(f.get('dur')) || 30);
          const date = f.get('date');
          const wantShower = b.kind === 'routine' && f.get('shower') === 'on';
          updateBlock(plan.weekStart, b.id, { date, start, end: start + dur });
          if (b.kind === 'routine' && wantShower !== hasShower) setShower(plan.weekStart, b.id, wantShower, showerDur);
          close();
          const end = start + dur + (wantShower ? showerDur : 0);
          const clash = plan.blocks.filter((x) => x.id !== b.id && x.parent !== b.id && x.date === date && x.kind !== 'sleep' && x.start < end && x.end > start);
          toast(clash.length
            ? `Verschoben – überschneidet sich mit ${clash.map((x) => x.title).join(', ')}. „Neu vorschlagen“ ordnet den Rest drumherum.`
            : 'Verschoben');
        },
      },
      click: {
        del: (_, __, { close }) => { removeBlock(plan.weekStart, b.id); close(); toast('Entfernt'); },
      },
    },
  });
}

const EVENT_EMOJIS = ['📅', '🥂', '🍽️', '🎂', '🎬', '🩺', '✂️', '☎️'];

/** Einzelnen Termin anlegen oder bearbeiten. `e` = vorhandener Termin oder { date } */
export function eventSheet(e = {}) {
  const isNew = !e.id;
  const v = { title: '', emoji: '📅', date: today(), start: '18:00', end: '20:00', buffer: 30, note: '', ...e };
  const buffers = [...new Set([0, 15, 30, 45, 60, 90, 120, v.buffer])].sort((a, b) => a - b);
  const nextDay = (f) => { f.querySelector('.ev-next').hidden = !(f.end.value && f.start.value && toMin(f.end.value) <= toMin(f.start.value)); };
  let lastStart = v.start;
  const body = () => `
      <form data-act="saveEvent" class="stack">
        <label class="field"><span>Was?</span><input name="title" value="${esc(v.title)}" placeholder="z. B. Verabredung mit Alex" required autocomplete="off" ${isNew ? 'autofocus' : ''}></label>
        <div class="chips" role="group" aria-label="Symbol">${[...new Set([v.emoji, ...EVENT_EMOJIS])].map((x) =>
          `<button type="button" class="chip ev-emo ${x === v.emoji ? 'on' : ''}" data-act="evEmoji" data-val="${esc(x)}" aria-pressed="${x === v.emoji}">${esc(x)}</button>`).join('')}</div>
        <label class="field"><span>Tag</span><input type="date" name="date" value="${v.date}" required></label>
        <div class="row gap">
          <label class="field grow"><span>Beginn</span>${timeInput('start', v.start, 'data-act="evStart" required')}</label>
          <label class="field grow"><span>Ende</span>${timeInput('end', v.end, 'data-act="evEnd" required')}</label>
        </div>
        <p class="hint ev-next" ${toMin(v.end) <= toMin(v.start) ? '' : 'hidden'}>${icon('moon', 14)} Endet am nächsten Tag.</p>
        <label class="field"><span>Davor und danach freihalten (Weg, Fertigmachen)</span>
          <select name="buffer">${buffers.map((m) => `<option value="${m}" ${m === v.buffer ? 'selected' : ''}>${m ? `je ${fmtDur(m)}` : 'nichts extra'}</option>`).join('')}</select>
        </label>
        <label class="field"><span>Notiz (optional)</span><textarea name="note" rows="2">${esc(v.note || '')}</textarea></label>
        <div class="row between gap">
          ${isNew ? '<span></span>' : `<button type="button" class="btn ghost danger-text" data-act="delEvent">${icon('trash', 16)} Löschen</button>`}
          <button class="btn primary">${isNew ? 'Eintragen' : 'Speichern'}</button>
        </div>
      </form>`;
  openSheet({
    title: isNew ? 'Neuer Termin' : 'Termin',
    body: body(),
    draft: {
      key: `event:${isNew ? 'new' : v.id}`,
      get: () => ({ emoji: v.emoji }),
      set: (d) => { v.emoji = d.emoji; },
      html: body,
      after: (dlg) => { const f = dlg.querySelector('form'); lastStart = f.start.value || lastStart; nextDay(f); },
    },
    handlers: {
      click: {
        evEmoji: (el) => { v.emoji = el.dataset.val; pick(el); },
        delEvent: (_, __, { close }) => { removeEvent(v.id); close(); toast('Termin gelöscht'); },
      },
      change: {
        // Beginn verschoben: Das Ende wandert mit, die Dauer bleibt gleich
        evStart: (el) => {
          const f = el.form;
          if (el.value && f.end.value) f.end.value = hhmm(toMin(f.end.value) + toMin(el.value) - toMin(lastStart));
          if (el.value) lastStart = el.value;
          nextDay(f);
        },
        evEnd: (el) => nextDay(el.form),
      },
      submit: {
        saveEvent: (form, _, { close }) => {
          const f = new FormData(form);
          const title = String(f.get('title') || '').trim();
          if (!title) return;
          const date = f.get('date');
          const inPlan = saveEvent(v.id, {
            title, emoji: v.emoji, date, start: f.get('start'), end: f.get('end'),
            buffer: Number(f.get('buffer')) || 0, note: String(f.get('note') || '').trim(),
          });
          close();
          toast(inPlan ? `${title}: ${fmtDateShort(date)} – der Plan ist drumherum angepasst.`
            : `${title}: ${fmtDateShort(date)} – wird berücksichtigt, sobald du die Woche planst.`);
        },
      },
    },
  });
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
    if (t === 'off') return '';
    const r = recentShiftTimes(t);
    const list = r.length ? r : [SHIFT_DEFAULTS[t]];
    return `<div class="chips">${list.map((x) => `<button type="button" class="chip" data-act="quick" data-start="${x.start}" data-end="${x.end}">${fmt(x.start)}–${fmt(x.end)}</button>`).join('')}</div>`;
  };
  const renderFields = () => {
    const t = times();
    return type === 'off'
      ? '<p class="muted">Frei – Zeit für Erholung, Gewohnheiten und alles, was liegen geblieben ist.</p>'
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
        clear: (_, __, { close }) => { remove('shifts', date); close(); },
      },
      submit: {
        saveShift: (form, _, { close }) => {
          const f = new FormData(form);
          if (type === 'off') put('shifts', date, { type: 'off', start: null, end: null, deleted: false });
          else put('shifts', date, { type, start: f.get('start'), end: f.get('end'), deleted: false });
          close();
        },
      },
    },
  });
}
