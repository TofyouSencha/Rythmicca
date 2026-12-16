// Kalenderdatei (.ics) als Ausweichweg – lässt sich in jeden Kalender importieren.
import { parseIso, pad } from './time.js';
import { getState } from './store.js';

function stamp(dateIso, min) {
  const d = parseIso(dateIso);
  d.setMinutes(d.getMinutes() + Math.round(min));
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`;
}

function escTxt(s) { return String(s || '').replace(/[\\;,]/g, (c) => '\\' + c).replace(/\n/g, '\\n'); }

export function planToIcs(plan) {
  const ex = getState().settings.export;
  const now = stamp(new Date().toISOString().slice(0, 10), 0);
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Rhythmicca//DE', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Rhythmicca'];
  for (const b of plan.blocks) {
    let blk = b;
    if (b.kind === 'sleep') {
      if (!ex.bedtime) continue;
      blk = { ...b, title: 'Schlafenszeit', emoji: '🌙', end: b.start + 15, kind: 'bedtime' };
    } else if (!ex[b.kind]) continue;
    lines.push('BEGIN:VEVENT',
      `UID:${blk.id}-${plan.weekStart}@rhythmus`,
      `DTSTAMP:${now}`,
      `DTSTART:${stamp(blk.date, blk.start)}`,
      `DTEND:${stamp(blk.date, blk.end)}`,
      `SUMMARY:${escTxt(`${blk.emoji ? blk.emoji + ' ' : ''}${blk.title}`)}`,
      blk.sub || blk.note ? `DESCRIPTION:${escTxt(blk.sub || blk.note)}` : 'DESCRIPTION:Rhythmicca');
    if (blk.kind === 'routine' || blk.kind === 'task' || blk.kind === 'winddown' || blk.kind === 'event') {
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escTxt(blk.title)}`,
        `TRIGGER:-PT${blk.kind === 'winddown' ? 0 : blk.kind === 'event' ? (blk.buffer || 0) + 15 : 10}M`, 'END:VALARM');
    }
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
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
