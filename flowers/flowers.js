// Blumen und Bäume zum Pflanzen. Jede Art ist ein quadratisches Bild in diesem Ordner: <id>.png mit
// durchsichtigem Hintergrund, der Stiel oder Stamm steht unten in der Mitte.
// Blumen haben höchstens 26 x 26 Pixel, Bäume 64 x 64, Mini-Pflanzen und Gräser 16 x 16. Alle werden mit gleich großen
// Bildpunkten gezeigt: Ein Baum ist also rund dreimal so hoch wie eine Blume und fünfmal so hoch wie ein Klee.
//
// Austauschen: das Bild unter demselben Namen ersetzen. Neu oder weg: hier eine Zeile ergänzen oder löschen.
// Danach: node tests/version.test.mjs --write
// Eine `id` bitte nicht umbenennen: Schon Gepflanztes merkt sie sich.
export const FLOWERS = [
  { id: 'gaensebluemchen', name: 'Gänseblümchen' },
  { id: 'sonnenblume', name: 'Sonnenblume' },
  { id: 'pusteblume', name: 'Pusteblume' },
  { id: 'klatschmohn', name: 'Klatschmohn' },
  { id: 'kornblume', name: 'Kornblume' },
  { id: 'tulpe', name: 'Tulpe' },
  { id: 'osterglocke', name: 'Osterglocke' },
  { id: 'schneegloeckchen', name: 'Schneeglöckchen' },
  { id: 'lavendel', name: 'Lavendel' },
  { id: 'vergissmeinnicht', name: 'Vergissmeinnicht' },
];

/** Für große Aufgaben (wichtig oder in Schritte aufgeteilt) und für Wochen, in denen jede geplante Gewohnheit geschafft ist */
export const TREES = [
  { id: 'eiche', name: 'Eiche' },
  { id: 'birke', name: 'Birke' },
  { id: 'fichte', name: 'Fichte' },
];

/** Für Gewohnheiten, von denen nur die Mini-Version gemacht wurde */
export const MINIS = [
  { id: 'gluecksklee', name: 'Glücksklee' },
  { id: 'fliegenpilz', name: 'Fliegenpilz' },
  { id: 'heidelbeere', name: 'Heidelbeere' },
];

/** Für Unteraufgaben, also die kleinen Schritte einer Aufgabe */
export const GRASSES = [
  { id: 'wiesengras', name: 'Wiesengras' },
  { id: 'wollgras', name: 'Wollgras' },
  { id: 'zittergras', name: 'Zittergras' },
];

/** Geschafft, aber noch nichts ausgesucht */
export const BUD = { id: 'knospe', name: 'Knospe' };
export const SAPLING = { id: 'setzling', name: 'Setzling' };
