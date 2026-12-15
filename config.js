// Hier die OAuth-Client-ID aus der Google Cloud Console eintragen
// (Anleitung: ANLEITUNG.md, Abschnitt "Google verbinden").
// Die Client-ID ist kein Geheimnis – sie darf öffentlich im Code stehen.
export const GOOGLE_CLIENT_ID = '767067735634-3edd1do48sh291kt4vj4lmt7igc72qnq.apps.googleusercontent.com';

// Berechtigungen:
//  - drive.appdata: nur ein versteckter App-Ordner in deinem Drive (für den Sync), sonst nichts
//  - calendar.app.created: nur Kalender, die diese App selbst anlegt ("Rhythmicca") – deine
//    anderen Kalender kann die App weder sehen noch ändern
export const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/drive.appdata',
  'https://www.googleapis.com/auth/calendar.app.created',
].join(' ');
