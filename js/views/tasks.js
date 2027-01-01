import { esc, icon, openSheet, toast } from '../ui.js';
import { fmt, fmtDur, fmtDateShort, uid, today, weekStart } from '../time.js';
import { list, put, remove, get } from '../store.js';
import { taskSchedule, toggleTask, subsOf, subPatch, unplan, planTask, applyDue, applyDur, relabel, tidyTasks, getPlan } from '../logic.js';
import { taskPlant, subList, onSub, calField, calOf, followImportant } from './common.js';
import { arrangeSheet, arrangeBtn, flowHtml } from './arrange.js';
import { dateInput } from '../datefield.js';

let showDone = false;
// Schritte offener Aufgaben stehen gleich da, die von erledigten sind zugeklappt. Hier steht, was davon abweicht.
const flipped = new Set();
const foldKey = (t) => `${t.id}|${!!t.done}`;

const dayName = (d) => (d === today() ? 'heute' : fmtDateShort(d));

function row(t) {
  const sch = !t.done ? taskSchedule(t.id) : null;
  const overdue = t.due && !t.done && t.due < today();
  const subs = subsOf(t), open = subs.length && flipped.has(foldKey(t)) === !!t.done;
  return `
    <div class="task ${t.done ? 'done' : ''}" data-act="edit" data-id="${t.id}" role="button" tabindex="0">
      <button class="chk ${t.done ? 'on' : ''}" data-act="toggle" data-id="${t.id}" aria-label="Erledigt">${icon('check', 16)}</button>
      <div class="t-main">
        <div class="t-title">${esc(t.title)}</div>
        <div class="t-meta">
          <span>${fmtDur(t.dur)}</span>
          ${t.due ? `<span class="${overdue ? 'warn' : ''}">bis ${dayName(t.due)}</span>` : ''}
          ${sch ? `<span class="planned">${icon('calendar', 12)} ${dayName(sch.date)} · ${fmt(sch.start)}</span>` : ''}
          ${subs.length ? `<button class="sub-n ${open ? 'open' : ''}" data-act="subs" data-id="${t.id}" aria-expanded="${!!open}" aria-label="Schritte: ${subs.filter((s) => s.done).length} von ${subs.length} erledigt">${subs.filter((s) => s.done).length}/${subs.length} ${icon('down', 14)}</button>` : ''}
        </div>
      </div>
      <button class="star ${t.important ? 'on' : ''}" data-act="star" data-id="${t.id}" aria-label="Wichtig">${icon('star', 18)}</button>
    </div>${open ? subList(t) : ''}`;
}

/** Kleine Aufgabentafel für „Heute“: Wichtiges groß und zuerst, der Rest klein und knapp darunter */
export function taskBoard() {
  const IMP_MAX = 5, REST_MAX = 3;
  const t0 = today();
  // Dringendes zuerst: frühester Tag aus Deadline und eingeplantem Termin
  // Früher Erledigtes steht hier nicht. Es sammelt sich über Jahre an und bleibt deshalb gleich außen vor.
  const all = list('tasks').map((t) => ({ t, doneToday: t.done && t.doneAt && today(t.doneAt) === t0 })).filter((x) => !x.t.done || x.doneToday).map((x) => {
    const day = taskSchedule(x.t.id)?.date;
    return { ...x, key: [x.t.due, day].filter(Boolean).sort()[0] || '9' };
  }).sort((a, b) => a.key.localeCompare(b.key) || (a.t.createdAt || 0) - (b.t.createdAt || 0));
  const group = (important, max) => {
    const mine = all.filter((x) => !!x.t.important === important);
    const open = mine.filter((x) => !x.t.done);
    return { n: open.length, more: Math.max(0, open.length - max), rows: [...open.slice(0, max), ...mine.filter((x) => x.doneToday).slice(0, 3)].map((x) => row(x.t)).join('') };
  };
  const imp = group(true, IMP_MAX), rest = group(false, REST_MAX);
  const more = (n) => (n ? `<a class="tb-more" href="#/aufgaben">+ ${n} weitere</a>` : '');
  return `
    <section class="card taskboard">
      <div class="card-head"><h2>Aufgaben</h2><a class="small" href="#/aufgaben">${imp.rows || rest.rows ? 'Alle ansehen' : 'Aufgabe hinzufügen'}</a></div>
      <div class="tb-imp">
        <h3>${icon('star', 15)} Wichtig${imp.n ? `<span class="count">${imp.n}</span>` : ''}</h3>
        <div class="task-list">${imp.rows || '<p class="muted small">Nichts Dringendes. 🌿</p>'}</div>
        ${more(imp.more)}
      </div>
      ${rest.rows ? `<div class="tb-rest">
        <h3>Weniger wichtig${rest.n ? ` <span>${rest.n}</span>` : ''}</h3>
        <div class="task-list">${rest.rows}</div>
        ${more(rest.more)}
      </div>` : ''}
    </section>`;
}

export function render() {
  const all = list('tasks');
  const open = all.filter((t) => !t.done).sort((a, b) => (a.due || '9').localeCompare(b.due || '9'));
  const imp = open.filter((t) => t.important), rest = open.filter((t) => !t.important);
  const done = all.filter((t) => t.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)).slice(0, 30);
  return `
    <header class="page-head row between"><div><p class="eyebrow">Was ansteht</p><h1>Aufgaben</h1></div>${arrangeBtn()}</header>
    ${flowHtml('tasks', { add: `
    <form class="card quick-add" data-act="add" data-keep="neu">
      <input name="title" placeholder="Neue Aufgabe…" required autocomplete="off">
      <div class="row gap wrap">
        <select name="dur" aria-label="Dauer">
          ${durOptions()}
        </select>
        ${dateInput('due', '', `min="${today()}" aria-label="Deadline (optional)"`)}
        <label class="switch small"><input type="checkbox" name="important"><span>wichtig</span></label>
        <button class="btn primary">${icon('plus', 16)} Hinzufügen</button>
      </div>
      ${subField('', 'subs-neu')}
    </form>`, important: `
    <section class="card">
      <div class="card-head"><h2>${icon('star', 16)} Wichtig</h2><span class="count">${imp.length}</span></div>
      <div class="task-list">${imp.map(row).join('') || '<p class="muted small">Nichts Dringendes. 🌿</p>'}</div>
    </section>`, someday: `
    <section class="card">
      <div class="card-head"><h2>Irgendwann</h2><span class="count">${rest.length}</span></div>
      <div class="task-list">${rest.map(row).join('') || '<p class="muted small">Leer.</p>'}</div>
    </section>`, done: done.length ? `
      <button class="btn ghost small gap-top" data-act="showDone">${showDone ? 'Erledigte ausblenden' : `Erledigte anzeigen (${done.length})`}</button>
      ${showDone ? `<section class="card"><div class="task-list">${done.map(row).join('')}</div></section>` : ''}` : '' })}
    <p class="hint">Neue Aufgaben kommen beim nächsten Planen in deine Woche, wichtige zuerst.</p>`;
}

const durOptions = () => [15, 30, 45, 60, 90, 120, 180].map((m) => `<option value="${m}" ${m === 30 ? 'selected' : ''}>${fmtDur(m)}</option>`).join('');

/** Große Aufgabe aufteilen: ein Schritt je Zeile. Zugeklappt, solange es keine gibt */
const subField = (text = '', keep = '') => `
  <details class="fold sub-fold" ${keep ? `data-keep="${keep}"` : ''} ${text ? 'open' : ''}>
    <summary>In kleine Schritte aufteilen</summary>
    <textarea name="subs" rows="3" placeholder="Ein Schritt pro Zeile" aria-label="Schritte, einer pro Zeile">${esc(text)}</textarea>
  </details>`;
const showSubs = (dlg) => { dlg.querySelector('.sub-fold').open = !!dlg.querySelector('[name=subs]').value; };

function addTask(form) {
  const id = uid(), f = new FormData(form), important = f.get('important') === 'on';
  put('tasks', id, {
    id, title: String(f.get('title')).trim(), dur: Number(f.get('dur')) || 30, due: f.get('due') || null,
    important, cal: calOf(form, 'task', { important }), done: false, createdAt: Date.now(),
    ...subPatch(null, f.get('subs')),
  });
  return id;
}

/** Neue Aufgabe über den Plus-Knopf, auf Wunsch gleich in die nächste freie Lücke gelegt */
export function taskSheet() {
  const planned = !!getPlan(weekStart(today()));
  openSheet({
    title: 'Neue Aufgabe',
    draft: { key: 'task:new', after: showSubs },
    body: `
      <form data-act="save" class="stack">
        <label class="field"><span>Was?</span><input name="title" required autofocus autocomplete="off"></label>
        <div class="row gap">
          <label class="field grow"><span>Dauer</span><select name="dur">${durOptions()}</select></label>
          <label class="field grow"><span>Deadline (optional)</span>${dateInput('due', '', `min="${today()}"`)}</label>
        </div>
        <label class="switch"><input type="checkbox" name="important" data-act="imp"><span>Wichtig</span></label>
        ${subField()}
        ${calField('task', {})}
        ${planned ? '<label class="switch"><input type="checkbox" name="plan" checked><span>Gleich einplanen<br><span class="muted small">in die nächste freie Lücke</span></span></label>' : ''}
        <div class="row end"><button class="btn primary">${icon('plus', 16)} Hinzufügen</button></div>
      </form>`,
    handlers: { change: { imp: followImportant }, submit: { save: (form, _, { close }) => {
      const f = new FormData(form);
      if (!String(f.get('title')).trim()) return;
      const id = addTask(form), b = f.get('plan') === 'on' ? planTask(id) : null;
      close();
      toast(b ? `Eingeplant: ${dayName(b.date)}, ${fmt(b.start)}` : f.get('plan') === 'on' ? 'Hinzugefügt, kommt beim nächsten Planen dran' : 'Hinzugefügt');
    } } },
  });
}

function editor(t) {
  openSheet({
    title: 'Aufgabe',
    draft: { key: `task:${t.id}`, after: showSubs },
    body: `
      <form data-act="save" class="stack">
        <label class="field"><span>Titel</span><input name="title" value="${esc(t.title)}" required></label>
        <div class="row gap">
          <label class="field grow"><span>Dauer (Min)</span><input type="number" name="dur" min="5" max="720" step="5" value="${t.dur}"></label>
          <label class="field grow"><span>Deadline</span>${dateInput('due', t.due)}</label>
        </div>
        <label class="switch"><input type="checkbox" name="important" data-act="imp" ${t.important ? 'checked' : ''}><span>Wichtig</span></label>
        ${subField(subsOf(t).map((s) => s.title).join('\n'))}
        ${calField('task', t)}
        <label class="field"><span>Notiz</span><textarea name="note" rows="2">${esc(t.note || '')}</textarea></label>
        <div class="row between gap">
          <button type="button" class="btn ghost danger-text" data-act="del">${icon('trash', 16)} Löschen</button>
          <button class="btn primary">Speichern</button>
        </div>
      </form>`,
    handlers: {
      change: { imp: followImportant },
      submit: {
        save: (form, _, { close }) => {
          const f = new FormData(form), important = f.get('important') === 'on';
          put('tasks', t.id, {
            title: String(f.get('title')).trim(), dur: Math.max(5, Number(f.get('dur')) || 30),
            due: f.get('due') || null, important, cal: calOf(form, 'task', { ...t, important }), note: String(f.get('note') || '').trim(),
            ...subPatch(get('tasks', t.id), f.get('subs')),
          });
          close();
          relabel(t.id);
          const moved = applyDue(t.id) || applyDur(t.id);
          if (moved) toast(moved.to ? `Neu eingeplant: ${dayName(moved.to.date)}, ${fmt(moved.to.start)}` : 'Gespeichert. Gerade ist keine passende Lücke frei.');
        },
      },
      click: { del: (_, __, { close }) => {
        remove('tasks', t.id);
        const undo = unplan(t.id);
        close();
        toast('Gelöscht', { label: 'Rückgängig', run: () => { put('tasks', t.id, { deleted: false }); undo(); tidyTasks(); } });
      } },
    },
  });
}

export const handlers = {
  submit: {
    add: (form) => {
      const f = new FormData(form);
      if (!String(f.get('title') || '').trim()) return;
      addTask(form);
      form.dataset.done = '1';
      form.querySelector('details').open = false;
      toast('Hinzugefügt');
      requestAnimationFrame(() => document.querySelector('.quick-add [name=title]')?.focus());
    },
  },
  click: {
    arrange: () => arrangeSheet('tasks'),
    toggle: (el, e) => {
      e.stopPropagation();
      const t = get('tasks', el.dataset.id);
      toggleTask(t.id, !t.done);
      if (!t.done) taskPlant(t.id);
    },
    subs: (el, e) => {
      e.stopPropagation();
      const key = foldKey(get('tasks', el.dataset.id));
      if (!flipped.delete(key)) flipped.add(key);
    },
    sub: (el) => { onSub(el.dataset.id); },
    star: (el, e) => {
      e.stopPropagation();
      const t = get('tasks', el.dataset.id);
      put('tasks', t.id, { important: !t.important });
      relabel(t.id);
    },
    edit: (el) => editor(get('tasks', el.dataset.id)),
    showDone: () => { showDone = !showDone; },
  },
};
