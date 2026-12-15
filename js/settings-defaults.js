export const DEFAULT_SETTINGS = {
  bedtime: '22:30',        // Ziel-Schlafenszeit
  sleepHours: 8.5,         // gewünschte Schlafdauer
  windDown: 30,            // Abschalten vor dem Schlafen (Min)
  commute: 15,             // reine Fahrzeit (Min)
  workBuffer: 20,          // Puffer vor Schichtbeginn auf der Arbeit (Min)
  prep: 60,                // Fertigmachen & Essen vor dem Losgehen (Min)
  unwindAfterWork: 45,     // mind. Zeit zum Runterkommen nach der Schicht, bevor man schläft
  morningSlack: 45,        // ruhiger Start nach dem Aufstehen (Kaffee, Frühstück)
  gap: 15,                 // Luft zwischen Blöcken
  gentleShift: true,       // Schlafenszeit am Vorabend sanft mitverschieben
  taskMinShiftDay: 60,     // max. Aufgabenzeit an Arbeitstagen
  taskMinFreeDay: 180,     // max. Aufgabenzeit an freien Tagen
  export: { shift: true, commute: true, prep: true, routine: true, task: true, winddown: true, bedtime: true },
  calendarId: null,
  theme: 'auto',
};
