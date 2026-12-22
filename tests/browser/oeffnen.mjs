// Öffnen ohne Warten. node tests/browser/oeffnen.mjs
import { serve, chrome, sleep, SEED, ROOT, SHOTS } from './browser.mjs';
const srv = await serve(ROOT), url = srv.url.replace('localhost', '127.0.0.1'), C = await chrome(); const OUT = SHOTS;
let bad = 0; const ok = (c, m, x = '') => { if (!c) bad++; console.log(c ? '✓' : '✗ FEHLER', m, c ? '' : JSON.stringify(x)); };
const clock = (d, h, m = 0) => `{const RD=Date; const t0=performance.now(); const base=new RD(2026,11,${d},${h},${m}).getTime(); Date=class extends RD{constructor(...a){a.length?super(...a):super(Date.now())} static now(){return base+performance.now()-t0}};}`;
const CLS = `if(self===top){window.__cls=[];new PerformanceObserver(l=>{for(const e of l.getEntries())__cls.push([+e.value.toFixed(4),Math.round(e.startTime),...e.sources.slice(0,2).map(s=>s.node?.className||s.node?.id||s.node?.nodeName)])}).observe({type:'layout-shift',buffered:true});
 window.__first=null; new MutationObserver((_,o)=>{if(performance.getEntriesByName('vorrat').length&&__first===null){__first=document.querySelector('#view').textContent;} if(document.documentElement.classList.contains('booted'))o.disconnect()}).observe(document,{childList:true,subtree:true,attributes:true});}`;
const hide = `Object.defineProperty(document,'visibilityState',{get:()=>'hidden',configurable:true}); document.dispatchEvent(new Event('visibilitychange'));`;
const g = { mode: 'ok', auth: [], api: 0, lag: 400 };
const google = async (p) => { await p.S('Fetch.enable', { patterns: [{ urlPattern: 'https://*' }] }); p.listen(async ({ requestId, request, resourceType }) => {
  const u = new URL(request.url), H = [{ name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Access-Control-Allow-Headers', value: '*' }, { name: 'Access-Control-Allow-Methods', value: '*' }], J = { name: 'Content-Type', value: 'application/json' };
  const re = (c, b = '', x = []) => p.S('Fetch.fulfillRequest', { requestId, responseCode: c, responseHeaders: [...H, ...x], body: Buffer.from(b).toString('base64') });
  if (u.hostname === 'accounts.google.com' && !u.pathname.startsWith('/gsi')) { const q = u.searchParams; g.auth.push([q.get('prompt'), resourceType]); await sleep(g.lag); if (g.mode === 'stumm') return re(200, '<h1>Google</h1>', [{ name: 'X-Frame-Options', value: 'DENY' }, { name: 'Content-Type', value: 'text/html' }]);
    return re(302, '', [{ name: 'Location', value: `${q.get('redirect_uri')}#${new URLSearchParams(g.mode === 'nein' ? { state: q.get('state'), error: 'interaction_required' } : { state: q.get('state'), access_token: 'x', expires_in: 3599, scope: q.get('scope') })}` }]); }
  if (u.hostname === 'accounts.google.com') return re(200); if (request.method === 'OPTIONS') return re(204); g.api++;
  return re(200, u.pathname === '/drive/v3/files' ? '{"files":[]}' : '{"id":"f1","items":[]}', [J]); }); };
const open = async (ctx, [w, h, mob], at, hash = '#/heute', extra = '') => { const p = await C.page(w, h, mob, ctx); await google(p); await p.S('Page.addScriptToEvaluateOnNewDocument', { source: clock(...at) + CLS + extra }); await p.go(url + hash); return p; };
const norm = (s) => s.replace(/\s+/g, ' ').trim();
const run = async (size) => {
  const n = size[0], t = (s) => `${n}: ${s}`; let r;
  const a = await C.page(...size); await google(a); await a.S('Page.addScriptToEvaluateOnNewDocument', { source: clock(18, 10) }); await a.go(url); await sleep(1500);
  await a.ev(SEED.replaceAll('__N__', '1').replaceAll('__M__', '8') + `S.setSettings({autoCalendar:false}); S.setDay?.call; await new Promise(r=>setTimeout(r,300));`); await a.S('Page.reload'); await sleep(900); await a.ev(hide); await sleep(200);
  r = await a.ev(`const s=JSON.parse(localStorage.getItem('rhythmus.shot')); return [Object.keys(s.days),JSON.stringify(s).length]`); ok(r[0].join() === '2026-12-18,2026-12-19', t(`Vorrat für heute und morgen (${Math.round(r[1] / 1024)} KB)`), r);
  await a.go(url + 'datenschutz.html');
  const setTok = (exp) => a.ev(`localStorage.setItem('rhythmus.googleLinked','1'); localStorage.setItem('rhythmus.token', JSON.stringify({access:'alt',exp:${exp}})); localStorage.removeItem('rhythmus.frameWait'); localStorage.removeItem('rhythmus.silentTry')`);

  // Abgelaufen, Google antwortet
  await setTok(1); g.mode = 'ok'; g.auth.length = 0; g.api = 0;
  let p = await open(a.ctx, size, [18, 10, 0]); await p.ev(`window.__bleibt=1`); await sleep(250);
  r = await p.ev(`return [!!document.querySelector('#view h1'),document.documentElement.className]`); ok(r[0] && /booted/.test(r[1]), t('App steht, während Google noch gar nicht geantwortet hat'), r);
  await sleep(1600); r = await p.ev(`const G=await import('/js/google.js'); const [real]=[document.querySelector('#view').textContent]; return {bleibt:window.__bleibt,tok:G.hasToken(),rahmen:document.querySelectorAll('iframe').length,badge:document.querySelector('.sync-badge')?.className,hash:location.hash,vorrat:performance.getEntriesByName('vorrat').length,first:window.__first,real,cls:window.__cls,len:history.length}`);
  ok(r.bleibt === 1 && r.tok && !r.rahmen && /ok/.test(r.badge) && r.hash === '#/heute', t('Anmeldung im Rahmen erneuert, Seite nie verlassen'), { ...r, first: 0, real: 0 }); ok(g.auth.length === 1 && g.auth[0][0] === 'none' && g.api > 0, t('eine stille Anfrage, danach abgeglichen'), g);
  ok(r.vorrat === 1 && norm(r.first).slice(0, 60) === norm(r.real).slice(0, 60), t('Vorrat zeigt dasselbe wie danach die App'), [norm(r.first || '').slice(0, 120), norm(r.real).slice(0, 120)]);
  const shift = r.cls.reduce((s, x) => s + x[0], 0); ok(shift < 0.02, t(`nichts springt (${shift.toFixed(3)})`), r.cls); ok(!p.errors.length, t('Konsole ohne Fehler'), p.errors); await p.shut();

  // Am nächsten Morgen: gleich der neue Tag
  await setTok('Date.now()*2'); p = await open(a.ctx, size, [19, 8, 40]); await sleep(900); r = await p.ev(`return [performance.getEntriesByName('vorrat').length,window.__first,document.querySelector('#view').innerText,window.__cls.reduce((s,x)=>s+x[0],0),window.__cls]`);
  ok(r[0] === 1 && /19\. Dezember/.test(r[1]) && /19\. Dezember/.test(r[2]), t('morgens sofort der neue Tag'), [r[0], norm(r[1] || '').slice(0, 80)]); ok(r[3] < 0.1, t(`Übergang am Morgen ruhig (${r[3].toFixed(3)})`), r[4]); await p.shut();
  // Zwei Tage später: kein falscher Tag, nur der Rahmen
  p = await open(a.ctx, size, [21, 9, 0]); await sleep(700); r = await p.ev(`return [performance.getEntriesByName('vorrat').length,document.querySelector('#view').innerText.slice(0,40)]`); ok(r[0] === 0 && /21\. Dezember/.test(r[1]), t('nach längerer Pause nie ein alter Tag'), r); await p.shut();
  // Andere Seite direkt
  p = await open(a.ctx, size, [18, 10, 0], '#/woche'); await sleep(600); r = await p.ev(`return [performance.getEntriesByName('vorrat').length,document.querySelector('#view').dataset.view]`); ok(r[0] === 0 && r[1] === 'woche', t('Verknüpfung „Woche“ öffnet die Woche'), r); await p.shut();

  // Google sagt nein: App bleibt, Wolke orange, kein zweiter Versuch; beim Verlassen der alte Weg
  await setTok(1); g.mode = 'nein'; g.auth.length = 0; p = await open(a.ctx, size, [18, 10, 0]); await sleep(1500);
  r = await p.ev(`const G=await import('/js/google.js'); return [G.hasToken(),G.frameBlocked(),document.querySelector('.sync-badge')?.className,document.querySelector('#toast')?.textContent||'',!!document.querySelector('#view h1')]`); ok(!r[0] && r[1] && /stale/.test(r[2]) && !r[3] && r[4], t('Absage: App läuft weiter, ohne Meldung'), r);
  g.mode = 'ok'; await p.ev(hide); await sleep(2200); r = await p.ev(`const G=await import('/js/google.js'); return [G.hasToken(),location.hash,!!document.querySelector('#view h1')]`); ok(g.auth.length === 2 && r[0] && r[1] === '#/heute' && r[2], t('beim Verlassen klappt dann der andere Weg'), [g.auth, r]); ok(!p.errors.length, t('Konsole ohne Fehler'), p.errors); await p.shut();

  // Rahmen: startet keine zweite App
  p = await C.page(...size, a.ctx); await p.go(url + 'datenschutz.html'); await p.S('Page.setBypassCSP', { enabled: true }); await p.go(url + 'datenschutz.html'); r = await p.ev(`const m=new Promise(r=>addEventListener('message',e=>r(e.data),{once:true})); const f=document.createElement('iframe'); f.src='./#x=1'; document.body.append(f); const d=await Promise.race([m,new Promise(r=>setTimeout(()=>r('nichts'),2000))]); await new Promise(r=>setTimeout(r,500)); return [d,!!f.contentDocument.querySelector('#view'),f.contentDocument.scripts.length]`); ok(r[0]?.rhythmusLogin === '#x=1' && !r[1], t('im Rahmen startet keine zweite App'), r); await p.shut();
  // Direkt aus dem Speicher, ohne Service Worker zu wecken
  p = await open(a.ctx, size, [18, 10, 0]); await sleep(2200); r = await p.ev(`const n=performance.getEntriesByType('navigation')[0]; location.hash='#/einstellungen'; await new Promise(r=>setTimeout(r,400)); return [n.workerMatchedSourceType||n.workerMatchedRouterSource||'?',n.workerFinalSourceType||'?',document.body.innerText.match(/v1\\.\\d+[^\\n]*/)?.[0]]`); console.log(n, 'Quelle', JSON.stringify(r)); ok(/öffnet in 0,\d\d s/.test(r[2]), t('Startzeit steht in der Fußzeile'), r); await p.shot(`${OUT}start32-${n}.png`); await p.shut();
};
try { await run([412, 915, true]); await run([1920, 1080, false]);
  const p = await C.page(412, 915, true); await p.go(srv.url); await sleep(900); ok(await p.ev(`return !document.querySelector('iframe')&&!!document.querySelector('#view h1')`), 'allererster Start, nie verbunden: kein Rahmen');
} catch (e) { bad++; console.error(e); } finally { console.log(bad ? `${bad} FEHLER` : 'alles ok'); await C.close(); srv.close(); setTimeout(() => process.exit(bad ? 1 : 0), 1500); }
