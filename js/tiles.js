// Kacheln aller Ansichten: welche es gibt, wo sie anfangs stehen und welche sichtbar sind.
// Reine Funktionen ohne Seiteneffekte, das Fenster dazu ist js/views/arrange.js.
//
// `key`       Namensteil in den Einstellungen (Anordnung `tiles<key><n>`, Sichtbarkeit `tilesOn<key><n>`)
// `flow`      eine einzige Reihenfolge statt Spalten: Kleine Kacheln stehen am PC nebeneinander, breite (`wide`) allein
// `optional`  Zusatz-Widget: anfangs aus, steht im Fenster unter „Weitere Widgets“

import { BETA } from './env.js';

export const VIEWS = {
  today: {
    key: '',
    tiles: {
      now: { name: 'Jetzt und als Nächstes' },
      morning: { name: 'Schlaf und Tagesform', hint: 'nur bei Bedarf' },
      tasks: { name: 'Aufgaben' },
      habits: { name: 'Gewohnheiten heute' },
      sky: { name: 'Nacht und Himmel' },
      timeline: { name: 'Tagesablauf' },
      evening: { name: 'Wie war dein Tag?' },
      caffeine: { name: 'Koffein', hint: 'bis wann heute noch', optional: true },
    },
    std: {
      1: [['now', 'morning', 'tasks', 'habits', 'sky', 'caffeine', 'timeline', 'evening']],
      2: [['now', 'morning', 'tasks', 'habits', 'evening'], ['sky', 'caffeine', 'timeline']],
      3: [['now', 'morning', 'tasks', 'habits'], ['sky', 'caffeine', 'evening'], ['timeline']],
    },
  },
  week: {
    key: 'Week', flow: true,
    tiles: {
      shifts: { name: 'Schichten' },
      events: { name: 'Termine' },
      plan: { name: 'Planen und übertragen' },
      calendar: { name: 'Wochenplan', wide: true },
      meadow: { name: BETA ? 'Deine Insel' : 'Deine Wiese', wide: true },
    },
  },
  habits: { key: 'Habits', flow: true, tiles: {} }, // jede Gewohnheit ist eine Kachel, siehe habits.js
  tasks: {
    key: 'Tasks', flow: true,
    tiles: {
      add: { name: 'Neue Aufgabe', wide: true },
      important: { name: 'Wichtig' },
      someday: { name: 'Irgendwann' },
      done: { name: 'Erledigte', wide: true },
    },
  },
  review: {
    key: 'Review',
    tiles: {
      stats: { name: 'Stimmung und Aufgaben in Zahlen' },
      insights: { name: 'Was gut lief' },
      mood: { name: 'Stimmung & Energie' },
      habits: { name: 'Gewohnheiten' },
      strength: { name: 'So läuft’s mit den Gewohnheiten' },
      plants: { name: 'Deine Pflanzen' },
      sleep: { name: 'Schlafenszeiten' },
      notes: { name: 'Deine Notizen' },
    },
    std: {
      1: [['stats', 'insights', 'plants', 'mood', 'habits', 'strength', 'sleep', 'notes']],
      2: [['stats', 'insights', 'plants', 'mood'], ['habits', 'strength', 'sleep', 'notes']],
      3: [['stats', 'insights', 'mood'], ['habits', 'strength', 'plants'], ['sleep', 'notes']],
    },
  },
  settings: {
    key: 'Settings',
    tiles: {
      sleep: { name: 'Schlaf' },
      work: { name: 'Arbeit' },
      day: { name: 'Tagesgestaltung' },
      google: { name: 'Google (Sync & Kalender)' },
      emojis: { name: 'Symbole' },
      calendar: { name: 'Google Kalender' },
      gemini: { name: 'Schichtplan aus Screenshot' },
      look: { name: 'Darstellung' },
      place: { name: 'Ort für Himmel und Wetter' },
      data: { name: 'Daten' },
    },
    std: {
      1: [['sleep', 'work', 'day', 'google', 'emojis', 'calendar', 'gemini', 'look', 'place', 'data']],
      2: [['sleep', 'work', 'day', 'gemini', 'look', 'place', 'data'], ['google', 'emojis', 'calendar']],
      3: [['sleep', 'work', 'day'], ['google', 'emojis', 'calendar'], ['gemini', 'look', 'place', 'data']],
    },
  },
};

/** Standard-Anordnung für n Spalten. `tiles` nur, wenn die Kacheln nicht fest sind (Gewohnheiten). */
export const defaultTiles = (view, n, tiles = VIEWS[view].tiles) => (VIEWS[view].flow ? [Object.keys(tiles)] : VIEWS[view].std[n]).map((c) => [...c]);

/** Anordnung `cols` um alles ergänzen, was in `ref` steht, aber noch fehlt: jeweils hinter seinem Nachbarn dort */
export function fillIn(cols, ref) {
  const out = cols.map((c) => [...c]), seen = new Set(out.flat());
  ref.forEach((ids, i) => ids.forEach((id, j) => {
    if (seen.has(id)) return;
    const before = ids.slice(0, j).reverse().find((x) => out[i].includes(x));
    out[i].splice(before ? out[i].indexOf(before) + 1 : 0, 0, id);
    seen.add(id);
  }));
  return out;
}

/**
 * Gespeicherte Anordnung, immer vollständig: Unbekanntes und Doppeltes fällt weg, und was fehlt (z. B. eine
 * Kachel, die es erst seit dieser Version gibt), steht dort, wo es im Standard `std` steht.
 */
export function tileLayout(std, saved) {
  const known = new Set(std.flat()), seen = new Set();
  const out = std.map((_, i) => (Array.isArray(saved?.[i]) ? saved[i] : []).filter((id) => known.has(id) && !seen.has(id) && seen.add(id)));
  return seen.size ? fillIn(out, std) : std.map((c) => [...c]);
}

export const sameLayout = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Ist die Kachel sichtbar? `on` merkt sich nur Abweichungen vom Standard: { id: true|false } */
export const isShown = (tiles, on, id) => (typeof on?.[id] === 'boolean' ? on[id] : !tiles[id]?.optional);

/**
 * Spalten für die Anzeige. Leere fallen weg, damit keine Lücke bleibt. Wäre am PC nur noch eine übrig, obwohl
 * mehrere vorgesehen sind (z. B. ganz am Anfang ohne Plan), rückt der Rest nach nebenan.
 */
export function shownColumns(cols, html) {
  const out = cols.map((c) => c.filter((id) => html[id]?.trim())).filter((c) => c.length);
  const wanted = cols.filter((c) => c.length).length;
  return wanted > 1 && out.length === 1 && out[0].length > 1 ? [out[0].slice(0, 1), out[0].slice(1)] : out;
}

/** Reihen einer `flow`-Ansicht: aufeinanderfolgende kleine Kacheln gemeinsam, jede breite für sich */
export function flowRows(ids, tiles) {
  const rows = [];
  for (const id of ids) {
    const last = rows.at(-1);
    if (!last || tiles[id]?.wide || tiles[last[0]]?.wide) rows.push([id]); else last.push(id);
  }
  return rows;
}
