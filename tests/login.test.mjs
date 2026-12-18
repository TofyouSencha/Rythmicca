// Anmeldung bei Google still erneuern. node tests/login.test.mjs
import assert from 'node:assert/strict';

const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
globalThis.window = globalThis; globalThis.dispatchEvent ||= () => {};
let went = null, hash = '#/aufgaben', online = true, up = true;
globalThis.location = { origin: 'https://a.example', pathname: '/app/', search: '', get hash() { return hash; }, replace: (u) => { went = new URL(u); }, assign: (u) => { went = new URL(u); } };
globalThis.history = { replaceState: (_, __, u) => { hash = u.slice(u.indexOf('#')); } };
Object.defineProperty(globalThis, 'navigator', { value: { get onLine() { return online; } }, configurable: true });
globalThis.fetch = async () => { if (!up) throw new TypeError('offline'); return { ok: true }; };
const RealNow = Date.now; let skip = 0; Date.now = () => RealNow() + skip;

const G = await import('../js/google.js'), { GOOGLE_SCOPES } = await import('../config.js');
const yes = () => true;
const answer = (o) => { const st = JSON.parse(mem['rhythmus.oauthState']).state; hash = `#${new URLSearchParams({ state: st, ...o })}`; return G.handleRedirect(); };
const token = (o = {}) => answer({ access_token: 'abc', expires_in: '3600', scope: GOOGLE_SCOPES, ...o });

assert.equal(await G.renewSilently(yes), false, 'nie verbunden: nie von selbst zu Google');
mem['rhythmus.googleLinked'] = '1'; mem['rhythmus.googleAccount'] = 'ich@example.com';
online = false; assert.equal(await G.renewSilently(yes), false, 'offline'); online = true;
up = false; assert.equal(await G.renewSilently(yes), false, 'Google nicht erreichbar'); assert.equal(G.silentFailed(), false, 'zählt nicht als Versuch'); up = true;
assert.equal(await G.renewSilently(() => false), false, 'gerade beschäftigt');
let asked = 0; assert.equal(await G.renewSilently(() => !asked++), false, 'während der Prüfung getippt'); assert.equal(went, null);

assert.equal(await G.renewSilently(yes, () => ({ y: 300, week: '2026-12-21' })), true);
assert.deepEqual([went.searchParams.get('prompt'), went.searchParams.get('login_hint'), went.searchParams.get('response_type')], ['none', 'ich@example.com', 'token']);
assert.equal(await G.renewSilently(yes), false, 'kein zweiter Sprung, solange der erste offen ist');
assert.deepEqual(token(), { ok: true, silent: true, context: { y: 300, week: '2026-12-21' } });
assert.equal(hash, '#/aufgaben', 'zurück auf derselben Seite, der Schlüssel steht nicht mehr in der Adresse');
assert.ok(G.hasToken()); assert.equal(G.silentFailed(), false); assert.equal(mem['rhythmus.googleAccount'], 'ich@example.com');
assert.equal(G.renewDue(), false, 'frisch angemeldet');
skip += 51 * 60_000; assert.ok(G.hasToken()); assert.equal(G.renewDue(), true, 'kurz vor dem Ablauf schon beim Öffnen');

// Absage: kein Kreislauf, nach 12 Stunden ein neuer Versuch, ein Tipp auf den Knopf hebt die Sperre auf
skip += 3600_000; went = null; assert.equal(await G.renewSilently(yes), true);
assert.equal(answer({ error: 'interaction_required' }).silent, true); assert.equal(G.hasToken(), false); assert.ok(G.silentFailed());
went = null; assert.equal(await G.renewSilently(yes), false); assert.equal(went, null);
skip += 13 * 3600_000; assert.equal(G.renewDue(), true);
assert.equal(await G.renewSilently(yes), true); assert.ok(G.silentFailed()); // kommt nie zurück
assert.equal(token({ scope: 'x' }).ok, false, 'fehlende Berechtigung gilt nicht als angemeldet'); assert.equal(G.hasToken(), false);

// Fremde oder alte Antworten gelten nicht
hash = '#access_token=boese&expires_in=3600&state=x'; assert.equal(G.handleRedirect().ok, false); assert.equal(G.hasToken(), false);

// Abschaltbar, und Trennen räumt alles weg
skip += 13 * 3600_000; G.setAutoLogin(false); assert.equal(await G.renewSilently(yes), false); G.setAutoLogin(true); assert.equal(G.renewDue(), true);
G.scheduleSync(); assert.equal(G.syncPending(), true, 'Änderung wartet auf die Anmeldung');
G.disconnect(); assert.equal(G.renewDue(), false); assert.deepEqual(Object.keys(mem).filter((k) => /google|silent|token/i.test(k)), []);

// Die App wartet beim Öffnen nie auf Google: Vor dem ersten Zeichnen geht nichts ins Netz, und die Seite wird nur
// verlassen, wenn sie nicht zu sehen ist
{
  const fs = await import('node:fs');
  const app = fs.readFileSync(new URL('../js/app.js', import.meta.url), 'utf8'), html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.equal(app.match(/renewSilently\(/g).length, 1); assert.match(app, /renewSilently\(\(\) => document\.visibilityState === 'hidden'/);
  assert.ok(app.indexOf('\nrender();') < app.indexOf('autoSync(); }, 300)'), 'erst zeichnen, dann abgleichen');
  assert.doesNotMatch(app, /^(if \()?await /m, 'nichts hält den Start auf');
  assert.doesNotMatch(html, /opacity|visibility/, 'index.html versteckt die App nicht');
}

// Im unsichtbaren Rahmen: Nur Googles Antwort auf die eigene Frage zählt, eine Absage gilt 12 Stunden
{
  const frames = []; let hear = null;
  globalThis.document = { createElement: () => ({ contentWindow: {}, remove() { this.gone = true; } }), body: { append: (f) => frames.push(f) } };
  globalThis.addEventListener = (n, f) => { if (n === 'message') hear = f; }; globalThis.removeEventListener = () => { hear = null; };
  assert.equal(await G.renewInFrame(), false, 'nicht verbunden'); assert.equal(frames.length, 0);
  mem['rhythmus.googleLinked'] = '1'; went = null;
  const say = (f, o, from = {}) => hear?.({ source: f.contentWindow, origin: location.origin, data: { rhythmusLogin: `#${new URLSearchParams({ state: new URL(f.src).searchParams.get('state'), ...o })}` }, ...from });
  const good = { access_token: 'neu', expires_in: '3600', scope: GOOGLE_SCOPES };
  let p = G.renewInFrame(); assert.equal(G.renewInFrame(), p, 'nur ein Rahmen zugleich');
  say(frames[0], good, { origin: 'https://boese.example' }); say(frames[0], good, { source: {} }); say(frames[0], { ...good, state: 'fremd' }); assert.equal(G.hasToken(), false, 'Fremdes gilt nicht');
  say(frames[0], good); assert.equal(await p, true); assert.ok(G.hasToken() && frames[0].gone && !went); assert.equal(G.frameBlocked(), false);
  assert.equal(await G.renewInFrame(), false, 'noch frisch'); skip += 3600_000;
  p = G.renewInFrame(); say(frames[1], { error: 'interaction_required' }); assert.equal(await p, false); assert.ok(G.frameBlocked() && frames[1].gone);
  assert.equal(await G.renewInFrame(), false); assert.equal(frames.length, 2, 'kein neuer Versuch'); assert.equal(G.renewDue(), true, 'der Weg beim Verlassen bleibt');
  skip += 13 * 3600_000; assert.equal(G.frameBlocked(), false); p = G.renewInFrame(); say(frames[2], good); assert.equal(await p, true);
}

console.log('✓ Stille Anmeldung: alle Prüfungen bestanden');
