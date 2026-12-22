// Stille Anmeldung bei einem nachgespielten Google. node tests/browser/anmeldung.mjs
import { serve, chrome, sleep, ROOT, SHOTS } from './browser.mjs';
const srv = await serve(ROOT); const C = await chrome();
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? '✓' : '✗ FEHLER', m); };
const H = `const $=s=>document.querySelector(s); const S=await import('/js/store.js'),G=await import('/js/google.js'); const w=ms=>new Promise(r=>setTimeout(r,ms));`;
try {
  for (const [w, h, mob] of [[412, 915, true], [1920, 1080, false]]) {
    console.log('---', w);
    const p = await C.page(w, h, mob);
    if (mob) await p.S('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Linux; Android 16; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Mobile Safari/537.36' });
    const g = { mode: 'ok', auth: [], api: [], uploads: 0, probes: 0, drive: null };
    const sc = 'https://www.googleapis.com/auth/drive.appdata https://www.googleapis.com/auth/calendar.app.created';
    const onEvent = async (d) => {
      const { requestId, request } = d; const u = new URL(request.url); const head = [{ name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Access-Control-Allow-Headers', value: '*' }, { name: 'Access-Control-Allow-Methods', value: '*' }];
      const reply = (code, body = '', extra = []) => p.S('Fetch.fulfillRequest', { requestId, responseCode: code, responseHeaders: [...head, ...extra], body: Buffer.from(body).toString('base64') });
      if (u.hostname === 'accounts.google.com' && u.pathname.startsWith('/gsi')) { g.probes++; return g.mode === 'offline' ? p.S('Fetch.failRequest', { requestId, errorReason: 'InternetDisconnected' }) : reply(200, '/* */'); }
      if (u.hostname === 'accounts.google.com') {
        const q = u.searchParams; g.auth.push(Object.fromEntries(q));
        const out = new URLSearchParams(g.mode === 'deny' ? { error: 'interaction_required', state: q.get('state') } : { state: q.get('state'), access_token: `tok${g.auth.length}`, token_type: 'Bearer', expires_in: '3599', scope: g.scope });
        return reply(302, '', [{ name: 'Location', value: `${q.get('redirect_uri')}#${out}` }]);
      }
      if (request.method === 'OPTIONS') return reply(204);
      g.api.push(`${request.method} ${u.pathname}`);
      const json = (o) => reply(200, JSON.stringify(o), [{ name: 'Content-Type', value: 'application/json' }]);
      if (u.pathname.endsWith('/about')) return json({ user: { emailAddress: 'test@example.com' } });
      if (u.pathname.startsWith('/upload')) { g.uploads++; return json({ id: 'f1' }); }
      if (u.pathname === '/drive/v3/files') return json({ files: g.uploads ? [{ id: 'f1' }] : [] });
      return json({ items: [] });
    };
    p.onFetch = onEvent;
    await p.S('Fetch.enable', { patterns: [{ urlPattern: 'https://accounts.google.com/*' }, { urlPattern: 'https://www.googleapis.com/*' }] });
    p.listen(onEvent);
    await p.S('Page.addScriptToEvaluateOnNewDocument', { source: `addEventListener('securitypolicyviolation',e=>{const a=JSON.parse(localStorage.__v||'[]');a.push(e.blockedURI);localStorage.__v=JSON.stringify(a)});` });
    const state = () => p.ev(H + `return {hash:location.hash,y:Math.round(scrollY),tok:G.hasToken(),badge:$('.sync-badge')?.className,toast:$('#toast')?.textContent||'',failed:G.silentFailed(),len:history.length,app:!!$('#view').firstElementChild}`);

    await p.go(srv.url); await sleep(1200);
    g.scope = await p.ev(`return (await import('/config.js')).GOOGLE_SCOPES`); if (!g.scope) g.scope = sc;
    ok(g.auth.length === 0 && g.probes === 0, 'nie verbunden: kein Kontakt zu Google');

    // verbunden, aber abgelaufen: beim Öffnen von selbst erneuert
    await p.ev(H + `S.setSettings({autoCalendar:false}); for(let i=0;i<14;i++) S.put('tasks','x'+i,{id:'x'+i,title:'Aufgabe '+i,dur:30,important:false,done:false,createdAt:i}); localStorage.setItem('rhythmus.googleLinked','1'); location.hash='#/aufgaben'; await w(300);`);
    const l0 = (await state()).len; await p.S('Page.reload'); await sleep(2500);
    let r = await state(); console.log(JSON.stringify(r), g.auth.length, g.api.join(', '));
    ok(g.auth.length === 1 && g.auth[0].prompt === 'none' && !g.auth[0].login_hint, 'genau eine stille Anfrage');
    ok(r.tok && r.hash === '#/aufgaben' && /ok/.test(r.badge) && !r.toast && r.len === l0, 'angemeldet, gleiche Seite, keine Meldung, kein Eintrag im Zurück-Verlauf');
    ok(g.uploads >= 1, 'gleich danach abgeglichen');
    await p.S('Page.reload'); await sleep(1500); ok(g.auth.length === 1, 'mit gültiger Anmeldung kein weiterer Sprung');

    // beim Zurückkehren: Scrollstand bleibt, Konto wird mitgegeben
    const expire = `const k='rhythmus.token',t=JSON.parse(localStorage.getItem(k)); t.exp=Date.now()-1000; localStorage.setItem(k,JSON.stringify(t)); dispatchEvent(new StorageEvent('storage',{key:k}));`;
    const back = `localStorage.setItem('rhythmus.frameWait',String(Date.now()+9e6)); Object.defineProperty(document,'visibilityState',{get:()=>'hidden',configurable:true}); document.dispatchEvent(new Event('visibilitychange')); setTimeout(()=>{ delete document.visibilityState; }, 700);`; // App verlassen
    await p.ev(expire + `window.scrollTo(0,220); await new Promise(r=>setTimeout(r,100)); ${back}`); await sleep(2500);
    r = await state(); console.log(JSON.stringify(r)); ok(g.auth.length === 2 && g.auth[1].login_hint === 'test@example.com' && r.tok && r.hash === '#/aufgaben' && (r.y === 220 || !mob), 'App verlassen: erneuert, zurück an gleicher Stelle Stelle');

    // nie mitten in einer Eingabe
    await p.ev(expire + `document.querySelector('.quick-add [name=title]').focus(); ${back}`); await sleep(900); ok(g.auth.length === 2, 'beim Tippen: bleibt');
    await p.ev(`document.activeElement.blur(); document.querySelector('[data-act=edit]').click(); await new Promise(r=>setTimeout(r,300)); ${back}`); await sleep(900); ok(g.auth.length === 2, 'mit offenem Fenster: bleibt');
    await p.ev(`document.querySelector('dialog [data-act=__close]').click(); await new Promise(r=>setTimeout(r,400)); document.querySelector('#fab').click(); await new Promise(r=>setTimeout(r,200)); ${back}`); await sleep(900); ok(g.auth.length === 2, 'mit offenem Plus-Menü: bleibt');
    await p.ev(`document.querySelector('#fab-menu').hidePopover();`);

    // Google nicht erreichbar: App bleibt stehen
    g.mode = 'offline'; await p.ev(back); await sleep(900); r = await state(); ok(g.auth.length === 2 && r.app && !r.failed, 'Google nicht erreichbar: App bleibt einfach stehen');

    // Absage: kein Kreislauf, Knopf geht weiter
    g.mode = 'deny'; await p.ev(back); await sleep(2500); r = await state(); console.log(JSON.stringify(r));
    ok(g.auth.length === 3 && r.app && !r.tok && r.failed && !r.toast && /stale/.test(r.badge), 'Absage: zurück in der App, ohne Meldung, Wolke orange');
    await p.S('Page.reload'); await sleep(1500); ok(g.auth.length === 3, 'kein Kreislauf');
    r = await p.ev(H + `location.hash='#/einstellungen'; await w(400); const c=[...document.querySelectorAll('.card')].find(x=>/Google \\(Sync/.test(x.textContent)); c.scrollIntoView(); return c.textContent.replace(/\\s+/g,' ').trim()`); console.log(r); ok(/jede Woche, hilft die Anleitung/.test(r) && /Automatisch angemeldet bleiben/.test(r), 'Einstellungen erklären es');
    await p.shot(`${SHOTS}anmeldung-${w}.png`);
    if (mob) { g.mode = 'ok'; await p.ev(`document.querySelector('[data-act=connect]').click();`).catch(() => {}); await sleep(2500); r = await state(); console.log(JSON.stringify(r), JSON.stringify(g.auth[3])); ok(g.auth.length === 4 && !g.auth[3].prompt && r.tok && !r.failed && /verbunden/.test(r.toast), 'ein Tipp verbindet wieder'); }

    // ausgeschaltet
    const n = g.auth.length; g.mode = 'ok'; await p.ev(H + `localStorage.removeItem('rhythmus.silentTry'); localStorage.removeItem('rhythmus.frameWait'); location.hash='#/einstellungen'; await w(400); document.querySelector('[data-act=autoLogin]').click(); await w(200); const t=JSON.parse(localStorage.getItem('rhythmus.token')||'{}'); t.exp=1; localStorage.setItem('rhythmus.token',JSON.stringify(t));`);
    await p.S('Page.reload'); await sleep(1500); ok(g.auth.length === n, 'ausgeschaltet: kein Sprung');
    const v = await p.ev(`return localStorage.__v||''`); ok(!v, `Schutzregel: ${v || 'nichts blockiert'}`);
    const errs = p.errors.filter((e) => !/needsLogin/.test(e)); ok(!errs.length, 'Konsole ohne Fehler'); if (errs.length) console.log(errs); await p.shut();
  }
} catch (e) { bad++; console.error(e); } finally { console.log(bad ? `\n${bad} FEHLER` : '\nalles ok'); await C.close(); srv.close(); setTimeout(() => process.exit(bad ? 1 : 0), 1800); }
