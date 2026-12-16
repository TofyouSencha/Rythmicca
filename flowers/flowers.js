// Die Blumen zum Pflanzen. Jede ist ein Bild in diesem Ordner: <id>.png, höchstens 32 x 32 Pixel,
// durchsichtiger Hintergrund, der Stiel steht unten in der Mitte.
//
// Austauschen: das Bild unter demselben Namen ersetzen. Neu oder weg: hier eine Zeile ergänzen oder löschen.
// Danach: node tests/version.test.mjs --write
// Eine `id` bitte nicht umbenennen: Schon gepflanzte Blumen merken sie sich.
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

/** Geschafft, aber noch keine Blume ausgesucht */
export const BUD = { id: 'knospe', name: 'Knospe' };
