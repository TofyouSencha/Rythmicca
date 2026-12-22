// Was in den Google Kalender kommt. node tests/browser/kalender-auswahl.mjs
import { serve, chrome, sleep, SEED, ROOT, SHOTS } from './browser.mjs';
const srv = await serve(ROOT); const C = await chrome(); const OUT = SHOTS;
let bad = 0; const ok = (c, m, x = '') => { if (!c) bad++; console.log(c ? '✓' : '✗ FEHLER', m, c ? '' : JSON.stringify(x)); };
const clock = `{const RD=Date; const t0=performance.now(); const base=new RD(2026,11,16,9,0).getTime(); Date=class extends RD{constructor(...a){a.length?super(...a):super(Date.now())} static now(){return base+performance.now()-t0}};}`;
const H = `const S=await import('/js/store.js'),L=await import('/js/logic.js'),T=await import('/js/time.js'); const w=ms=>new Promise(r=>setTimeout(r,ms)); const $=s=>document.querySelector(s), dlg=()=>document.querySelector('dialog[open]'); const shut=async()=>{dlg()?.querySelector('[data-act=__close]').click(); await w(350)};`;
const run = async ([w, h, mob, theme]) => {
  const t = (s) => `${w}: ${s}`, p = await C.page(w, h, mob); const cal = new Map(); const calls = { del: 0, put: 0, post: 0 };
  p.listen(async ({ requestId, request }) => { const u = new URL(request.url), m = request.method; const HD = [['Access-Control-Allow-Origin', '*'], ['Access-Control-Allow-Headers', '*'], ['Access-Control-Allow-Methods', '*'], ['Content-Type', 'application/json']].map(([name, value]) => ({ name, value }));
    const re = (o, c = 200) => p.S('Fetch.fulfillRequest', { requestId, responseCode: c, responseHeaders: HD, body: Buffer.from(c === 204 ? '' : JSON.stringify(o)).toString('base64') });
    if (m === 'OPTIONS') return re({}, 204);
    const ev = u.pathname.match(/\/events(?:\/([^/]+))?$/);
    if (ev && m === 'GET') { const wk = (u.searchParams.get('privateExtendedProperty') || '').split('=')[1]; return re({ items: [...cal.values()].filter((e) => e.extendedProperties.private.week === wk) }); }
    if (ev && m === 'POST') { const e = JSON.parse(request.postData); cal.set(e.id, e); calls.post++; return re(e); }
    if (ev && m === 'PUT') { const e = JSON.parse(request.postData); cal.set(ev[1], { ...e, id: ev[1] }); calls.put++; return re(e); }
    if (ev && m === 'DELETE') { cal.delete(ev[1]); calls.del++; return re({}, 204); }
    if (u.pathname.includes('/calendars')) return re({ id: 'cal' });
    return re({ id: 'f', files: [], items: [] }); });
  await p.S('Page.addScriptToEvaluateOnNewDocument', { source: clock }); await p.go(srv.url); await sleep(700); await p.S('Fetch.enable', { patterns: [{ urlPattern: 'https://*' }] });
  await p.ev(SEED.replaceAll('__N__', '1').replaceAll('__M__', '4') + `S.setSettings({theme:'${theme}',autoCalendar:true,calendarId:'cal'}); L.generatePlan(T.weekStart(T.today())); localStorage.setItem('rhythmus.googleLinked','1'); localStorage.setItem('rhythmus.token',JSON.stringify({access:'x',exp:Date.now()+9e8}));`); await p.S('Page.reload'); await sleep(900);
  const until = async (f, ms = 24000) => { for (let i = 0; i < ms / 150; i++) { if (f()) return true; await sleep(150); } return false; };
  const names = () => [...cal.values()].map((e) => e.summary).join('|');
  ok(await until(() => /Anfahrt/.test(names()) && /Sport/.test(names())), t(`anfangs alles im Kalender (${cal.size} Einträge)`), names()); const calm = async () => { for (let n = -1, i = 0; i < 40; i++) { const k = calls.del + calls.put + calls.post; if (k === n) return; n = k; await sleep(900); } }; await calm(); const n0 = cal.size, d0 = calls.del;
  // Einstellungen
  await p.ev(H + `location.hash='#/einstellungen'; await w(400); const k=[...document.querySelectorAll('.fold-card')].find(x=>/Google Kalender/.test(x.querySelector('h2').textContent)); k.open=true; const e=k.querySelector('[data-keep=cal-routine]'); e.open=true; k.scrollIntoView(); await w(200)`); await p.shot(`${OUT}k-${w}-a.png`);
  let r = await p.ev(H + `const q=s=>document.querySelector(s); for (const n of ['commute','prep','shower','winddown','bedtime','taskRest','shift']) { q('[data-act=exp][name='+n+']').click(); await w(60); } q('[data-act=exp][name=routine]').click(); await w(100); const d=q('[data-keep=cal-routine]'); const open=d.open; const sp=[...d.querySelectorAll('label')].find(x=>/Sport/.test(x.textContent)).querySelector('input'); sp.click(); await w(150); return [open,q('[data-keep=cal-routine] summary').textContent.replace(/\\s+/g,' '),S.list('routines').map(x=>[x.name,x.cal??null]),document.documentElement.scrollWidth-innerWidth]`);
  ok(r[0] && /1 von 3/.test(r[1]) && r[3] <= 0, t(`Arten aus, nur Sport an: „${r[1]}“`), r);
  await p.ev(`document.querySelector('[data-keep=cal-routine]').scrollIntoView({block:'center'})`); await p.shot(`${OUT}k-${w}-b.png`);
  ok(await until(() => !/Anfahrt|Heimweg|Duschen|Abschalten|Schlafen|Lesen|Hobby|schicht/.test(names()) && /Sport/.test(names())), t('im Kalender nur noch Sport und Wichtiges'), names()); await calm(); console.log('  ', n0, '→', cal.size, names());
  ok(calls.del - d0 === n0 - cal.size, t('gezielt entfernt, Rest unberührt'), calls);
  // Wieder an
  await p.ev(`document.querySelector('[data-act=exp][name=shift]').click()`); ok(await until(() => /schicht/.test(names())), t('wieder angewählt: kommt zurück'), names());
  // Block antippen
  await p.ev(`location.hash='#/woche'`); await sleep(500);
  const tap = (f) => p.ev(H + `const ws=T.weekStart(T.today()); const b=L.getPlan(ws).blocks.find(b=>(${f})&&b.date>T.today()); const e=[...document.querySelectorAll('#view [data-act=block]')].find(x=>x.dataset.id===b.id); e.closest('details')?.setAttribute('open',''); e.click(); await w(400); const c=dlg()?.querySelector('.cal-foot'); return c&&[c.innerText.replace(/\\s+/g,' ').trim(),c.querySelector('input').checked]`);
  r = await tap(`b.kind==='commute'`); ok(/Wege zur Arbeit im Google Kalender/.test(r?.[0]) && r[1] === false, t('Anfahrt antippen: Schalter da'), r); await p.ev(H + `dlg().querySelector('.cal-foot input').click(); await w(100); await shut()`); ok(await until(() => /Anfahrt/.test(names())), t('dort angeschaltet: kommt in den Kalender'), names());
  r = await tap(`b.kind==='routine'&&/Sport/.test(b.title)`); ok(/Sport im Google Kalender/.test(r?.[0]) && r[1], t('Gewohnheit antippen: Schalter da'), r); await p.shot(`${OUT}k-${w}-c.png`); r = await p.ev(H + `const v=JSON.stringify(L.getPlan(T.weekStart(T.today())).blocks); dlg().querySelector('.cal-foot input').click(); await w(100); await shut(); return v===JSON.stringify(L.getPlan(T.weekStart(T.today())).blocks)`); ok(r, t('Plan bleibt dabei unverändert')); ok(await until(() => !/Sport/.test(names())), t('Sport verschwindet'), names());
  // Aufgaben
  r = await p.ev(H + `location.hash='#/aufgaben'; await w(400); document.querySelector('[data-act=edit]').click(); await w(400); const f=dlg().querySelector('form'), x=()=>[f.elements.important.checked,f.elements.cal.checked]; const a=x(); f.elements.important.click(); const b=x(); f.elements.important.click(); f.elements.cal.click(); const c=x(); f.elements.important.click(); const d=x(); return [a,b,c,d]`);
  ok(r[0][0] === r[0][1] && r[1][0] === r[1][1], t('Aufgabe: Schalter folgt „Wichtig“'), r); await p.shot(`${OUT}k-${w}-d.png`); await p.ev(H + `await shut()`);
  r = await p.ev(H + `document.querySelector('#fab').click(); await w(200); document.querySelector('#fab-menu [data-val=task]').click(); await w(400); let f=dlg().querySelector('form'); f.elements.title.value='Müll'; const z=f.elements.cal.checked; f.elements.cal.click(); f.requestSubmit(); await w(400); return [z,S.list('tasks').find(x=>x.title==='Müll').cal]`); ok(r[0] === false && r[1] === true, t('neue Aufgabe: Ausnahme merkt sie sich'), r); ok(await until(() => /Müll/.test(names())), t('und steht im Kalender'), names());
  // Termin und Gewohnheit
  r = await p.ev(H + `document.querySelector('#fab').click(); await w(200); document.querySelector('#fab-menu [data-val=event]').click(); await w(400); let f=dlg().querySelector('form'); f.elements.title.value='Kino'; f.elements.cal.click(); f.requestSubmit(); await w(400); const e=S.list('events').find(x=>x.title==='Kino').cal; location.hash='#/gewohnheiten'; await w(400); document.querySelector('[data-act=edit]').click(); await w(400); f=dlg().querySelector('form'); const v=f.elements.cal.checked; f.elements.cal.click(); f.requestSubmit(); await w(400); return [e,v]`); await sleep(5000); await calm(); ok(r[0] === false && !/Kino/.test(names()), t('Termin nur in Rhythmicca'), [r, names()]);
  ok(!p.errors.length, t('Konsole ohne Fehler'), p.errors); await p.shut(); };
try { await Promise.all([run([412, 915, true, 'dark']), run([1920, 1080, false, 'light'])]);
  const p = await C.page(412, 915, true); await p.go(srv.url); await sleep(700); const r = await p.ev(H + `document.querySelector('#fab').click(); await w(200); document.querySelector('#fab-menu [data-val=task]').click(); await w(400); return !!dlg().querySelector('[name=cal]')`); ok(!r, 'ohne Google: kein zusätzlicher Schalter in den Fenstern', r);
} catch (e) { bad++; console.error(e); } finally { console.log(bad ? `${bad} FEHLER` : 'alles ok'); await C.close(); srv.close(); setTimeout(() => process.exit(bad ? 1 : 0), 1000); }
