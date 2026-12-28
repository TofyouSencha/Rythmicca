export const DEFAULT_SETTINGS = {
  bedtime: '22:30',        // Ziel-Schlafenszeit
  sleepHours: 8.5,         // gewünschte Schlafdauer
  windDown: 30,            // Abschalten vor dem Schlafen (Min)
  commute: 15,             // reine Fahrzeit (Min)
  workBuffer: 20,          // Puffer vor Schichtbeginn auf der Arbeit (Min)
  prep: 60,                // Fertigmachen & Essen vor dem Losgehen (Min)
  bedStack: false,         // mehrere Gewohnheiten „vor dem Schlafen“ am selben Abend nacheinander
  workToSleep: null,       // mind. Zeit zwischen Schichtende und Schlaf (Min), null = Fahrzeit + unwindAfterWork
  unwindAfterWork: 45,     // Vorgänger von workToSleep, zählte erst ab der Ankunft zu Hause
  morningSlack: 45,        // ruhiger Start nach dem Aufstehen (Kaffee, Frühstück)
  gap: 15,                 // Luft zwischen Blöcken
  gentleShift: true,       // Schlafenszeit am Vorabend sanft mitverschieben
  taskMinShiftDay: 60,     // max. Aufgabenzeit an Arbeitstagen
  taskMinFreeDay: 180,     // max. Aufgabenzeit an freien Tagen
  vacationHabits: true,    // im Urlaub Gewohnheiten einplanen
  vacationTasks: false,    // im Urlaub Aufgaben einplanen
  // Was in den Google Kalender kommt. `taskRest` = weniger wichtige Aufgaben, fehlt anfangs und gilt dann wie `task`
  export: { shift: true, commute: true, prep: true, routine: true, shower: true, task: true, winddown: true, bedtime: true, event: true, meteor: true },
  // Google-Kalender-Farben (colorId 1–11, '0' = Standardfarbe des Kalenders)
  calColors: { shift: '8', commute: '8', prep: '8', shower: '8', taskImportant: '6', task: '7', winddown: '1', bedtime: '9', event: '3', meteor: '9' },
  // Symbole der festen Blöcke (Anfahrt, Heimweg …)
  emojis: { prep: '🍳', commuteTo: '🚗', shift: '💼', commuteHome: '🏠', winddown: '🕯️' },
  autoCalendar: true,      // Plan-Änderungen automatisch in den Kalender übertragen
  calendarId: null,
  theme: 'auto',
  place: null,             // Ort für Sonnenauf-/-untergang { lat, lon, name }, null = aus der Zeitzone geschätzt
  quickAdd: true,          // schwebender Plus-Knopf zum schnellen Eintragen
  weather: true,           // Wetter im Himmel auf „Heute“ zeigen (nur mit eingetragenem Ort)
  meteors: true,           // vor Nächten mit vielen Sternschnuppen Bescheid geben (meteors.js)
  tiles1: null, tiles2: null, tiles3: null, // Anordnung der Kacheln auf „Heute“ bei 1, 2 und 3 Spalten (null = Standard). Andere Ansichten und Sichtbarkeit: tiles.js
  caffeine: 'careful',     // Koffein-Widget: 'careful' (Metaanalyse) oder 'easy' (Einzelexperimente), siehe caffeine.js
  timeFormat: 'h24',       // Uhrzeiten als 17:30 ('h24') oder 5:30 PM ('h12')
};

/** Google-Kalender-Farben (IDs und Farbtöne wie in Google Kalender) */
export const GCAL_COLORS = {
  '0': { name: 'Kalenderfarbe', hex: null },
  '1': { name: 'Lavendel', hex: '#7986CB' },
  '2': { name: 'Salbei', hex: '#33B679' },
  '3': { name: 'Weintraube', hex: '#8E24AA' },
  '4': { name: 'Flamingo', hex: '#E67C73' },
  '5': { name: 'Banane', hex: '#F6BF26' },
  '6': { name: 'Mandarine', hex: '#F4511E' },
  '7': { name: 'Pfau', hex: '#039BE5' },
  '8': { name: 'Graphit', hex: '#616161' },
  '9': { name: 'Heidelbeere', hex: '#3F51B5' },
  '10': { name: 'Basilikum', hex: '#0B8043' },
  '11': { name: 'Tomate', hex: '#D50000' },
};

/** App-Farbe einer Gewohnheit -> passende Google-Farbe (wenn nichts eigenes gewählt ist) */
export const APP_TO_GCAL = { sage: '2', sand: '5', dusk: '9', rose: '4', sky: '7', clay: '6' };

export const DEFAULT_SHOWER = { full: false, mini: false, dur: 20 };
