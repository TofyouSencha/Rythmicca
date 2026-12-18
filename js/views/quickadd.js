// Der Plus-Knopf zum schnellen Eintragen. Er schwebt auf jeder Seite und lässt sich in den Einstellungen
// ausschalten (`quickAdd`). Er liegt außerhalb der Ansicht, damit das Neuzeichnen ein offenes Menü nicht schließt.

import { icon } from '../ui.js';
import { getState } from '../store.js';
import { today, nowMin, hhmm, addDays } from '../time.js';
import { eventSheet, spontanSheet } from './common.js';
import { taskSheet } from './tasks.js';

/** Termin von heute: Ist es schon später als 18 Uhr, beginnt der Vorschlag zur nächsten vollen Stunde */
function newEvent() {
  const next = Math.ceil((nowMin() + 5) / 60) * 60;
  if (next >= 24 * 60) { eventSheet({ date: addDays(today(), 1) }); return; } // nach Mitternacht ist der neue Tag gemeint
  eventSheet({ date: today(), ...(next > 18 * 60 ? { start: hhmm(next), end: hhmm(next + 120) } : {}) });
}

const ITEMS = {
  task: ['tasks', 'Aufgabe', () => taskSheet()],
  event: ['calendar', 'Termin', newEvent],
  spontan: ['sparkle', 'Spontan geschafft', () => spontanSheet()],
};

let wrap = null, fab = null, menu = null;
export const quickAddOpen = () => !!menu?.matches(':popover-open');

function build() {
  wrap = document.createElement('div');
  wrap.id = 'quick-add';
  wrap.innerHTML = `
    <button type="button" class="fab" id="fab" aria-label="Schnell eintragen" title="Schnell eintragen" aria-haspopup="menu" aria-expanded="false"
      commandfor="fab-menu" command="toggle-popover">${icon('plus', 26)}</button>
    <div id="fab-menu" popover="auto"><div focusgroup="menu nomemory" aria-labelledby="fab">
      ${Object.entries(ITEMS).map(([k, [ic, label]]) => `<button type="button" data-val="${k}">${icon(ic, 20)} ${label}</button>`).join('')}
    </div></div>`;
  document.body.appendChild(wrap);
  fab = wrap.querySelector('.fab'); menu = wrap.querySelector('[popover]');
  const list = menu.firstElementChild, items = [...list.children];
  if (!('commandForElement' in HTMLButtonElement.prototype)) fab.setAttribute('popovertarget', 'fab-menu'); // ältere Browser

  let enter = false; // mit der Tastatur geöffnet: gleich zum ersten Eintrag
  const open = () => { enter = true; if (quickAddOpen()) items[0].focus(); else fab.click(); };
  fab.addEventListener('click', (e) => { if (e.detail === 0) enter = true; });
  fab.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); open(); } });
  menu.addEventListener('toggle', (e) => {
    const on = e.newState === 'open';
    fab.setAttribute('aria-expanded', on);
    if (on && enter) items[0].focus();
    enter = false;
  });
  list.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') e.target.closest('button')?.focus({ preventScroll: true }); });
  list.addEventListener('click', (e) => {
    const b = e.target.closest('[data-val]');
    if (!b) return;
    fab.focus({ preventScroll: true }); // dorthin kehrt der Fokus zurück, wenn das Fenster zugeht
    menu.hidePopover();
    ITEMS[b.dataset.val][2]();
  });
  document.addEventListener('focusin', (e) => { if (quickAddOpen() && !wrap.contains(e.target)) menu.hidePopover(); });
  // Pfeiltasten, Pos1 und Ende kann `focusgroup` selbst. Für Browser ohne das:
  const native = 'focusGroup' in HTMLElement.prototype;
  if (!native) { list.setAttribute('role', 'menu'); items.forEach((x) => { x.setAttribute('role', 'menuitem'); x.tabIndex = -1; }); items[0].tabIndex = 0; }
  list.addEventListener('keydown', (e) => {
    const i = items.indexOf(document.activeElement), n = items.length;
    const to = { Home: 0, End: n - 1, ...(native ? {} : { ArrowDown: (i + 1) % n, ArrowUp: (i + n - 1) % n }) }[e.key];
    if (to == null || i < 0) return;
    e.preventDefault();
    items[to].focus({ preventScroll: true });
  });
}

/** Nach jedem Neuzeichnen: Knopf zeigen oder entfernen, je nach Einstellung */
export function renderQuickAdd() {
  const on = getState().settings.quickAdd !== false && 'popover' in HTMLElement.prototype;
  if (on && !wrap) build();
  if (!on && wrap) { wrap.remove(); wrap = fab = menu = null; }
  document.body.classList.toggle('has-fab', on);
}
