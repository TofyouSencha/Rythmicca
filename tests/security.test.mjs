// Schutz vor fremdem Code: node tests/security.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (f) => fs.readFileSync(new URL(f, root), 'utf8');
const html = read('index.html');
// Datenschutzseite: reiner Text, kein Skript, eigene strenge Schutzregel, von der App aus verlinkt
{
  const d = read('datenschutz.html');
  assert.match(d, /http-equiv="Content-Security-Policy" content="default-src 'none';/);
  assert.ok(!/<script|<iframe|<form|\son\w+=/i.test(d), 'Datenschutzseite enthält kein Skript');
  assert.ok(!/@/.test(d.replace(/@media/g, '')), 'keine E-Mail-Adresse auf der öffentlichen Seite');
  assert.match(read('js/views/settings.js'), /href="datenschutz\.html"/);
}
const js = fs.readdirSync(new URL('js', root), { recursive: true }).filter((f) => f.endsWith('.js')).map((f) => [f, read(`js/${f.replaceAll('\\', '/')}`)]);

// Die Regel steht vor allem, was geladen wird
const csp = html.match(/http-equiv="Content-Security-Policy" content="([^"]*)"/)?.[1];
assert.ok(csp, 'Schutzregel fehlt');
assert.ok(html.indexOf('Content-Security-Policy') < html.search(/<(script|link)\b/));
const rule = Object.fromEntries(csp.split(';').map((r) => r.trim().split(/\s+/)).map(([k, ...v]) => [k, v]));
assert.deepEqual(rule['default-src'], ["'none'"]);
assert.ok(!/'unsafe-(inline|eval)'/.test(rule['script-src'].join(' ')), 'Skripte nur aus eigenen Dateien');

// Jede Adresse, die die App abruft, ist erlaubt (Links zum Anklicken und Seitenwechsel zählen nicht)
const LINKS = ['aistudio.google.com', 'github.com', 'accounts.google.com/o/oauth2', 'open-meteo.com', 'www.nabu.de/', 'www.planet-wissen.de/']; // die letzten beiden: Quellen der Steckbriefe
const allowed = [...rule['connect-src'], ...rule['script-src']].filter((x) => x.startsWith('https://'));
for (const [f, src] of js) {
  for (const [url] of src.matchAll(/https:\/\/[a-z][^'"` )<]*/g)) {
    if (LINKS.some((l) => url.startsWith(`https://${l}`))) continue;
    assert.ok(allowed.some((a) => url.startsWith(a)), `${f}: ${url} fehlt in der Schutzregel`);
  }
  // Solche Stellen würde die Regel blockieren
  assert.doesNotMatch(src, /\son(click|load|error|change|input|submit)\s*=\s*["']/, `${f}: Ereignis im HTML-Text`);
  assert.doesNotMatch(src, /\beval\(|new Function\(|document\.write\(/, `${f}: eval`);
}

// Nichts Geheimes im öffentlichen Ordner: Die Client-ID darf da sein, Geheimnis und Schlüssel nicht
for (const [f, src] of [...js, ['config.js', read('config.js')]]) assert.doesNotMatch(src, /GOCSPX-|AIza[\w-]{30}/, `${f}: Schlüssel im Code`);

console.log('✓ Schutz vor fremdem Code: alle Prüfungen bestanden');
