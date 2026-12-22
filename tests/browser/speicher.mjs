// Alte Wochen liegen kompakt im Speicher und sehen nach dem Neustart genauso aus. node tests/browser/speicher.mjs
import { serve, chrome, sleep, SEED, ROOT } from './browser.mjs';
// Mit ALT=<Ordner einer älteren App-Version> öffnet diese danach dieselben Daten
const srv = await serve(ROOT), alt = process.env.ALT ? await serve(process.env.ALT) : null; const C = await chrome();
let bad = 0; const ok = (c, m, x = '') => { if (!c) bad++; console.log(c ? '✓' : '✗ FEHLER', m, c ? '' : JSON.stringify(x)?.slice(0, 700)); };
const clock = `{const RD=Date; const t0=performance.now(); const base=new RD(2026,11,18,20,0).getTime(); Date=class extends RD{constructor(...a){a.length?super(...a):super(Date.now())} static now(){return base+performance.now()-t0}};}`;
const N = 14, KEY = 'rhythmus.v1';
// Jede Woche und jeder Rückblick als Text, Woche für Woche zurück
const LOOK = `const w=ms=>new Promise(r=>setTimeout(r,ms)), W=await import('/js/views/week.js'), R=await import('/js/views/review.js'), S=await import('/js/store.js'), T=await import('/js/time.js'), out={};
  const ws=T.weekStart(T.today()); for(let i=0;i<=${N};i++){W.setWeek(T.addDays(ws,-7*i)); out['Woche -'+i]=W.render();} W.setWeek(ws);
  for(const mode of ['week','month']){R.handlers.click.mode({dataset:{val:mode}}); const n=mode==='week'?${N}:3; for(let i=0;i<=n;i++){out['Rückblick '+mode+' -'+i]=R.render(); R.handlers.click.prev();} for(let i=0;i<=n;i++) R.handlers.click.next();}
  out.plaene=JSON.stringify(Object.entries(S.getState().plans).sort()); out.sicherung=JSON.stringify(Object.entries(S.snapshot().plans).sort()); return out;`;
const diff = (a, b) => Object.keys(a).filter((k) => a[k] !== b[k]);
try {
  const p = await C.page(1920, 1080); await p.S('Page.addScriptToEvaluateOnNewDocument', { source: clock }); await p.go(srv.url); await sleep(500);
  await p.ev(SEED.replaceAll('__N__', String(N)).replaceAll('__M__', '6') + `S.setMeta({onboarded:true}); let k=0;
    for(let w=-__W__;w<=0;w++){const a=T.addDays(ws,7*w), cur=L.getPlan(ws).blocks.filter(b=>b.kind==='routine'); S.putBlocks(a,[...L.getPlan(a).blocks.filter(b=>b.kind!=='routine'),...cur.map(b=>({...b,id:b.id+'w'+(-w),date:T.addDays(b.date,7*w)}))]);
      for(const b of L.getPlan(a).blocks) if(b.kind==='routine'&&b.date<=t&&k++%3) L.setCheck(b,{done:true,feeling:'good',flower:'tulpe'}); for(let i=0;i<7;i++) L.setDay(T.addDays(a,i),{sleep:1+k%5,mood:1+i%5,energy:3,bedActual:'22:45'});}`.replaceAll('__W__', String(N)));
  await sleep(300);
  const before = await p.ev(LOOK), raw = await p.ev(`return localStorage.getItem('${KEY}')`), full = await p.ev(`const S=await import('/js/store.js'); return JSON.stringify(S.getState()).length`);
  const o = JSON.parse(raw);
  ok(Object.keys(o.archive?.weeks || {}).length === N - 1 && raw.length < full * 0.75, `${N - 1} alte Wochen kompakt gespeichert: ${Math.round(raw.length / 1024)} statt ${Math.round(full / 1024)} KB`, Object.keys(o.archive?.weeks || {}));
  await p.S('Page.reload'); await sleep(900);
  let after = await p.ev(LOOK), d = diff(before, after);
  ok(Object.keys(after).length > 2 * N && /g-blk/.test(after['Woche -9']) && !d.length, `nach dem Neustart gleich: ${Object.keys(after).length} Ansichten`, d);

  // Eine alte Woche nachträglich ändern
  const r = await p.ev(`const S=await import('/js/store.js'),L=await import('/js/logic.js'),T=await import('/js/time.js'); const a=T.addDays(T.weekStart(T.today()),-56), b=L.getPlan(a).blocks.find(x=>x.kind==='routine'); L.updateBlock(a,b.id,{start:b.start+10,end:b.end+10}); await new Promise(r=>setTimeout(r,200)); return {a,id:b.id,start:b.start+10}`);
  await p.S('Page.reload'); await sleep(900);
  ok(await p.ev(`const L=await import('/js/logic.js'); return L.getPlan('${r.a}').blocks.find(x=>x.id==='${r.id}').start`) === r.start, 'Änderung in einer alten Woche überlebt den Neustart');
  after = await p.ev(LOOK); d = diff(before, after); ok(d.length > 0 && d.every((k) => /-8$|plaene|sicherung|month/.test(k)), 'und nur diese Woche ist anders', d);
  ok(!p.errors.length, 'Konsole ohne Fehler', p.errors);

  // Daten von bis v1.44 (ohne Kurzform): gleich zu sehen, beim nächsten Speichern kompakt
  const q = await C.page(1920, 1080); await q.S('Page.addScriptToEvaluateOnNewDocument', { source: clock }); await q.go(srv.url); await sleep(400);
  await q.ev(`const S=await import('/js/store.js'); const s=JSON.parse(${JSON.stringify(raw)}); const A=await import('/js/archive.js'); const old=JSON.stringify(A.decode(${JSON.stringify(raw)})); addEventListener('pagehide',(e)=>{e.stopImmediatePropagation(); localStorage.setItem('${KEY}',old);},true); await new Promise(r=>setTimeout(r,150)); localStorage.setItem('${KEY}',old);`);
  await q.S('Page.reload'); await sleep(900);
  const was = await q.ev(`return localStorage.getItem('${KEY}').includes('"archive"')`), old = await q.ev(LOOK); d = diff(before, old);
  await q.ev(`const S=await import('/js/store.js'),T=await import('/js/time.js'); S.put('days',T.today(),{note:'neu'}); await new Promise(r=>setTimeout(r,200));`);
  ok(!was && !d.length && await q.ev(`return localStorage.getItem('${KEY}').includes('"archive"')`), 'bisherige Daten werden übernommen und beim nächsten Speichern kompakt', { was, d });
  ok(!q.errors.length, 'Konsole ohne Fehler', q.errors);

  if (alt) { // Zurück zur älteren Version: läuft, und danach fehlt in der neuen nichts
    const z = await C.page(1920, 1080); await z.S('Page.addScriptToEvaluateOnNewDocument', { source: clock }); await z.go(alt.url); await sleep(400);
    await z.ev(`localStorage.setItem('${KEY}',${JSON.stringify(raw)}); addEventListener('pagehide',(e)=>{e.stopImmediatePropagation(); localStorage.setItem('${KEY}',${JSON.stringify(raw)});},true);`);
    await z.S('Page.reload'); await sleep(900);
    const mid = await z.ev(`const S=await import('/js/store.js'),T=await import('/js/time.js'); S.put('days',T.today(),{note:'aus der alten Version'}); await new Promise(r=>setTimeout(r,200)); return {txt:document.querySelector('#view').innerText.length, raw:localStorage.getItem('${KEY}')}`);
    await q.ev(`addEventListener('pagehide',(e)=>{e.stopImmediatePropagation(); localStorage.setItem('${KEY}',${JSON.stringify(mid.raw)});},true);`); await q.S('Page.reload'); await sleep(900);
    const end = await q.ev(LOOK), n = await q.ev(`const L=await import('/js/logic.js'),T=await import('/js/time.js'); return L.getDay(T.today()).note`);
    ok(mid.txt > 200 && !z.errors.length && n === 'aus der alten Version' && end.plaene === before.plaene, 'ältere Version dazwischen: nichts geht verloren', { n, e: z.errors });
  }
} catch (e) { bad++; console.error(e); } finally { console.log(bad ? `${bad} FEHLER` : 'alles ok'); await C.close(); srv.close(); alt?.close(); setTimeout(() => process.exit(bad ? 1 : 0), 1000); }
