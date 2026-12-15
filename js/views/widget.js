// Anleitung: Aktuellen und nächsten Block auf dem Android-Startbildschirm sehen.
// Eine Web-App darf unter Android kein eigenes Widget anlegen. Der Plan liegt aber im
// Google-Kalender "Rhythmicca" – und den zeigt das Widget der Google-Kalender-App an.

import { icon, openSheet } from '../ui.js';

export function widgetHelp() {
  openSheet({
    title: 'Widget für den Startbildschirm',
    body: `
      <p class="muted">Dein Plan steht im Google-Kalender <strong>„Rhythmicca“</strong>. Das Widget der <strong>Google-Kalender-App</strong> zeigt dir damit direkt auf dem Startbildschirm, was gerade läuft und was als Nächstes kommt.</p>
      <h3 class="small strong">1 · Kalender „Rhythmicca“ einblenden</h3>
      <ol class="steps small">
        <li>Google-Kalender-App öffnen, oben links auf <strong>☰</strong> tippen.</li>
        <li>Unter deinem Konto ein Häkchen bei <strong>Rhythmicca</strong> setzen.</li>
        <li>Siehst du ihn nicht: ☰ → <strong>Einstellungen</strong> → <strong>Rhythmicca</strong> → <strong>Synchronisieren</strong> einschalten.</li>
      </ol>
      <h3 class="small strong">2 · Widget anlegen</h3>
      <ol class="steps small">
        <li>Auf dem Startbildschirm lange auf eine freie Stelle tippen → <strong>Widgets</strong>.</li>
        <li><strong>Google Kalender</strong> suchen und das Listen-Widget <strong>„Termine“</strong> auf den Bildschirm ziehen.</li>
        <li>Größe so ziehen, dass 2–3 Einträge Platz haben: oben steht der laufende, darunter der nächste Block.</li>
      </ol>
      <h3 class="small strong">Nur Rhythmicca im Widget?</h3>
      <p class="small muted">Das Widget zeigt alle Kalender, die in der App eingeblendet sind. Blendest du unter ☰ die anderen aus, siehst du nur deinen Plan – in der App dann allerdings auch.</p>
      <p class="hint">${icon('sync', 14)} Damit das Widget stimmt, lass in den Einstellungen <strong>„Änderungen automatisch übertragen“</strong> an. Erinnerungen 10 Minuten vor Gewohnheiten und Aufgaben kommen zusätzlich als Benachrichtigung.</p>
      <p class="hint">${icon('today', 14)} Tipp: Lange auf das Rhythmicca-App-Symbol tippen öffnet direkt <strong>Heute</strong> oder <strong>Woche planen</strong>.</p>`,
  });
}
