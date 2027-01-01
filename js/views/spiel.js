// Ansicht „Spiel“ (nur in der Beta): Insel, Korb und die Tiere, die schon da sind. Regeln: js/spiel.js, Bild: js/insel.js.
import { esc, icon, openSheet } from '../ui.js';
import { fmtDateLong } from '../time.js';
import { sprite, weekSum } from '../garden.js';
import { ANIMALS, N, SEEN, board, place, take } from '../spiel.js';
import { sprout } from '../insel.js';
import { animalUrl } from '../tiere.js';

let chosen = null; // Art, die gerade gepflanzt wird
let moving = null; // { key, plant, title }: wird gerade umgesetzt
let note = null;   // { text, undo, t }: was eben passiert ist, steht eine halbe Minute da
const tell = (text, undo = null) => { note = { text, undo, t: Date.now() }; };

const plants = (n) => `${n} ${n === 1 ? 'Pflanze' : 'Pflanzen'}`;

function lineHtml(b) {
  const act = (a, label) => `<button type="button" class="btn small ghost" data-act="${a}">${label}</button>`;
  if (moving) return `<span>Wohin soll ${esc(moving.plant.name)}?</span>${act('stop', 'Abbrechen')}`;
  if (note) return `<span>${esc(note.text)}</span>${note.undo ? act('undo', `${icon('undo', 15)} Rückgängig`) : ''}`;
  if (chosen) return `<span>Tippe auf ein Feld.</span>${act('stop', 'Fertig')}`;
  if (b.placed.size === N * N) return '<span>Deine Insel ist ganz bewachsen.</span>';
  return b.left ? '<span>Wähle eine Pflanze aus dem Korb.</span>' : '';
}

const basketHtml = (b) => (b.left ? `
      <div class="ga-pick" role="group" aria-label="Pflanze aussuchen">${b.basket.map(({ plant, items }) => `
        <button type="button" class="${chosen === plant.id ? 'on' : ''}" data-act="choose" data-id="${plant.id}" aria-pressed="${chosen === plant.id}" aria-label="${plant.name}, ${items.length} Mal" title="${plant.name}">
          ${sprite(plant, 1.3)}${items.length > 1 ? `<b>${items.length}</b>` : ''}</button>`).join('')}
      </div>` : '<p class="muted small">Leer. Hake etwas ab, dann liegt hier die nächste Pflanze.</p>');

const animalsHtml = (b) => `
      <ul class="ga-animals">${ANIMALS.map((a) => {
    const here = b.since[a.id];
    return `<li class="${here ? 'on' : ''}"><i><img class="px" src="${animalUrl(a.id)}" alt=""></i><b>${here ? a.name : '?'}</b><span>${here ? SEEN[a.seen] : a.likes}</span></li>`;
  }).join('')}</ul>`;

export function render() {
  const b = board();
  if (chosen && !b.basket.some((g) => g.plant.id === chosen)) chosen = null; // die letzte dieser Art ist gepflanzt
  if (note && Date.now() - note.t > 30_000) note = null;
  const plan = moving?.plant.id || chosen;
  return `
    <header class="page-head"><p class="eyebrow">Nur in der Beta</p><h1>Spiel</h1></header>
    <div class="ga">
      <section class="ga-main">
        <div class="ga-isle"><spiel-insel role="button" tabindex="0" data-act="field" ${plan ? `plan="${plan}"` : ''}></spiel-insel></div>
        <div class="ga-line" role="status">${lineHtml(b)}</div>
      </section>
      <div class="ga-side">
        <section class="card"><div class="card-head"><h2>Korb</h2>${b.left ? `<span class="muted small">${plants(b.left)}</span>` : ''}</div>${basketHtml(b)}</section>
        <section class="card"><div class="card-head"><h2>Tiere</h2></div>${animalsHtml(b)}</section>
      </div>
    </div>`;
}

function plantAt(key, title, f) {
  const old = board().placed, was = [...old.values()].find((x) => x.key === key), fresh = place(key, f.c, f.r);
  if (!fresh) return;
  sprout(key);
  tell(fresh.length ? `${fresh.map((a) => a.name).join(' und ')} ${fresh.length > 1 ? 'sind' : 'ist'} zurückgekehrt!` : was ? `Umgesetzt: ${title}` : `Gepflanzt für: ${title}`,
    () => (was ? place(key, was.c, was.r) : take(key)));
}

/** Pflanze angetippt: wofür sie steht, umsetzen oder zurück in den Korb */
function plantInfo(p) {
  openSheet({
    title: p.title,
    body: `<div class="ga-info">${sprite(p.plant, 2)}<p>${esc(p.plant.name)}${p.date ? `<br><span class="muted">Geschafft am ${fmtDateLong(p.date)}</span>` : ''}</p></div>
      <div class="row gap wrap gap-top"><button type="button" class="btn soft" data-act="move">Umsetzen</button><button type="button" class="btn ghost" data-act="back">In den Korb</button></div>`,
    handlers: {
      click: {
        move: (_, __, { close }) => { moving = p; chosen = note = null; close(); dispatchEvent(new Event('rhythmus:refresh')); },
        back: (_, __, { close }) => { take(p.key); note = null; close(); dispatchEvent(new Event('rhythmus:refresh')); },
      },
    },
  });
}

export const handlers = {
  click: {
    choose: (el) => { chosen = chosen === el.dataset.id ? null : el.dataset.id; moving = note = null; },
    stop: () => { chosen = moving = note = null; },
    undo: () => { note?.undo(); note = null; },
    field: (el, e) => {
      const f = el.pick(e);
      if (!f) return;
      if (f.animal) { tell(`${f.animal.name}, ${SEEN[f.animal.seen]} unterwegs`); return; }
      if (moving) {
        if (f.plant && f.plant.key !== moving.key) return;
        if (!f.plant) plantAt(moving.key, moving.title, f);
        moving = null;
      } else if (f.plant) plantInfo(f.plant);
      else if (chosen) {
        const next = board().basket.find((g) => g.plant.id === chosen)?.items[0];
        if (next) plantAt(next.key, next.title, f);
      }
    },
  },
};

/** Insel am Ende der Wochenansicht, statt der Wiese */
export function weekIsle(dates, empty) {
  const b = board();
  return `
    <section class="meadow ga-week" aria-label="Deine Insel">
      <div class="mw-head"><h2>Deine Insel</h2><p class="muted small">${weekSum(dates) || esc(empty)}</p></div>
      <a href="#/spiel" class="ga-link" aria-label="Zum Spiel"><spiel-insel role="img"></spiel-insel>${b.left ? `<span class="btn small soft">${plants(b.left)} im Korb</span>` : ''}</a>
    </section>`;
}
