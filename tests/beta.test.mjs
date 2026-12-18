// Die Beta (Ordner /beta/) darf die echten Daten nie berühren: eigene Speicherplätze, eigener Offline-Speicher,
// kein Google. Ausführen: node tests/beta.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = new URL('../', import.meta.url);
const read = (f) => fs.readFileSync(new URL(f, root), 'utf8');

// Hauptversion
const env = await import('../js/env.js');
assert.equal(env.BETA, false);
assert.equal(env.PREFIX, 'rhythmus.');

// Dieselbe Datei im Ordner beta/ erkennt die Beta
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rhy-'));
fs.mkdirSync(path.join(dir, 'beta', 'js'), { recursive: true });
fs.copyFileSync(new URL('js/env.js', root), path.join(dir, 'beta', 'js', 'env.js'));
const beta = await import(pathToFileURL(path.join(dir, 'beta', 'js', 'env.js')).href);
assert.equal(beta.BETA, true);
assert.equal(beta.PREFIX, 'rhythmicca-beta.');
fs.rmSync(dir, { recursive: true, force: true });

// Kein Speicherplatz am Präfix vorbei (außer der Kopierquelle in env.js und dem Schnellstart-Merker pro Tab)
const files = fs.readdirSync(new URL('js/', root), { recursive: true }).filter((f) => f.endsWith('.js')).map((f) => `js/${f.replaceAll('\\', '/')}`);
for (const f of files) {
  if (f === 'js/env.js') continue;
  const hits = read(f).match(/['"`]rhythmus\.(?!quickStart)\w+/g);
  assert.ok(!hits, `${f} benutzt ${hits} statt PREFIX aus env.js`);
}

// Google ist in der Beta aus
assert.match(read('js/google.js'), /isConfigured\(\) \{ return !!GOOGLE_CLIENT_ID && !BETA; \}/);

// Offline-Speicher: getrennte Namen, und jede Fassung räumt nur ihre eigenen alten Speicher auf
const sw = read('sw.js');
assert.match(sw, /const CACHE = \(BETA \? 'beta-' : ''\) \+ VERSION;/);
assert.ok(!/caches\.open\(VERSION\)/.test(sw), 'sw.js öffnet den Speicher über CACHE');
assert.match(sw, /k\.startsWith\(own\) && k !== CACHE/);
const own = (c) => c.slice(0, c.lastIndexOf('-') + 1);
assert.ok(!'beta-rhythmus-1234'.startsWith(own('rhythmus-abcd')), 'Hauptversion lässt den Beta-Speicher in Ruhe');
assert.ok(!'rhythmus-1234'.startsWith(own('beta-rhythmus-abcd')), 'Beta lässt den Speicher der Hauptversion in Ruhe');

// Beim ersten Öffnen liest die Beta ihre eigene Kopie, nie die echten Daten
const html = read('index.html');
assert.match(html, /\/beta\\\/\(index\\\.html\)\?\$\/\.test\(location\.pathname\) \? 'rhythmicca-beta\.v1' : 'rhythmus\.v1'/);
console.log('✓ Beta getrennt von der Hauptversion');
