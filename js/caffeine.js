// Koffein-Widget: bis wann an diesem Tag noch Koffein, gemessen an der geplanten Schlafenszeit.
// Reine Funktionen ohne Seiteneffekte.
//
// Die Stunden stammen aus Studien an gesunden Erwachsenen. „Vorsichtig“ folgt der Metaanalyse von
// Gardiner u. a. 2023 (doi 10.1016/j.smrv.2023.101764): für eine Tasse Schwarztee (47 mg) fand sie gar keine
// Grenze, für eine Tasse Kaffee (107 mg) 8,8 Std und für 217,5 mg 13,2 Std vor dem Schlafen. „Locker“ folgt dem
// Experiment von Gardiner u. a. 2025 (doi 10.1093/sleep/zsae230): 100 mg wirkten sich 4 Std vorher nicht messbar
// aus, 400 mg noch 12 Std vorher. Dass auch kleine Mengen kurz vor dem Schlafen etwas ausmachen können, zeigt
// Landolt u. a. 1995 (doi 10.1016/0893-133x(94)00079-f) mit 100 mg direkt vor dem Zubettgehen. Zwischenwerte je
// Milligramm hochzurechnen wäre Scheingenauigkeit, darum nur diese drei Stufen.

export const CAF_MODES = { careful: 'Vorsichtig', easy: 'Locker' };

export const CAF_STEPS = [
  { key: 'small', name: 'Klein', lead: 'Etwas Kleines', amount: 'ca. 50 mg', ex: 'Tasse Sencha, 0,25 l Mate, Cola', careful: 4, easy: 2 },
  { key: 'mid', name: 'Mittel', lead: 'Eine Tasse Kaffee', amount: 'ca. 100 mg', ex: 'Tasse Kaffee, 0,5 l Club-Mate, lang gezogener Grüntee', careful: 9, easy: 4 },
  { key: 'big', name: 'Groß', lead: 'Auch Großes', amount: 'ab 200 mg', ex: 'großer Kaffee, Energydrink', careful: 13, easy: 8 },
];

/** Späteste Uhrzeit je Menge, in Minuten wie die Schlafenszeit. Von der größten Menge (früh) bis zur kleinsten. */
export const caffeineTimes = (bed, mode = 'careful') =>
  CAF_STEPS.map((s) => ({ ...s, until: Math.round(bed) - 60 * (s[CAF_MODES[mode] ? mode : 'careful']) }));

/** Größte Menge, die um `now` noch geht – oder null, wenn für heute nichts mehr */
export const caffeineNow = (times, now) => times.filter((s) => s.until > now).at(-1) || null;
