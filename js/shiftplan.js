// Aus dem abgeschriebenen Schichtplan werden Tage. Gemini schreibt nur ab, was im Bild steht, Kästchen für Kästchen:
//   TITLE|Jan. 2027
//   28|Mo|10:00 15:30
//   29|Di|
// Welcher Tag das ist, rechnet die App selbst aus Überschrift, Wochentagen und Reihenfolge aus.

import { addDays, diffDays, hhmm, iso, parseIso, toMin, weekStart, weekdayIdx } from './time.js';

const MONTH = [/\bjan/i, /\bfeb/i, /\b(mär|maer|mar|mrz)/i, /\bapr/i, /\b(mai|may)/i, /\bjun/i, /\bjul/i, /\baug/i, /\bsep/i, /\b(okt|oct)/i, /\bnov/i, /\b(dez|dec)/i];
const DAYS = [/^mo/i, /^(di|tu)/i, /^(mi|we)/i, /^(do|th)/i, /^fr/i, /^sa/i, /^(so|su)/i];
const FREE = /^(frei|ft|feiertag|x|[-–—]+|ruhetag|rt|off|urlaub|u|krank|k)$/i;

/** Abschrift lesen: { month, year, cells: [{ day, month, year, wd, text }] }. Was nicht steht, ist null. */
export function readLines(text) {
  const out = { month: null, year: null, cells: [] };
  for (const raw of String(text || '').split('\n')) {
    const p = raw.replace(/^[\s`*•]+|[\s`*]+$/g, '').replace(/^\|/, '').split('|').map((x) => x.trim());
    if (/^title$/i.test(p[0]) && p[1]) {
      const m = MONTH.findIndex((r) => r.test(p[1])), num = p[1].match(/\b(0?[1-9]|1[0-2])[./](20\d\d)\b/);
      out.month = m >= 0 ? m + 1 : num ? Number(num[1]) : null;
      out.year = Number(p[1].match(/\b20\d\d\b/)?.[0]) || null;
      continue;
    }
    const d = p.length > 1 && p[0].match(/^(\d{1,2})(?:\.\s*(\d{1,2})(?:\.\s*(\d{4}|\d{2})?)?|\.)?$/);
    if (!d || d[1] < 1 || d[1] > 31) continue;
    const w = DAYS.findIndex((r) => r.test(p[1]));
    out.cells.push({ day: Number(d[1]), month: d[2] >= 1 && d[2] <= 12 ? Number(d[2]) : null, year: d[3] ? Number(d[3]) % 100 + 2000 : null, wd: w < 0 ? null : w, text: p.slice(2).join(' ').trim() });
  }
  return out;
}

/**
 * Jedem Kästchen sein Datum geben. Springt die Tageszahl zurück, beginnt der nächste Monat. Für den ersten Monat werden
 * alle infrage kommenden durchprobiert: Es gewinnt der, zu dem Wochentage und Überschrift passen, sonst der nächste an heute.
 */
export function dateCells({ month, year, cells }, todayIso) {
  if (!cells.length) return [];
  let step = 0;
  const steps = cells.map((c, i) => (i && c.day < cells[i - 1].day ? ++step : step));
  // Die Überschrift gehört meist zu dem Monat, von dem am meisten zu sehen ist. Oben stehen aber oft noch Tage des
  // Vormonats, und wenn nur sie ankommen, ist der Monat darüber erst der nächste.
  const main = Array.from({ length: step + 1 }, (_, k) => steps.filter((s) => s === k).length).reduce((best, n, k, all) => (n > all[best] ? k : best), 0);
  const heads = Array.from({ length: step + (cells[cells.length - 1].day > 21 ? 2 : 1) }, (_, j) => j);
  const now = parseIso(todayIso), at = (k) => new Date(now.getFullYear(), now.getMonth() + k, 1);
  let best = null;
  for (let k = -14; k <= 14; k++) {
    let score = 0;
    const dates = cells.map((c, i) => {
      const m = at(k + steps[i]), d = new Date(m.getFullYear(), m.getMonth(), c.day);
      if (d.getMonth() !== m.getMonth()) { score -= 50; return null; }
      if (c.wd != null) score += (d.getDay() + 6) % 7 === c.wd ? 3 : -3;
      if (c.month) score += d.getMonth() + 1 === c.month ? 6 : -6;
      if (c.year) score += d.getFullYear() === c.year ? 6 : -6;
      return iso(d);
    });
    score += Math.max(...heads.map((j) => {
      const head = at(k + j), fit = (want, is) => (!want ? 0 : want === is ? 10 : -10);
      return fit(month, head.getMonth() + 1) + fit(year, head.getFullYear()) - (j === main ? 0 : 2);
    }));
    score -= Math.abs(k + main) / 10;
    if (!best || score > best.score) best = { score, dates };
  }
  // Passt der Wochentag nicht zum Datum, stimmt an der Abschrift etwas nicht
  return cells.map((c, i) => ({ date: best.dates[i], text: c.text, odd: best.dates[i] && c.wd != null && weekdayIdx(best.dates[i]) !== c.wd })).filter((c) => c.date);
}

const time = (h, m) => `${String(Number(h) % 24).padStart(2, '0')}:${m}`; // 24:00 -> 00:00

/** Inhalt eines Kästchens deuten */
export function readCell({ date, text, odd = false }) {
  const t = [...text.matchAll(/\b([01]?\d|2[0-4])(?::([0-5]\d)|\.([0-5]\d)(?!\s*(?:h|std)))\b/gi)].map((m) => time(m[1], m[2] || m[3])); // „7.50 Std“ ist eine Dauer, keine Uhrzeit
  const label = text.replace(/\b\d{1,2}[:.]\d{2}\b(\s*uhr)?/gi, '').replace(/^[\s–—\-,;/]+|[\s–—\-,;/]+$/g, '').replace(/\s+/g, ' ');
  if (t.length) {
    const start = t[0], end = t.length > 1 ? t[t.length - 1] : null;
    return { date, type: toMin(start) < 12 * 60 ? 'early' : 'late', start, end: end || hhmm((toMin(start) + 8.5 * 60) % 1440), label, unsure: !end || odd };
  }
  const name = label || text.trim(), type = /^(f|fr(ü|ue)h.*)$/i.test(name) ? 'early' : /^(s|sp(ä|ae)t.*)$/i.test(name) ? 'late' : /urlaub|^u$/i.test(name) ? 'vacation' : /krank|^k$/i.test(name) ? 'sick' : 'off';
  return { date, type, start: null, end: null, label: name, unsure: odd || (type === 'off' && !!name && !FREE.test(name)) };
}

/** Wie gut ist das Bild gelesen? Ein Plan zeigt mindestens eine Woche, und die Tage folgen aufeinander. */
export function complete(dated) {
  return new Set(dated.map((d) => d.date)).size >= 7 && dated.every((d, i) => !d.odd && (!i || diffDays(dated[i - 1].date, d.date) <= 1));
}

/**
 * Fertige Tage für die Prüfliste, der Reihe nach. Wochen am Anfang und am Ende, in denen nichts steht, sind noch
 * nicht geplant und fallen weg. Leere Tage dazwischen gelten als frei (`filled`: 'empty' = leer, 'missing' = nicht gelesen).
 */
export function planDays(dated) {
  const by = new Map();
  for (const d of dated) by.set(d.date, { date: d.date, text: [by.get(d.date)?.text, d.text].filter(Boolean).join(' '), odd: d.odd });
  const all = [...by.values()].sort((a, b) => a.date.localeCompare(b.date)), full = all.filter((d) => d.text);
  if (!full.length) return [];
  const from = weekStart(full[0].date), to = addDays(weekStart(full[full.length - 1].date), 6), days = all.filter((d) => d.date >= from && d.date <= to);
  const out = [];
  days.forEach((d, i) => {
    out.push(d.text ? readCell(d) : { date: d.date, type: 'off', start: null, end: null, label: '', filled: 'empty' });
    const next = days[i + 1]?.date;
    if (!next || diffDays(d.date, next) > 31) return; // von großen Lücken zeigt das Bild nichts
    for (let x = addDays(d.date, 1); x < next; x = addDays(x, 1)) out.push({ date: x, type: 'off', start: null, end: null, label: '', filled: 'missing' });
  });
  return out;
}
