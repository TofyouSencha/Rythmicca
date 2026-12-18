// Hauptversion oder Beta? Die Beta liegt im Ordner /beta/ derselben Seite. Sie bekommt eigene Speicherplätze,
// damit sie deine echten Daten nie verändert, und spricht nicht mit Google (kein Abgleich, kein Kalender).
export const BETA = /\/beta\/$/.test(new URL('..', import.meta.url).pathname);
/** Vorsilbe aller Speicherplätze auf dem Gerät */
export const PREFIX = BETA ? 'rhythmicca-beta.' : 'rhythmus.';
/** Hier liegen die Daten der Hauptversion (die Beta holt sich daraus eine Kopie) */
export const MAIN_DATA = 'rhythmus.v1';
