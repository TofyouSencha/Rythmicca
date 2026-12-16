// Tagesform aus dem, was schon in der App steht: Schlaf-Bewertung, Zeit im Bett, Energie von gestern. Verglichen
// wird mit deinem eigenen Durchschnitt der letzten vier Wochen. Das Ergebnis ist ein Vorschlag, keine Diagnose.

import { getState } from './store.js';
import { getDay, nightOf } from './logic.js';
import { addDays, toMin, DAY } from './time.js';

const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const ENOUGH = 5; // ab so vielen Nächten gilt der eigene Durchschnitt

/** Stunden im Bett in der Nacht vor `date`, oder null */
export function hoursInBed(date) {
  const bed = getDay(date).bedActual, wake = nightOf(date)?.wake;
  if (!bed || wake == null) return null;
  const m = toMin(bed), h = (wake + DAY - (m < DAY / 2 ? m + DAY : m)) / 60;
  return h > 1 && h < 16 ? h : null;
}

/**
 * Reine Rechnung. `sleep` 1–5, `hours` im Bett, `need` gewünschte Stunden, `usual` = { sleep, hours } (Durchschnitt
 * oder null), `energy` von gestern 1–5, `shortBefore` = auch die Nacht davor war kurz.
 * Gibt { level: 'low' | 'good' | null, why: […] } zurück.
 */
export function assess({ sleep = null, hours = null, need = 8, usual = {}, energy = null, shortBefore = false }) {
  if (!sleep) return { level: null, why: [] };
  let n = 0;
  const why = [];
  const minus = (p, text) => { n -= p; why.push(text); };
  if (sleep <= 2) minus(sleep === 1 ? 2 : 1, sleep === 1 ? 'du hast sehr schlecht geschlafen' : 'du hast nicht gut geschlafen');
  else if (usual.sleep && sleep <= usual.sleep - 1) minus(1, 'du hast schlechter geschlafen als sonst');
  if (hours != null) {
    const h = `${String(Math.round(hours * 2) / 2).replace('.', ',')} Stunden`;
    const lack = need - hours;
    if (hours < 5.5 || lack >= 2.5) minus(2, `du warst nur rund ${h} im Bett`);
    else if (lack >= 1.25) minus(1, `du warst nur rund ${h} im Bett`);
    else if (usual.hours && hours <= usual.hours - 1) minus(1, 'die Nacht war kürzer als sonst');
    if (shortBefore && lack >= 1.25) minus(1, 'es war schon die zweite kurze Nacht');
  }
  if (energy && energy <= 2) minus(1, 'gestern hattest du wenig Energie');
  if (n <= -2) return { level: 'low', why };
  const well = sleep >= 4 && (hours == null || need - hours < 0.75) && (!energy || energy >= 3);
  return { level: !why.length && well ? 'good' : null, why };
}

/** Tagesform für einen Tag. Ohne Schlaf-Bewertung von heute gibt es keine. */
export function dayForm(date) {
  const need = Number(getState().settings.sleepHours) || 8;
  const past = Array.from({ length: 28 }, (_, i) => addDays(date, -1 - i));
  const sleeps = past.map((d) => getDay(d).sleep).filter(Boolean), hours = past.map(hoursInBed).filter((h) => h != null);
  const before = hoursInBed(past[0]);
  return assess({
    sleep: getDay(date).sleep, hours: hoursInBed(date), need,
    usual: { sleep: sleeps.length >= ENOUGH ? avg(sleeps) : null, hours: hours.length >= ENOUGH ? avg(hours) : null },
    energy: getDay(past[0]).energy, shortBefore: before != null && need - before >= 1.25,
  });
}
