// Ansicht „Spiel“ (nur in der Beta): Insel, Korb und die Tiere, die schon da sind. Regeln: js/spiel.js, Bild: js/insel.js.
import { esc, icon, openSheet } from '../ui.js';
import { fmtDateLong } from '../time.js';
import { sprite, listBox, weekSum } from '../garden.js';
import { ANIMALS, SCENES, SEEN, addLand, board, discover, dropLand, growth, nextScene, place, scenery, take } from '../spiel.js';
import { rise, sparkle, sprout } from '../insel.js';
import { animalUrl } from '../tiere.js';

let chosen = null; // Art, die gerade gepflanzt wird
let moving = null; // { key, plant, title }: wird gerade umgepflanzt
let growing = false; // sucht gerade einen Platz für neues Land aus
let note = null;   // { text, undo, animal, t }: was eben passiert ist, steht eine halbe Minute da
const tell = (text, { undo = null, animal = null } = {}) => { note = { text, undo, animal, t: Date.now() }; };

const plants = (n) => `${n} ${n === 1 ? 'Pflanze' : 'Pflanzen'}`;

function lineHtml(b) {
  const act = (a, label) => `<button type="button" class="btn small ghost" data-act="${a}">${label}</button>`;
  if (growing) return `<span>Wo soll das neue Land hin?</span>${act('stop', 'Abbrechen')}`;
  if (moving) return `<span>Wohin soll ${esc(moving.plant.name)}?</span>${act('stop', 'Abbrechen')}`;
  if (note) return `<span>${esc(note.text)}</span>${note.undo ? act('undo', `${icon('undo', 15)} Rückgängig`) : note.animal ? `<button type="button" class="btn small ghost" data-act="animal" data-id="${note.animal}">Steckbrief</button>` : ''}`;
  if (chosen) return `<span>Tippe auf ein Feld.</span>${act('stop', 'Fertig')}`;
  if (!growth(b) && b.placed.size === b.fields) return '<span>Deine Insel ist ganz bewachsen.</span>';
  return b.left ? '<span>Wähle eine Pflanze aus dem Korb.</span>' : '';
}

/** Wie weit es bis zum nächsten Stück Land ist */
function landHtml(b) {
  const g = growth(b);
  if (!g || growing) return '';
  if (!g.left) return `<button type="button" class="btn soft ga-new" data-act="grow">${icon('plus', 18)} Neues Land anlegen</button>`;
  return `<div class="ga-land"><i style="--p:${(1 - g.left / g.goal).toFixed(3)}"></i><span>Noch ${plants(g.left)} bis zu neuem Land</span></div>`;
}

const basketHtml = (b) => (b.left ? `
      <div class="ga-pick" role="group" aria-label="Pflanze aussuchen">${b.basket.map(({ plant, items }) => `
        <button type="button" class="${chosen === plant.id ? 'on' : ''}" data-act="choose" data-id="${plant.id}" aria-pressed="${chosen === plant.id}" aria-label="${plant.name}, ${items.length} Mal" title="${plant.name}">
          ${sprite(plant, Math.min(50, listBox(plant)))}${items.length > 1 ? `<b>${items.length}</b>` : ''}</button>`).join('')}
      </div>` : '<p class="muted small">Leer. Hake etwas ab, dann liegt hier die nächste Pflanze.</p>');

const animalsHtml = (b) => `
      <ul class="ga-animals">${ANIMALS.map((a) => {
    const here = b.since[a.id], known = here && b.found[a.id], pic = `<i><img class="px" src="${animalUrl(a.id)}" alt=""></i>`;
    if (known) return `<li class="on"><button type="button" data-act="animal" data-id="${a.id}">${pic}<b>${a.name}</b></button></li>`;
    return `<li class="${here ? 'here' : ''}">${pic}<b>?</b><span>${here ? `da, ${SEEN[a.seen]}` : a.likes}</span></li>`;
  }).join('')}</ul>`;

export function render() {
  const b = board();
  if (chosen && !b.basket.some((g) => g.plant.id === chosen)) chosen = null; // die letzte dieser Art ist gepflanzt
  if (note && Date.now() - note.t > 30_000) note = null;
  if (growing && growth(b)?.left !== 0) growing = false;
  const plan = moving?.plant.id || chosen;
  return `
    <header class="page-head"><p class="eyebrow">Nur in der Beta</p><h1>Spiel</h1></header>
    <div class="ga">
      <section class="ga-main">
        <div class="ga-isle"><spiel-insel role="button" tabindex="0" data-act="field" ${growing ? 'grow' : plan ? `plan="${plan}"` : ''}></spiel-insel>
          <button type="button" class="ga-scene" data-act="scene" aria-label="Hintergrund wechseln, jetzt ${SCENES[scenery()]}">${icon('image', 15)} ${SCENES[scenery()]}</button></div>
        <div class="ga-line" role="status">${lineHtml(b)}</div>
        ${landHtml(b)}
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
  if (fresh.length) chosen = null; // sonst ließe sich das neue Tier nicht gleich antippen
  tell(fresh.length ? `${fresh.length > 1 ? 'Neue Tiere sind' : 'Ein neues Tier ist'} da! Tippe es auf der Insel an.` : was ? `Umgepflanzt: ${title}` : `Gepflanzt für: ${title}`,
    { undo: () => (was ? place(key, was.c, was.r) : take(key)) });
}

/** Pflanze angetippt: wofür sie steht, umpflanzen oder zurück in den Korb */
function plantInfo(p) {
  openSheet({
    title: p.title,
    body: `<div class="ga-info">${sprite(p.plant, 84)}<p>${esc(p.plant.name)}${p.date ? `<br><span class="muted">Geschafft am ${fmtDateLong(p.date)}</span>` : ''}</p></div>
      <div class="row gap wrap gap-top"><button type="button" class="btn soft" data-act="move">Umpflanzen</button><button type="button" class="btn ghost" data-act="back">In den Korb</button></div>`,
    handlers: {
      click: {
        move: (_, __, { close }) => { moving = p; chosen = note = null; close(); dispatchEvent(new Event('rhythmus:refresh')); },
        back: (_, __, { close }) => { take(p.key); note = null; close(); dispatchEvent(new Event('rhythmus:refresh')); },
      },
    },
  });
}

/** Steckbrief eines entdeckten Tieres */
function animalInfo(a) {
  const b = board(), [from, url] = a.more;
  openSheet({
    title: a.name,
    cls: 'ga-board',
    body: `<i class="ga-portrait"><img class="px" src="${animalUrl(a.id)}" alt=""></i>
      <h3>Auf deiner Insel</h3>
      <dl><dt>Mag</dt><dd>${a.likes.replace('mag ', '')}</dd><dt>Kommt ab</dt><dd>${a.when}</dd><dt>Unterwegs</dt><dd>${SEEN[a.seen]}${a.dry ? ', nicht bei Regen' : ''}</dd><dt>Entdeckt</dt><dd>${fmtDateLong(b.found[a.id])}</dd></dl>
      <h3>In der Natur</h3>
      <ul>${a.facts.map((f) => `<li>${f}</li>`).join('')}</ul>
      <p class="muted small"><a href="${url}" target="_blank" rel="noopener">Mehr bei ${from}</a></p>`,
  });
}

/** Tier auf der Insel angetippt: beim ersten Mal entdeckt, danach sein Steckbrief */
function meet(a) {
  if (!discover(a.id)) { animalInfo(a); return; }
  sparkle(a.id);
  tell(`${a.name} entdeckt!`, { animal: a.id });
}

export const handlers = {
  click: {
    choose: (el) => { chosen = chosen === el.dataset.id ? null : el.dataset.id; moving = note = null; growing = false; },
    stop: () => { chosen = moving = note = null; growing = false; },
    grow: () => { growing = true; chosen = moving = note = null; },
    scene: () => { nextScene(); },
    animal: (el) => animalInfo(ANIMALS.find((a) => a.id === el.dataset.id)),
    undo: () => { note?.undo(); note = null; },
    field: (el, e) => {
      const f = el.pick(e);
      if (!f) return;
      if (f.animal) { meet(f.animal); return; }
      if (f.sky) { tell(f.sky); return; }
      if (f.plot) {
        if (addLand(...f.plot)) { rise(f.plot); tell('Deine Insel ist gewachsen!', { undo: () => dropLand(...f.plot) }); }
        growing = false;
        return;
      }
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
      <a href="#/spiel" class="ga-link" draggable="false" aria-label="Zum Spiel"><spiel-insel role="img"></spiel-insel>${b.left ? `<span class="btn small soft">${plants(b.left)} im Korb</span>` : ''}</a>
    </section>`;
}
