// Fenster „Kacheln anordnen“ für die Heute-Ansicht: am Griff ziehen, mit Pfeilknöpfen oder Pfeiltasten verschieben.
// Während des Ziehens bleibt die Liste ruhig stehen, nur eine Linie zeigt das Ziel. Umsortiert wird beim Loslassen.

import { icon, openSheet, toast } from '../ui.js';
import { getState, setSettings } from '../store.js';
import { TILES, DEFAULT_TILES, tileLayout, isDefault } from '../tiles.js';

// Breiten wie bei .cols in app.css
const two = matchMedia('(min-width: 1100px)'), three = matchMedia('(min-width: 1560px)');
export const columnCount = () => (three.matches ? 3 : two.matches ? 2 : 1);
export const currentTiles = () => { const n = columnCount(); return tileLayout(n, getState().settings[`tiles${n}`]); };

const still = matchMedia('(prefers-reduced-motion: reduce)');

const row = (id, n) => `
  <li class="tl" data-tile="${id}">
    <button type="button" class="tl-grip" aria-label="${TILES[id].name} verschieben, mit Pfeiltasten oder durch Ziehen">${icon('grip', 20)}</button>
    <span class="tl-name">${TILES[id].name}${TILES[id].hint ? `<small>${TILES[id].hint}</small>` : ''}</span>
    <span class="tl-moves">
      ${n > 1 ? `<button type="button" class="icon-btn" data-act="move" data-val="left" aria-label="${TILES[id].name} eine Spalte nach links">${icon('left', 18)}</button>
      <button type="button" class="icon-btn" data-act="move" data-val="right" aria-label="${TILES[id].name} eine Spalte nach rechts">${icon('right', 18)}</button>` : ''}
      <button type="button" class="icon-btn" data-act="move" data-val="up" aria-label="${TILES[id].name} nach oben">${icon('up', 18)}</button>
      <button type="button" class="icon-btn" data-act="move" data-val="down" aria-label="${TILES[id].name} nach unten">${icon('down', 18)}</button>
    </span>
  </li>`;

export function arrangeSheet() {
  const n = columnCount();
  const lists = (cols) => cols.map((c, i) => `<ul class="tl-col" ${n > 1 ? `aria-label="Spalte ${i + 1}"` : ''}>${c.map((id) => row(id, n)).join('')}</ul>`).join('');
  const { dlg } = openSheet({
    title: 'Kacheln anordnen',
    wide: n > 1,
    cls: 'arrange',
    body: `
      <p class="muted">Zieh eine Kachel am Griff an ihren Platz oder nimm die Pfeile. ${n > 1 ? 'Das gilt für diese Fensterbreite, am Handy ist die Reihenfolge eine eigene.' : 'Am PC ist die Anordnung eine eigene.'}</p>
      <div class="tl-board ${n > 1 ? 'multi' : ''}" style="--n:${n}">${lists(currentTiles())}</div>
      <p class="sr-only" role="status" aria-live="polite"></p>
      <div class="row between gap">
        <button type="button" class="btn ghost" data-act="reset">${icon('undo', 16)} Standard</button>
        <button type="button" class="btn primary" data-act="done">Fertig</button>
      </div>`,
    handlers: {
      click: {
        move: (el) => step(el.closest('.tl'), el.dataset.val, el),
        reset: () => {
          board.innerHTML = lists(DEFAULT_TILES[n]);
          save();
          limits();
          toast('Wieder wie am Anfang');
        },
        done: (_, __, { close }) => close(),
      },
    },
  });
  const board = dlg.querySelector('.tl-board'), live = dlg.querySelector('[role=status]'), reset = dlg.querySelector('[data-act=reset]');
  const cols = () => [...board.children];
  const tiles = () => [...board.querySelectorAll('.tl')];

  function save() {
    const now = cols().map((c) => [...c.children].map((x) => x.dataset.tile));
    setSettings({ [`tiles${n}`]: isDefault(n, now) ? null : now });
  }

  /** Pfeile, die nirgendwohin führen, sind aus */
  function limits() {
    const all = cols();
    for (const el of tiles()) {
      const c = all.indexOf(el.parentNode);
      const off = { up: !el.previousElementSibling, down: !el.nextElementSibling, left: c === 0, right: c === all.length - 1 };
      for (const b of el.querySelectorAll('[data-act=move]')) b.disabled = off[b.dataset.val];
    }
    reset.disabled = isDefault(n, all.map((c) => [...c.children].map((x) => x.dataset.tile)));
  }

  let sayT = null;
  function say(text) {
    clearTimeout(sayT);
    live.textContent = '';
    sayT = setTimeout(() => { live.textContent = text; }, 500);
  }

  /** Kachel vor `ref` (oder ans Ende) setzen. Alles, was dadurch rückt, gleitet an seinen Platz. */
  function place(el, col, ref) {
    const from = new Map(tiles().map((x) => [x, x.getBoundingClientRect()]));
    for (const x of tiles()) x.getAnimations().forEach((a) => a.finish());
    el.style.translate = '';
    const active = document.activeElement;
    if ('moveBefore' in Element.prototype) col.moveBefore(el, ref); else col.insertBefore(el, ref);
    limits();
    if (el.contains(active)) {
      const to = active.disabled ? el.querySelector('.tl-grip') : active;
      if (document.activeElement !== to) to.focus({ preventScroll: true });
    }
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (!still.matches) {
      for (const [x, a] of from) {
        const b = x.getBoundingClientRect(), dx = a.left - b.left, dy = a.top - b.top;
        if (dx || dy) x.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], { duration: 200, easing: 'cubic-bezier(.2,.8,.2,1)' });
      }
    }
    save();
    const spot = [...col.children].indexOf(el) + 1;
    say(`${TILES[el.dataset.tile].name}: ${n > 1 ? `Spalte ${cols().indexOf(col) + 1}, ` : ''}Platz ${spot} von ${col.children.length}`);
  }

  function step(el, dir) {
    const col = el.parentNode, all = cols();
    if (dir === 'up' && el.previousElementSibling) place(el, col, el.previousElementSibling);
    if (dir === 'down' && el.nextElementSibling) place(el, col, el.nextElementSibling.nextElementSibling);
    if (dir === 'left' || dir === 'right') {
      const to = all[all.indexOf(col) + (dir === 'left' ? -1 : 1)];
      if (to) place(el, to, to.children[[...col.children].indexOf(el)] || null); // auf gleicher Höhe
    }
  }

  board.addEventListener('keydown', (e) => {
    const dir = { ArrowUp: 'up', ArrowDown: 'down', ...(n > 1 ? { ArrowLeft: 'left', ArrowRight: 'right' } : {}) }[e.key];
    if (!dir || drag || !e.target.matches('.tl-grip')) return;
    e.preventDefault();
    step(e.target.closest('.tl'), dir);
  });

  // ---------- Ziehen ----------
  let drag = null;

  /** Wohin würde die Kachel fallen? Spalte unter dem Zeiger, darin vor die erste Kachel, deren Mitte tiefer liegt */
  function aim() {
    const all = cols(), x = drag.x;
    const boxes = all.map((c) => c.getBoundingClientRect());
    let i = boxes.findIndex((r) => x >= r.left && x <= r.right);
    if (i < 0) i = boxes.reduce((best, r, j) => (Math.abs(x - (r.left + r.right) / 2) < Math.abs(x - (boxes[best].left + boxes[best].right) / 2) ? j : best), 0);
    const col = all[i], rest = [...col.children].filter((c) => c !== drag.el);
    const ref = rest.find((c) => { const r = c.getBoundingClientRect(); return drag.y < (r.top + r.bottom) / 2; }) || null;
    const same = col === drag.el.parentNode && ref === drag.el.nextElementSibling;
    drag.to = same ? null : { col, ref };
    for (const c of all) c.classList.toggle('over', !same && c === col);
    if (same) { delete board.dataset.drop; return; }
    const box = boxes[i], prev = ref ? ref.previousElementSibling : col.lastElementChild;
    const a = prev?.getBoundingClientRect(), b = ref?.getBoundingClientRect();
    const y = a && b ? (a.bottom + b.top) / 2 : a ? a.bottom + 4 : b ? b.top - 4 : box.top + 8;
    board.dataset.drop = '';
    for (const [k, v] of [['x', box.left], ['y', y], ['w', box.width]]) board.style.setProperty(`--drop-${k}`, `${v}px`);
  }

  function follow() {
    drag.el.style.translate = `${drag.x - drag.x0}px ${drag.y - drag.y0 + dlg.scrollTop - drag.s0}px`;
  }

  // Nahe am Rand mitscrollen, auch wenn der Finger stillsteht
  function tick(t) {
    if (!drag) return;
    const dt = Math.min(50, t - (drag.t || t)), r = dlg.getBoundingClientRect(), zone = 64;
    drag.t = t;
    const v = drag.y < r.top + zone ? drag.y - r.top - zone : drag.y > r.bottom - zone ? drag.y - r.bottom + zone : 0;
    const before = dlg.scrollTop;
    if (v) dlg.scrollTop += Math.max(-1.5, Math.min(1.5, v / zone)) * dt * 0.5;
    if (dlg.scrollTop !== before) { follow(); aim(); }
    drag.raf = requestAnimationFrame(tick);
  }

  function stop(commit) {
    if (!drag) return;
    const d = drag;
    drag = null;
    cancelAnimationFrame(d.raf);
    delete board.dataset.drop;
    for (const c of cols()) c.classList.remove('over');
    document.documentElement.classList.remove('tl-dragging');
    if (commit && d.to) place(d.el, d.to.col, d.to.ref);
    else {
      const a = d.el.getBoundingClientRect();
      d.el.style.translate = '';
      const b = d.el.getBoundingClientRect();
      if (!still.matches) d.el.animate([{ translate: `${a.left - b.left}px ${a.top - b.top}px` }, { translate: '0 0' }], { duration: 160, easing: 'ease-out' });
      if (!commit) say('Abgebrochen');
    }
    setTimeout(() => d.el.classList.remove('lifted'), still.matches ? 0 : 200);
  }

  board.addEventListener('pointerdown', (e) => {
    const grip = e.target.closest('.tl-grip');
    if (!grip || drag || e.button > 0) return;
    grip.setPointerCapture(e.pointerId);
    const el = grip.closest('.tl');
    drag = { el, pid: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, s0: dlg.scrollTop, to: null };
    el.classList.add('lifted');
    document.documentElement.classList.add('tl-dragging');
    drag.raf = requestAnimationFrame(tick);
  });
  board.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.pid) return;
    drag.x = e.clientX; drag.y = e.clientY;
    follow();
    aim();
  });
  board.addEventListener('pointerup', (e) => { if (drag?.pid === e.pointerId) stop(true); });
  board.addEventListener('pointercancel', (e) => { if (drag?.pid === e.pointerId) stop(false); });
  board.addEventListener('lostpointercapture', (e) => { if (drag?.pid === e.pointerId) stop(false); });
  // Esc beim Ziehen bricht nur das Ziehen ab, nicht das Fenster
  dlg.addEventListener('keydown', (e) => { if (e.key === 'Escape' && drag) { e.preventDefault(); e.stopPropagation(); stop(false); } }, true);

  limits();
}
