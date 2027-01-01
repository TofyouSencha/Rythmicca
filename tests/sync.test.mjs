// Abgleich mit Google Drive bei schlechtem Netz und beim Kontowechsel. node tests/sync.test.mjs
import assert from 'node:assert/strict';

// Nachgespielt: Google Drive mit zwei Konten. Alle Wartezeiten laufen 50-mal so schnell.
const mem = {}, real = setTimeout, FAST = 50;
globalThis.setTimeout = (f, ms = 0, ...a) => real(f, ms / FAST, ...a);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Auf ein Ergebnis warten statt auf eine feste Zeit, damit ein beschäftigter Computer nichts verfälscht (höchstens 2 Sekunden)
const until = async (f) => { for (let i = 0; i < 200 && !f(); i++) await wait(10 * FAST); };
AbortSignal.timeout = (ms) => { const c = new AbortController(); setTimeout(() => c.abort(new DOMException('zu langsam', 'TimeoutError')), ms); return c.signal; };
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
globalThis.window = globalThis; globalThis.dispatchEvent ||= () => {};
globalThis.location = { origin: 'https://a.example', pathname: '/', search: '', hash: '' };
globalThis.history = { replaceState() {} };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true, userAgent: 'x' }, configurable: true });

const drive = { A: {}, B: {} };
let acct = 'A', net = 'ok', slow = 0;
const answer = (o, status = 200) => new Response(status === 204 ? null : JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
globalThis.fetch = async (u, o = {}) => {
  const url = String(u), files = drive[acct];
  if (net === 'weg') throw new TypeError('Failed to fetch');
  if (net === 'hängt') return new Promise((_, no) => { o.signal?.addEventListener('abort', () => no(o.signal.reason)); });
  if (url.includes('/about')) return answer({ user: { emailAddress: 'ich@example.com' } });
  if (url.includes('/files?spaces')) return answer({ files: Object.keys(files).map((id) => ({ id })) });
  if (url.includes('uploadType=multipart')) { files[`datei${acct}`] = JSON.parse(o.body.split('\r\n').find((x) => x.startsWith('{"settings') || x.startsWith('{"shifts') || (x.startsWith('{') && x.includes('"routines"')))); return answer({ id: `datei${acct}` }); }
  const id = url.match(/files\/(\w+)/)?.[1];
  if (!files[id]) return answer({}, 404);
  if ((o.method || 'GET') === 'GET') return answer(files[id]);
  await wait(slow);
  files[id] = JSON.parse(o.body);
  return answer({});
};

const S = await import('../js/store.js'), G = await import('../js/google.js'), { GOOGLE_SCOPES } = await import('../config.js');
S.subscribe((r) => { if (!['sync', 'meta'].includes(r)) G.scheduleSync(); });
const login = () => {
  mem['rhythmus.oauthState'] = JSON.stringify({ state: 's', back: '#/heute' });
  location.hash = `#${new URLSearchParams({ access_token: acct, expires_in: '3600', scope: GOOGLE_SCOPES, state: 's' })}`;
  assert.equal(G.handleRedirect().ok, true);
};
const DAY = '2026-12-20', write = (note) => S.put('days', DAY, { note }), online = () => drive[acct][`datei${acct}`]?.days?.[DAY]?.note;

// Normal: Änderung kommt nach kurzer Zeit an, danach steht nichts mehr aus
login();
write('eins'); assert.equal(G.syncPending(), true);
await until(() => online() === 'eins' && !G.syncPending()); assert.equal(online(), 'eins'); assert.equal(G.syncPending(), false);

// Während des Hochladens weitergeschrieben: folgt von selbst
slow = 5000; write('zwei'); await wait(3500); write('drei');
await wait(6000); assert.equal(G.syncPending(), true, 'der Rest steht noch aus');
await until(() => online() === 'drei' && !G.syncPending()); slow = 0; assert.equal(online(), 'drei'); assert.equal(G.syncPending(), false);

// Kein Netz: bleibt vorgemerkt, damit der Minutentakt es erneut versucht
net = 'weg'; write('vier'); await until(() => G.getStatus().state === 'error');
assert.equal(G.getStatus().state, 'error'); assert.match(G.getStatus().message, /^Keine Verbindung/); assert.equal(G.syncPending(), true);
net = 'ok'; assert.equal(await G.syncNow(), true); assert.equal(online(), 'vier'); assert.equal(G.syncPending(), false);

// Eine Anfrage bekommt nie eine Antwort: Nach dem Zeitlimit geht es weiter
net = 'hängt'; const stuck = G.syncNow(); await wait(500); net = 'ok'; write('fünf');
assert.equal(await stuck, false); assert.match(G.getStatus().message, /antwortet gerade nicht/); assert.equal(G.syncPending(), true);
await G.syncNow(); assert.equal(online(), 'fünf');

// Datei in Drive gelöscht: wird neu angelegt
delete drive.A.dateiA; assert.equal(await G.syncNow(), true); assert.equal(online(), 'fünf');

// Anderes Konto ohne Neuladen: eigene Datei, und die des ersten Kontos bleibt, wie sie war
G.disconnect(); assert.equal(G.syncPending(), false);
acct = 'B'; login(); assert.equal(await G.syncNow(), true, G.getStatus().message); assert.equal(online(), 'fünf');
write('sechs'); await until(() => online() === 'sechs'); assert.equal(online(), 'sechs'); assert.equal(drive.A.dateiA.days[DAY].note, 'fünf');

// Wechsel mitten im Abgleich: Der Stand des anderen Kontos wird nicht ungesehen überschrieben
drive.A.dateiA.days['2026-12-01'] = { date: '2026-12-01', note: 'nur in A', _u: 1 };
const running = G.syncNow(); G.disconnect(); acct = 'A'; login(); await running; await G.syncNow();
assert.equal(drive.A.dateiA.days['2026-12-01'].note, 'nur in A');

console.log('✓ Abgleich: schlechtes Netz, langsames Hochladen, Kontowechsel');
process.exit(0);
