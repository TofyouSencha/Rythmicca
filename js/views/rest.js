// „Rest des Tages neu ordnen“: zeigt erst den Vorschlag, geändert wird nur auf „So übernehmen“.

import { esc, icon, openSheet, toast } from '../ui.js';
import { fmt, fmtDur, fmtDateShort, today } from '../time.js';
import { openRest, proposeRest, applyRest } from '../logic.js';

/** Hinweis und Knopf für die Kachel „Jetzt“. Leer, wenn es heute nichts zu verschieben gibt. */
export function restBar() {
  const open = openRest();
  if (!open.length) return '';
  const missed = open.filter((x) => x.state === 'missed');
  const text = missed.length === 1 ? `${esc(missed[0].b.title)} ist noch offen.` : missed.length ? `${missed.length} Dinge sind noch offen.` : '';
  return `<div class="rest-bar ${text ? 'missed' : ''}">${text ? `<span>${text}</span>` : ''}
    <button class="btn ${text ? 'soft' : 'ghost'} small" data-act="rest">${icon('shuffle', 16)} Rest des Tages neu ordnen</button></div>`;
}

export function restSheet() {
  const off = new Set();
  const running = openRest().find((x) => x.state === 'now')?.b;
  let begun = true, rows = [];

  const row = ({ b, state, to, moved }) => {
    const here = to?.date === today();
    const was = state === 'missed' || moved ? `statt ${fmt(b.start)}` : '';
    const sub = here ? [fmtDur(to.end - to.start), to.mini && 'Mini-Version', moved ? was : 'bleibt'].filter(Boolean).join(' · ')
      : to ? `${fmtDateShort(to.date)}, ${fmt(to.start)}` : b.kind === 'task' ? 'Bleibt in deinen Aufgaben.' : 'Fällt diese Woche aus, kein Platz mehr.';
    const act = here ? ['later', 'Nicht heute'] : off.has(b.id) ? ['back', 'Doch heute'] : null;
    return `<li class="rs-row ${b.color ? `c-${b.color}` : b.important ? 'imp' : ''} ${here && moved ? 'moved' : ''}">
      <span class="rs-time">${here ? fmt(to.start) : ''}</span><span class="blk-bar"></span>
      <span class="rs-main"><b><span class="emo">${esc(b.emoji || '')}</span> ${esc(b.title)}</b><small>${sub}</small></span>
      ${act ? `<button type="button" class="btn ghost small" data-act="${act[0]}" data-id="${b.id}" aria-label="${esc(b.title)}: ${act[1]}">${act[1]}</button>` : ''}
    </li>`;
  };
  const html = () => {
    rows = proposeRest({ off, begun });
    const now = rows.filter((r) => r.to?.date === today()).sort((a, b) => a.to.start - b.to.start);
    const later = rows.filter((r) => r.to?.date !== today());
    const change = rows.some((r) => r.moved);
    return `
      ${running ? `<label class="switch"><input type="checkbox" data-act="begun" ${begun ? 'checked' : ''}><span>Ich bin gerade dabei: ${esc(running.title)} <span class="muted">(bis ${fmt(running.end)})</span></span></label>` : ''}
      ${now.length ? `<h3 class="rs-head">Heute noch</h3><ul class="rs-list">${now.map(row).join('')}</ul>` : ''}
      ${later.length ? `<h3 class="rs-head">Heute nicht mehr</h3><ul class="rs-list">${later.map(row).join('')}</ul>` : ''}
      <p class="muted small" role="status">${change ? 'Schicht, Termine, feste Uhrzeiten und dein Schlaf bleiben, wie sie sind.'
        : 'Alles passt noch. Es gibt nichts zu verschieben.'}</p>
      <div class="row end gap wrap">
        <button type="button" class="btn ghost" data-act="cancel">${change ? 'Abbrechen' : 'Schließen'}</button>
        ${change ? `<button type="button" class="btn primary" data-act="apply">${icon('check', 16)} So übernehmen</button>` : ''}
      </div>`;
  };
  /** Neu rechnen. Der Fokus bleibt beim selben Eintrag, auch wenn er in die andere Liste gewandert ist. */
  const redraw = (dlg, id) => {
    dlg.querySelector('.sheet-body').innerHTML = html();
    (id ? dlg.querySelector(`[data-id="${CSS.escape(id)}"]`) : dlg.querySelector('[data-act=begun]'))?.focus();
  };
  openSheet({
    title: 'Rest des Tages',
    cls: 'rest',
    body: html(),
    handlers: {
      change: { begun: (el, _, { dlg }) => { begun = el.checked; redraw(dlg); } },
      click: {
        later: (el, _, { dlg }) => { off.add(el.dataset.id); redraw(dlg, el.dataset.id); },
        back: (el, _, { dlg }) => { off.delete(el.dataset.id); redraw(dlg, el.dataset.id); },
        cancel: (_, __, { close }) => close(),
        apply: (_, __, { close }) => { applyRest(rows); close(); toast('Neu geordnet ✓'); },
      },
    },
  });
}
