// „Was gut lief“: höchstens drei Highlights, die wichtigsten zuerst ausgewählt. node tests/highlights.test.mjs
import assert from 'node:assert/strict';
import { highlights } from '../js/highlights.js';

const habit = (name, emoji, planned, done, o = {}) => ({ rt: { name, emoji }, planned, done, mini: 0, fe: { good: 0, ok: 0, bad: 0 }, feN: 0, ...o });
const week = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'];
const base = (o = {}) => ({ rStats: [], consistency: null, upto: week, days: Object.fromEntries(week.map((d) => [d, {}])), tasksDone: [], away: {}, ...o });

// KW 51 wie im Rückblick: viel Kleines, aber nur drei Dinge zählen
const kw51 = base({
  rStats: [
    habit('Sport', '🏃', 3, 1, { mini: 1 }),
    habit('Kupfer', '🔶', 5, 2, { mini: 1, fe: { good: 2, ok: 0, bad: 0 }, feN: 2 }),
    habit('Lesen', '📖', 5, 1, { mini: 1 }),
    habit('Essen', '🍽', 1, 1),
  ],
  consistency: { v: 0, src: 'tatsächlich' },
  days: { ...Object.fromEntries(week.map((d) => [d, {}])), '2026-12-16': { mood: 4 }, '2026-12-17': { mood: 4 } },
});
assert.deepEqual(highlights(kw51), [
  'Du hast 5 Gewohnheiten umgesetzt. Jede einzelne zählt.',
  'Deine Schlafenszeit war sehr konstant (± 0 Min).',
  'Gute Tage: Mi und Do.',
]);

// Nie mehr als drei, nie doppelt dieselbe Art
const many = { ...kw51, tasksDone: [{ important: true }, { important: true }, {}], away: { vacation: 2 } };
const h = highlights(many);
assert.equal(h.length, 3);
assert.ok(h.some((t) => /3 Aufgaben erledigt, davon 2 wichtige/.test(t)), 'zwei wichtige Aufgaben schlagen die Gewohnheiten');

// Alles Geplante geschafft: das steht immer dabei
const all = base({ rStats: [habit('Sport', '🏃', 3, 3), habit('Lesen', '📖', 4, 4)], tasksDone: [{}, {}, {}, {}, {}] });
assert.equal(highlights(all)[0], 'Du hast alle 7 geplanten Gewohnheiten umgesetzt. Stark!');

// Ruhige Woche: was es gibt, wird gezeigt, und nichts erfunden
assert.deepEqual(highlights(base()), []);
assert.deepEqual(highlights(base({ rStats: [habit('Lesen', '📖', 5, 0, { mini: 2 })] })), ['📖 2× die Mini-Version von Lesen gemacht – genau dafür ist sie da.']);

// Im Monat gibt es keine „guten Tage“, und schwankender Schlaf ist kein Highlight
const month = highlights({ ...kw51, consistency: { v: 75, src: 'tatsächlich' } }, { week: false });
assert.ok(!month.some((t) => /Gute Tage|Schlafenszeit/.test(t)), month.join(' | '));
assert.equal(month.length, 3);

// Einzelne Gewohnheiten am Ziel werden zusammengefasst
assert.ok(highlights(base({ rStats: [habit('Sport', '🏃', 3, 3), habit('Lesen', '📖', 4, 1)] })).includes('🏃 Sport: alles Geplante geschafft.'));

console.log('✓ Highlights: alle Prüfungen bestanden');

// Positiv bleiben: nie nennen, was geplant war und nicht geschafft wurde
for (const t of highlights(many).concat(highlights(kw51))) assert.ok(!/geplant waren|von \d+\)/.test(t), t);
