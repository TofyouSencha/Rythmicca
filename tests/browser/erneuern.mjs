// Die Google-Anmeldung hält von selbst: vor dem Ablauf, nach dem Wegwischen, nach einem Update. node tests/browser/erneuern.mjs
import { serve, chrome, sleep, ROOT, SHOTS } from './browser.mjs';
const srv = await serve(ROOT); const C = await chrome();
let bad = 0; const ok = (c, m, x = '') => { if (!c) bad++; console.log(c ? '✓' : '✗ FEHLER', m, c ? '' : JSON.stringify(x)); };
// Der Minutentakt läuft hier jede halbe Sekunde; `localStorage.__zu` = Seite startet verdeckt
const fast = `{const si=setInterval; window.setInterval=(f,ms,...a)=>si(f,ms===60000?500:ms,...a); let v=localStorage.__zu?'hidden':'visible'; Object.defineProperty(document,'visibilityState',{get:()=>v,configurable:true}); window.__see=(x)=>{v=x;document.dispatchEvent(new Event('visibilitychange'))};
  if(top===window){window.__farben=[]; si(()=>{const c=document.querySelector('.sync-badge')?.className.split(' ')[1]; if(c&&window.__farben.at(-1)!==c)window.__farben.push(c)},20);}}`;
try {
  const p = await C.page(412, 915, true), g = { mode: 'ok', auth: 0 };
  const scope = (await import('../../config.js')).GOOGLE_SCOPES;
  const onEvent = async ({ requestId, request }) => {
    const u = new URL(request.url), head = [{ name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Access-Control-Allow-Headers', value: '*' }, { name: 'Access-Control-Allow-Methods', value: '*' }];
    const reply = (code, body = '', extra = []) => p.S('Fetch.fulfillRequest', { requestId, responseCode: code, responseHeaders: [...head, ...extra], body: Buffer.from(body).toString('base64') }).catch(() => {});
    if (u.hostname === 'accounts.google.com') {
      if (u.pathname.startsWith('/gsi')) return reply(200, '/* */');
      g.auth++; if (g.mode === 'still') return null; // gar keine Antwort
      const q = u.searchParams, out = new URLSearchParams({ state: q.get('state'), ...(g.mode === 'deny' ? { error: 'interaction_required' } : { access_token: `tok${g.auth}`, expires_in: '3599', scope }) });
      return reply(302, '', [{ name: 'Location', value: `${q.get('redirect_uri')}#${out}` }]);
    }
    if (request.method === 'OPTIONS') return reply(204);
    return reply(200, JSON.stringify(u.pathname.endsWith('/about') ? { user: { emailAddress: 'test@example.com' } } : { files: [], items: [], id: 'f1' }), [{ name: 'Content-Type', value: 'application/json' }]);
  };
  p.onFetch = onEvent; p.listen(onEvent);
  await p.S('Fetch.enable', { patterns: [{ urlPattern: 'https://accounts.google.com/*' }, { urlPattern: 'https://www.googleapis.com/*' }] });
  await p.S('Page.addScriptToEvaluateOnNewDocument', { source: fast });
  const state = () => p.ev(`const G=await import('/js/google.js'); const k=x=>localStorage.getItem('rhythmus.'+x); return {tok:G.hasToken(),linked:G.isLinked(),rest:Math.round((JSON.parse(k('token')||'{}').exp-Date.now())/60000),wait:k('frameWait'),farben:window.__farben.join(),frames:document.querySelectorAll('iframe').length}`);
  const token = (min) => `localStorage.setItem('rhythmus.googleLinked','1'); localStorage.removeItem('rhythmus.frameWait'); localStorage.setItem('rhythmus.token',JSON.stringify({access:'alt',exp:Date.now()+${min}*60000}));`;
  await p.go(srv.url); await sleep(900); let r;

  await p.ev(token(20) + `dispatchEvent(new StorageEvent('storage',{key:'rhythmus.token'})); const S=await import('/js/store.js'); S.setSettings({autoCalendar:false});`); await sleep(200); await p.S('Page.reload'); await sleep(1300);
  r = await state(); ok(g.auth === 0 && r.tok, 'noch 20 Minuten gültig: keine Anfrage', r);
  await p.ev(token(5) + `window.__farben.length=0; dispatchEvent(new StorageEvent('storage',{key:'rhythmus.token'}))`); await sleep(1800);
  r = await state(); ok(g.auth === 1 && r.rest > 50 && !/stale/.test(r.farben), 'offen gelassen: vor dem Ablauf von selbst erneuert, Wolke nie orange', r);

  // Anfrage läuft, da wird die App weggewischt
  g.mode = 'still'; await p.ev(token(-5) + `dispatchEvent(new StorageEvent('storage',{key:'rhythmus.token'}))`); await sleep(900);
  r = await state(); ok(g.auth === 2 && r.frames === 1 && !r.tok && !/stale/.test(r.farben), 'Anfrage läuft', r);
  await p.ev(`window.__see('hidden')`); await sleep(300); r = await state(); ok(r.frames === 0 && !r.wait, 'weggewischt: abgebrochen, keine Sperre', r);
  g.mode = 'ok'; await p.ev(`window.__see('visible')`); await sleep(1200); r = await state(); ok(g.auth === 3 && r.tok && r.rest > 50, 'zurück in der App: sofort wieder angemeldet', r);

  // Update: Die App startet im Hintergrund neu, während die Anmeldung schon abgelaufen ist
  await p.ev(token(-5) + `localStorage.__zu='1'`); await p.S('Page.reload'); await sleep(1500);
  r = await state(); ok(g.auth === 3 && r.linked && !r.wait, 'Neustart im Hintergrund: verbunden geblieben, noch keine Anfrage', r);
  await p.ev(`delete localStorage.__zu; window.__see('visible')`); await sleep(1200); r = await state(); ok(g.auth === 4 && r.tok, 'beim Öffnen von selbst erneuert, ohne Tippen', r);
  r = await p.ev(`location.hash='#/einstellungen'; await new Promise(r=>setTimeout(r,500)); const c=[...document.querySelectorAll('.card')].find(x=>/Google \\(Sync/.test(x.textContent)); c.open=true; c.scrollIntoView(); return c.textContent.replace(/\\s+/g,' ')`); ok(/Von selbst erneuert: heute, \d/.test(r), 'Einstellungen zeigen es an', r);
  await sleep(200); await p.shot(`${SHOTS}er-ok.png`);

  // Google lehnt ab: Grund steht da, kein Kreislauf
  g.mode = 'deny'; await p.ev(token(-5) + `dispatchEvent(new StorageEvent('storage',{key:'rhythmus.token'}))`); await sleep(2600);
  r = await state(); ok(g.auth === 5 && !r.tok && r.wait && /stale$/.test(r.farben), 'Absage: eine Anfrage, dann der Knopf', r);
  r = await p.ev(`location.hash='#/heute'; await new Promise(r=>setTimeout(r,300)); location.hash='#/einstellungen'; await new Promise(r=>setTimeout(r,500)); const c=[...document.querySelectorAll('.card')].find(x=>/Google \\(Sync/.test(x.textContent)); c.scrollIntoView(); return c.textContent.replace(/\\s+/g,' ')`); ok(/abgelehnt: heute, .*interaction_required/.test(r), 'Einstellungen nennen Googles Grund', r);
  await sleep(200); await p.shot(`${SHOTS}er-nein.png`);
  const errs = p.errors.filter((e) => !/needsLogin/.test(e)); ok(!errs.length, 'Konsole ohne Fehler', errs); await p.shut();
} catch (e) { bad++; console.error(e); } finally { console.log(bad ? `\n${bad} FEHLER` : '\nalles ok'); await C.close(); srv.close(); setTimeout(() => process.exit(bad ? 1 : 0), 1200); }
