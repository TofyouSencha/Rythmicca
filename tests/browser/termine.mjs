// Vergangene Termine. node tests/browser/termine.mjs
import { serve, chrome, sleep, SEED, ROOT, SHOTS } from './browser.mjs';
const srv = await serve(ROOT); const C = await chrome(); const OUT = SHOTS;
let bad = 0; const ok = (c, m, x = '') => { if (!c) bad++; console.log(c ? '✓' : '✗ FEHLER', m, c ? '' : x); };
const EVS = `
  const hm=(d)=>String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');
  const at=(min)=>new Date(Date.now()+min*60000);
  const ev=(id,title,s,e)=>S.put('events',id,{id,title,emoji:'📅',date:T.iso(s),start:hm(s),end:hm(e),buffer:0,note:''});
  S.put('events','e2',{id:'e2',title:'Arzt Montag',emoji:'🩺',date:ws,start:'10:00',end:'11:00',buffer:0,note:''});
  ev('e3','Vor einer Stunde vorbei',at(-120),at(-60));
  ev('e4','In einer Stunde',at(60),at(120));
  ev('e5','Läuft gerade',at(-30),at(30));
  S.put('events','e6',{id:'e6',title:'Sonntag',emoji:'📅',date:T.addDays(ws,6),start:'12:00',end:'13:00',buffer:0,note:''});
  S.put('events','s1',{id:'s1',title:'Frühstück',emoji:'🥐',date:ws,start:'07:30',end:'08:00',buffer:0,note:'',overWork:true,repeat:{every:1,days:[]}});
  S.put('events','s2',{id:'s2',title:'Nur montags',emoji:'📅',date:ws,start:'09:00',end:'09:30',buffer:0,note:'',overWork:true,repeat:{every:1,days:[0]}});`;
try {
  for (const [w, h, mob, theme] of [[412, 915, true, 'dark'], [1920, 1080, false, 'light']]) {
    const p = await C.page(w, h, mob); await p.S('Page.addScriptToEvaluateOnNewDocument', { source: `{const RD=Date; const t0=performance.now(); const base=new RD(2026,11,19,15,0).getTime(); Date=class extends RD{constructor(...a){a.length?super(...a):super(Date.now())} static now(){return base+performance.now()-t0}};}` }); await p.go(srv.url); await sleep(1200);
    await p.ev(SEED.replaceAll('__N__', '1').replaceAll('__M__', '4') + EVS + `S.setSettings({theme:'${theme}'});`);
    await p.S('Page.reload'); await sleep(1200); await p.ev(`location.hash='#/woche'`); await sleep(900);
    const r = await p.ev(`const rows=[...document.querySelectorAll('.ev-list .ev-row')]; rows[0]?.closest('.card').scrollIntoView({block:'center'});
      const pt=rows.find(r=>r.classList.contains('past')); const cs=pt&&getComputedStyle(pt.querySelector('.ev-title'));
      return { order: rows.map(r=>r.dataset.id+(r.classList.contains('past')?'*':'')), line: cs?.textDecorationLine, col: cs?.textDecorationColor,
        upLine: getComputedStyle(rows[0].querySelector('.ev-title')).textDecorationLine, sr: pt?.querySelector('.sr-only')?.textContent }`);
    console.log(w, JSON.stringify(r));
    const ids = r.order.map((x) => x.replace('*', ''));
    const firstPast = r.order.findIndex((x) => x.endsWith('*'));
    ok(firstPast > 0 && r.order.slice(firstPast).every((x) => x.endsWith('*')), `${w}: alle vorbeien Termine stehen am Ende`);
    ok(JSON.stringify(r.order) === JSON.stringify(['e5', 'e4', 'e6', 's1', 'e2', 'e1*'.slice(0, 2), 'e3', 's2'].map((x, i) => i >= 4 ? x + '*' : x)), `${w}: Reihenfolge stimmt`, JSON.stringify(r.order));
    ok(!ids.includes('x') && r.line === 'line-through' && /rgba|color\(|\/ 0\.|, 0\.\d/.test(r.col), `${w}: durchgestrichen, Strich halbtransparent`, r.col);
    ok(r.upLine === 'none', `${w}: kommende Termine nicht durchgestrichen`);
    await sleep(200); await p.shot(`${OUT}ev-${w}.png`);
    await p.ev(`document.querySelector('.ev-row.past').click()`); await sleep(500);
    ok(await p.ev(`return !!document.querySelector('dialog[open]')`), `${w}: vorbeier Termin lässt sich weiter öffnen`);
    ok(!p.errors.length, 'Konsole ohne Fehler', JSON.stringify(p.errors)); await p.shut();
  }
} catch (e) { bad++; console.error(e); } finally { console.log(bad ? `\n${bad} FEHLER` : '\nalles ok'); await C.close(); srv.close(); setTimeout(() => process.exit(bad ? 1 : 0), 1500); }
