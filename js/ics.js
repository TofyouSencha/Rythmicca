// Kalenderdatei (.ics) als Ausweichweg – lässt sich in jeden Kalender importieren.
import { parseIso, pad } from './time.js';
import { calendarBlocks } from './logic.js';

function stamp(dateIso, min) {
  const d = parseIso(dateIso);
  d.setMinutes(d.getMinutes() + Math.round(min));
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`;
}

function escTxt(s) { return String(s || '').replace(/[\\;,]/g, (c) => '\\' + c).replace(/\r?\n/g, '\\n'); }

export function planToIcs(plan) {
  const now = stamp(new Date().toISOString().slice(0, 10), 0);
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Rhythmicca//DE', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Rhythmicca'];
  for (const blk of calendarBlocks(plan)) {
    lines.push('BEGIN:VEVENT',
      `UID:${blk.id.replace(/-bed$/, '')}-${plan.weekStart}@rhythmus`,
      `DTSTAMP:${now}`,
      `DTSTART:${stamp(blk.date, blk.start)}`,
      `DTEND:${stamp(blk.date, blk.end)}`,
      `SUMMARY:${escTxt(`${blk.emoji ? blk.emoji + ' ' : ''}${blk.title}`)}`,
      blk.sub || blk.note ? `DESCRIPTION:${escTxt(blk.sub || blk.note)}` : 'DESCRIPTION:Rhythmicca');
    if (blk.remind != null) {
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escTxt(blk.title)}`, `TRIGGER:-PT${blk.remind}M`, 'END:VALARM');
    }
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n');
}

/** Zeilen dürfen höchstens 75 Byte lang sein, der Rest rückt eingerückt in die nächste */
function fold(line) {
  const size = (s) => new TextEncoder().encode(s).length;
  let out = '', n = 0;
  for (const ch of line) {
    if (n + size(ch) > 74) { out += '\r\n '; n = 1; }
    out += ch; n += size(ch);
  }
  return out;
}

export function download(name, text, type = 'text/calendar') {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
