// Prüft, dass sw.js alle Dateien der App kennt und VERSION zum Inhalt passt.
// Nach jeder Änderung einmal mit --write aufrufen: node tests/version.test.mjs --write
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (f) => fs.readFileSync(new URL(f, root));
let sw = read('sw.js').toString();

const listed = [...sw.match(/const FILES = \[([\s\S]*?)\];/)[1].matchAll(/'\.\/([^']*)'/g)].map((m) => m[1]).filter(Boolean).sort();
const onDisk = ['css', 'js', 'icons'].flatMap((d) => fs.readdirSync(new URL(d, root), { recursive: true }).map((f) => `${d}/${f.replaceAll('\\', '/')}`))
  .filter((f) => /\.\w+$/.test(f)).concat('index.html', 'manifest.webmanifest', 'config.js').sort();
assert.deepEqual(listed, onDisk, 'FILES in sw.js passt nicht zu den Dateien');

// Zeilenenden zählen nicht (Windows und GitHub speichern sie verschieden)
const hash = crypto.createHash('sha256');
for (const f of listed) hash.update(f).update(f.endsWith('.png') ? read(f) : read(f).toString().replaceAll('\r\n', '\n'));
const version = `rhythmus-${hash.digest('hex').slice(0, 8)}`;
if (process.argv.includes('--write')) {
  sw = sw.replace(/const VERSION = '[^']*'/, `const VERSION = '${version}'`);
  fs.writeFileSync(new URL('sw.js', root), sw);
}
assert.equal(sw.match(/const VERSION = '([^']*)'/)[1], version, 'VERSION in sw.js ist veraltet: node tests/version.test.mjs --write');

console.log('✓ Version und Dateiliste:', version);
