// Prüft, dass sw.js alle Dateien der App kennt, VERSION zum Inhalt passt und die Schutzregel in index.html
// (Content-Security-Policy) zum eingebetteten Skript.
// Nach jeder Änderung einmal mit --write aufrufen: node tests/version.test.mjs --write
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (f) => fs.readFileSync(new URL(f, root));
const write = process.argv.includes('--write');
const lf = (f) => read(f).toString().replaceAll('\r\n', '\n');
let sw = read('sw.js').toString();

// Prüfsumme des kleinen Skripts in index.html: Nur genau dieses darf laufen
const inline = [...lf('index.html').matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
assert.equal(inline.length, 1, 'genau ein eingebettetes Skript');
const sum = `'sha256-${crypto.createHash('sha256').update(inline[0]).digest('base64')}'`;
if (write) fs.writeFileSync(new URL('index.html', root), read('index.html').toString().replace(/'sha256-[^']*'/, sum));
assert.ok(lf('index.html').includes(sum), 'Prüfsumme in index.html ist veraltet: node tests/version.test.mjs --write');

const listed = [...sw.match(/const FILES = \[([\s\S]*?)\];/)[1].matchAll(/'\.\/([^']*)'/g)].map((m) => m[1]).filter(Boolean).sort();
const onDisk = ['css', 'js', 'icons', 'flowers'].flatMap((d) => fs.readdirSync(new URL(d, root), { recursive: true }).map((f) => `${d}/${f.replaceAll('\\', '/')}`))
  .filter((f) => /\.\w+$/.test(f)).concat('index.html', 'datenschutz.html', 'manifest.webmanifest', 'config.js').sort();
assert.deepEqual(listed, onDisk, 'FILES in sw.js passt nicht zu den Dateien');

// Zeilenenden zählen nicht (Windows und GitHub speichern sie verschieden)
const hash = crypto.createHash('sha256');
for (const f of listed) hash.update(f).update(f.endsWith('.png') ? read(f) : lf(f));
const version = `rhythmus-${hash.digest('hex').slice(0, 8)}`;
if (write) {
  sw = sw.replace(/const VERSION = '[^']*'/, `const VERSION = '${version}'`);
  fs.writeFileSync(new URL('sw.js', root), sw);
}
// Nach dem Zusammenführen zweier Zweige (z. B. main in beta) dürfen keine Konfliktreste stehen bleiben
for (const f of ['sw.js', 'index.html', 'manifest.webmanifest', ...listed.filter((x) => /\.(js|css|html)$/.test(x))]) {
  const text = fs.readFileSync(new URL(f, root), 'utf8');
  assert.ok(!/^(<{7}|>{7}|={7})( |$)/m.test(text), `${f}: Konfliktreste vom Zusammenführen`);
}
assert.equal(sw.match(/const VERSION = '([^']*)'/)[1], version, 'VERSION in sw.js ist veraltet: node tests/version.test.mjs --write');

console.log('✓ Version und Dateiliste:', version);
