// Anordnung der Kacheln auf „Heute“. Für jede Spaltenzahl (Handy 1, PC 2 oder 3) gibt es eine eigene,
// gespeichert als Liste von Spalten. Reine Funktionen ohne Seiteneffekte.

export const TILES = {
  now: { name: 'Jetzt und als Nächstes' },
  morning: { name: 'Schlaf und Tagesform', hint: 'nur bei Bedarf' },
  tasks: { name: 'Aufgaben' },
  habits: { name: 'Gewohnheiten heute' },
  sky: { name: 'Nacht und Himmel' },
  timeline: { name: 'Tagesablauf' },
  evening: { name: 'Wie war dein Tag?' },
};

export const DEFAULT_TILES = {
  1: [['now', 'morning', 'tasks', 'habits', 'sky', 'timeline', 'evening']],
  2: [['now', 'morning', 'tasks', 'habits', 'evening'], ['sky', 'timeline']],
  3: [['now', 'morning', 'tasks', 'habits'], ['sky', 'evening'], ['timeline']],
};

/**
 * Gespeicherte Anordnung für n Spalten, immer vollständig: Unbekanntes und Doppeltes fällt weg, und was fehlt
 * (z. B. eine Kachel, die es erst seit dieser Version gibt), steht dort, wo es im Standard steht.
 */
export function tileLayout(n, saved) {
  const std = DEFAULT_TILES[n], seen = new Set();
  const out = Array.from({ length: n }, (_, i) => (Array.isArray(saved?.[i]) ? saved[i] : []).filter((id) => id in TILES && !seen.has(id) && seen.add(id)));
  if (!seen.size) return std.map((c) => [...c]);
  std.forEach((ids, i) => ids.forEach((id, j) => {
    if (seen.has(id)) return;
    const before = ids.slice(0, j).reverse().find((x) => out[i].includes(x));
    out[i].splice(before ? out[i].indexOf(before) + 1 : 0, 0, id);
    seen.add(id);
  }));
  return out;
}

export const isDefault = (n, cols) => JSON.stringify(cols) === JSON.stringify(DEFAULT_TILES[n]);

/**
 * Spalten für die Anzeige. Leere fallen weg, damit keine Lücke bleibt. Wäre am PC nur noch eine übrig, obwohl
 * mehrere vorgesehen sind (z. B. ganz am Anfang ohne Plan), rückt der Rest nach nebenan.
 */
export function shownColumns(cols, html) {
  const out = cols.map((c) => c.filter((id) => html[id]?.trim())).filter((c) => c.length);
  const wanted = cols.filter((c) => c.length).length;
  return wanted > 1 && out.length === 1 && out[0].length > 1 ? [out[0].slice(0, 1), out[0].slice(1)] : out;
}
