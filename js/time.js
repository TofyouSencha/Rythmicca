// Zeit- und Datumshilfen. Zeiten werden intern als Minuten seit Mitternacht
// des jeweiligen Tages gespeichert (dürfen > 1440 sein, z. B. 24:30 = 1470).

export const DAY = 1440;
export const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
export const WEEKDAYS_LONG = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
export const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

export function pad(n) { return String(n).padStart(2, '0'); }

/** "07:30" -> 450 */
export function toMin(hhmm) {
  if (typeof hhmm === 'number') return hhmm;
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + (m || 0);
}

/** 450 -> "07:30" zum Speichern und für Eingabefelder (Werte über 24 h gehören zum Folgetag) */
export function hhmm(min) {
  let m = Math.round(min);
  m = ((m % DAY) + DAY) % DAY;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

// Anzeige: 'h24' (17:30) oder 'h12' (5:30 PM), kommt aus den Einstellungen
let timeFormat = 'h24';
export function setTimeFormat(f) { timeFormat = f === 'h12' ? 'h12' : 'h24'; }
export function getTimeFormat() { return timeFormat; }

/** Uhrzeit zum Anzeigen, aus Minuten oder "HH:MM": "17:30" bzw. "5:30 PM" */
export function fmt(t) {
  const s = hhmm(toMin(t));
  if (timeFormat === 'h24') return s;
  const h = Number(s.slice(0, 2));
  return `${h % 12 || 12}${s.slice(2)} ${h < 12 ? 'AM' : 'PM'}`;
}

/** Kurzform für Achsen: "18:00" bzw. "6 PM" */
export function fmtAxis(min) {
  return fmt(min).replace(/:00 /, ' ');
}

/** Uhrzeit eines Zeitstempels */
export function fmtClock(ts) {
  const d = new Date(ts);
  return fmt(d.getHours() * 60 + d.getMinutes());
}

/** Dauer schön formatieren: 90 -> "1:30 Std", 45 -> "45 Min" */
export function fmtDur(min) {
  min = Math.round(min);
  if (min < 60) return `${min} Min`;
  const h = Math.floor(min / 60), m = min % 60;
  if (!m) return `${h} Std`;
  return `${h}:${pad(m)} Std`;
}

/** Date -> "2026-12-15" (lokale Zeit) */
export function iso(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** "2026-12-15" -> Date (lokal, 00:00) */
export function parseIso(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(isoStr, n) {
  const d = parseIso(isoStr);
  d.setDate(d.getDate() + n);
  return iso(d);
}

/** Der Tag wechselt erst um 4 Uhr: Wer nach Mitternacht von der Spätschicht kommt, ist noch im alten Tag. */
export const DAY_START = 4 * 60;

/** Der laufende Tag (oder der Tag eines Zeitstempels) */
let pretend = null;
export const clock = () => pretend ?? Date.now();
/** `fn` so ausführen, als wäre es gerade `ts` (für die auf Vorrat gezeichnete Ansicht) */
export function asOf(ts, fn) {
  pretend = ts;
  try { return fn(); } finally { pretend = null; }
}

export function today(ts = clock()) {
  const d = new Date(ts);
  if (d.getHours() * 60 < DAY_START) d.setDate(d.getDate() - 1);
  return iso(d);
}

/** Minuten seit Mitternacht des laufenden Tages: um 00:30 also 1470, passend zu Blöcken über Mitternacht */
export function nowMin() {
  const d = new Date(clock());
  const m = d.getHours() * 60 + d.getMinutes();
  return m < DAY_START ? m + DAY : m;
}

/** Wochentag 0 = Montag … 6 = Sonntag */
export function weekdayIdx(isoStr) {
  return (parseIso(isoStr).getDay() + 6) % 7;
}

/** "Di 15." */
export function fmtDay(isoStr) { return `${WEEKDAYS[weekdayIdx(isoStr)]} ${parseIso(isoStr).getDate()}.`; }

/** Montag der Woche, in der das Datum liegt */
export function weekStart(isoStr) {
  return addDays(isoStr, -weekdayIdx(isoStr));
}

export function weekDates(startIso) {
  return Array.from({ length: 7 }, (_, i) => addDays(startIso, i));
}

/** ISO-Kalenderwoche */
export function isoWeek(isoStr) {
  const d = parseIso(isoStr);
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const firstThursday = new Date(d.getFullYear(), 0, 4);
  return 1 + Math.round(((d - firstThursday) / 864e5 - 3 + ((firstThursday.getDay() + 6) % 7)) / 7);
}

export function diffDays(a, b) {
  return Math.round((parseIso(b) - parseIso(a)) / 864e5);
}

/** "2026-12-24" -> "24.12.2026" */
export function fmtDateNum(isoStr) { return isoStr.split('-').reverse().join('.'); }

/**
 * Getipptes Datum in deutscher Reihenfolge lesen: "24.12.2026", "24.12.26", "24.12." oder "24122026".
 * Ohne Jahr ist das nächste Mal gemeint. Gibt "2026-12-24" zurück, oder null.
 */
export function parseDate(text, from = today()) {
  const s = String(text).trim();
  const m = /^(\d{1,2})[.\-/ ]+(\d{1,2})(?:[.\-/ ]+(\d{4}|\d{2})?)?$/.exec(s) || /^(\d{2})(\d{2})(\d{4}|\d{2})?$/.exec(s);
  if (!m) return null;
  const make = (y) => {
    const d = new Date(y, m[2] - 1, m[1]);
    return d.getMonth() === m[2] - 1 && d.getDate() === Number(m[1]) ? iso(d) : null;
  };
  if (m[3]) return make(Number(m[3]) + (m[3].length === 2 ? 2000 : 0));
  const y = parseIso(from).getFullYear(), d = make(y);
  return d && d >= from ? d : make(y + 1) || d;
}

/** "Di, 15. Dez" */
export function fmtDateShort(isoStr) {
  const d = parseIso(isoStr);
  return `${WEEKDAYS[weekdayIdx(isoStr)]}, ${d.getDate()}. ${MONTHS[d.getMonth()].slice(0, 3)}`;
}

/** "Dienstag, 15. Dezember" */
export function fmtDateLong(isoStr) {
  const d = parseIso(isoStr);
  return `${WEEKDAYS_LONG[weekdayIdx(isoStr)]}, ${d.getDate()}. ${MONTHS[d.getMonth()]}`;
}

export function fmtRange(startIso) {
  const a = parseIso(startIso), b = parseIso(addDays(startIso, 6));
  if (a.getMonth() === b.getMonth()) return `${a.getDate()}.–${b.getDate()}. ${MONTHS[b.getMonth()]}`;
  return `${a.getDate()}. ${MONTHS[a.getMonth()].slice(0, 3)} – ${b.getDate()}. ${MONTHS[b.getMonth()].slice(0, 3)}`;
}

/** RFC3339 mit lokalem Offset für Google Calendar */
export function toRfc3339(isoStr, min) {
  const d = parseIso(isoStr);
  d.setMinutes(d.getMinutes() + Math.round(min));
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  const oa = Math.abs(off);
  return `${iso(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:00${sign}${pad(Math.floor(oa / 60))}:${pad(oa % 60)}`;
}

export function uid() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}
