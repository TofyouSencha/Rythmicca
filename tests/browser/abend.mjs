// Schreiben und Lesen am selben Abend: Schalter in den Einstellungen. node tests/browser/abend.mjs
import { serve, chrome, sleep, SEED, ROOT, SHOTS } from './browser.mjs';
const srv = await serve(ROOT); const C = await chrome();
let bad = 0; const ok = (c, m, x = '') => { if (!c) bad++; console.log(c ? '✓' : '✗ FEHLER', m, c ? '' : JSON.stringify(x)); };
const clock = `{const RD=Date; const t0=performance.now(); const base=new RD(2026,11,14,9,0).getTime(); Date=class extends RD{constructor(...a){a.length?super(...a):super(Date.now())} static now(){return base+performance.now()-t0}};}`;
const H = `const S=await import('/js/store.js'),L=await import('/js/logic.js'),T=await import('/js/time.js'); const w=ms=>new Promise(r=>setTimeout(r,ms)); const W='2026-12-14';
  const abende=()=>T.weekDates(W).map(d=>L.getPlan(W).blocks.filter(b=>b.date===d&&['Lesen','Schreiben'].includes(b.title)).sort((a,b)=>a.start-b.start).map(b=>b.title+' '+T.fmt(b.start)+'–'+T.fmt(b.end)).join(' + '));`;
const one = async ([w, h, mob, theme]) => {
  const t = (s) => `${w}: ${s}`, p = await C.page(w, h, mob); await p.S('Page.addScriptToEvaluateOnNewDocument', { source: clock }); await p.go(srv.url); await sleep(700);
  await p.ev(H + SEED.replaceAll('__N__', '0').replaceAll('__M__', '3').replace(/const L=[^;]*;/, '') + `S.setSettings({theme:'${theme}'}); const R=S.list('routines').find(r=>r.name==='Lesen'); S.put('routines',R.id,{perWeek:7});
    S.put('routines','sch',{...R,id:'sch',name:'Schreiben',emoji:'✍️',minDur:20,maxDur:20,perWeek:7,color:'rose',order:9}); L.generatePlan(W,{reshuffle:false}); location.hash='#/woche';`); await sleep(600);
  let r = await p.ev(H + `return [abende(), document.querySelector('#view').textContent.includes('Einstellungen → Schlaf')]`);
  ok(r[0].every((x) => x && !x.includes('+')) && r[1], t('vorher nur eins pro Abend, mit Hinweis auf den Schalter'), r);
  await p.ev(`location.hash='#/einstellungen'`); await sleep(500);
  r = await p.ev(H + `const c=document.querySelector('[data-act=bedStack]'); c.closest('details').open=true; await w(100); const v=c.checked; c.click(); await w(400); document.querySelector('[data-act=bedStack]').closest('label').scrollIntoView({block:'center'}); return [v,document.querySelector('[data-act=bedStack]').checked,document.querySelector('#toast').textContent,abende(),document.documentElement.scrollWidth-innerWidth]`);
  ok(!r[0] && r[1] && /angepasst/.test(r[2]) && r[3].every((x) => x.includes(' + ')) && r[4] <= 0, t('Schalter an: jeden Abend beides'), r); console.log(w, r[3].join(' | ')); await p.shot(`${SHOTS}abend-${w}-a.png`);
  await p.ev(`location.hash='#/woche'`); await sleep(500); await p.ev(`const e=[...document.querySelectorAll('#view [data-act=block]')].find(x=>/Schreiben/.test(x.textContent)||/Schreiben/.test(x.title)); e.closest('details')?.setAttribute('open',''); e.scrollIntoView({block:'center'})`); await sleep(300); await p.shot(`${SHOTS}abend-${w}-b.png`);
  ok(await p.ev(`return !document.querySelector('#view').textContent.includes('Einstellungen → Schlaf')`), t('Hinweis ist weg'));
  await p.S('Page.reload'); await sleep(900); r = await p.ev(H + `return [abende(),L.planIsStale(W)]`); ok(r[0].every((x) => x.includes(' + ')) && !r[1], t('bleibt nach Neustart, Plan gilt nicht als veraltet'), r);
  await p.ev(`location.hash='#/einstellungen'`); await sleep(500); r = await p.ev(H + `document.querySelector('[data-act=bedStack]').click(); await w(400); return abende()`); ok(r.every((x) => x && !x.includes('+')), t('Schalter aus: wieder nur eins'), r);
  ok(!p.errors.length, t('Konsole ohne Fehler'), p.errors); await p.shut();
};
try { await Promise.all([[412, 915, true, 'light'], [1920, 1080, false, 'dark']].map(one)); }
catch (e) { bad++; console.error(e); } finally { console.log(bad ? `\n${bad} FEHLER` : '\nalles ok'); await C.close(); srv.close(); setTimeout(() => process.exit(bad ? 1 : 0), 1200); }
