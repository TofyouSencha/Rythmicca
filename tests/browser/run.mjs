// Startet alle Browserprüfungen (oder nur die genannten): node tests/browser/run.mjs [name …]
// Mehrere laufen gleichzeitig. Was scheitert, bekommt allein einen zweiten Versuch, damit ein langsamer Rechner
// keinen Fehlalarm auslöst. Bilder zum Nachsehen: siehe BILDER in browser.mjs.
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import { fileURLToPath } from 'node:url';
const DIR = fileURLToPath(new URL('./', import.meta.url)), only = process.argv.slice(2);
const names = fs.readdirSync(DIR).filter((f) => f.endsWith('.mjs') && !['run.mjs', 'browser.mjs'].includes(f)).map((f) => f.slice(0, -4)).filter((n) => !only.length || only.includes(n));
if (only.length > names.length) { console.error('Nicht gefunden:', only.filter((n) => !names.includes(n)).join(', ')); process.exit(1); }
const run = (name) => new Promise((done) => {
  const t0 = Date.now(), p = spawn(process.execPath, [`${DIR}${name}.mjs`]); let out = '';
  p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
  const timer = setTimeout(() => { out += '\nZeit abgelaufen'; p.kill(); }, 240_000);
  p.on('close', (code) => { clearTimeout(timer); done({ ok: code === 0 && !out.includes('✗'), out, checks: (out.match(/✓/g) || []).length, s: Math.round((Date.now() - t0) / 1000) }); });
});
const line = (name, r, note = '') => console.log(`${r.ok ? '✓' : '✗'} ${name}${r.checks ? ` · ${r.checks} Prüfungen` : ''} · ${r.s} s${note}`);
const queue = [...names], again = [];
const lanes = Math.min(names.length, Number(process.env.SPUREN) || Math.max(2, Math.min(4, Math.floor(os.cpus().length / 3))));
await Promise.all(Array.from({ length: lanes }, async () => {
  while (queue.length) { const n = queue.shift(), r = await run(n); if (r.ok) line(n, r); else again.push([n, r]); }
}));
let failed = 0;
for (const [n, first] of again) {
  const r = await run(n); line(n, r, r.ok ? ' (erst beim zweiten Versuch)' : '');
  console.log((r.ok ? first : r).out.split('\n').filter((l) => !r.ok || /✗|###/.test(l)).join('\n'));
  if (!r.ok) failed++;
  // Auf GitHub gleich oben beim Ergebnis anzeigen, woran es lag
  const why = (r.ok ? first : r).out.split('\n').filter((l, i, all) => /✗|Error|abgelaufen|^###/.test(l) || /^###/.test(all[i - 1] || '')).slice(0, 8).join('%0A').slice(0, 1500);
  if (process.env.GITHUB_ACTIONS) console.log(`::${r.ok ? 'warning' : 'error'} title=${n}::${why || 'Abgebrochen'}`);
}
console.log(failed ? `\n${failed} von ${names.length} Browserprüfungen fehlgeschlagen` : `\nAlle ${names.length} Browserprüfungen bestanden`);
process.exit(failed ? 1 : 0);
