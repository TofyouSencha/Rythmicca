// Vergangenes ist in der Woche grau. node tests/browser/vergangenes.mjs
import { serve, chrome, sleep, SEED, ROOT, SHOTS } from './browser.mjs';
const srv = await serve(ROOT); const C = await chrome(); const OUT = SHOTS;
const clock = `{const RD=Date; const t0=performance.now(); const base=new RD(2026,11,18,17,0).getTime(); Date=class extends RD{constructor(...a){a.length?super(...a):super(Date.now())} static now(){return base+performance.now()-t0}};}`;
let bad = 0; const ok = (c, m, x = '') => { if (!c) bad++; console.log(c ? '✓' : '✗ FEHLER', m, c ? '' : x); };
// Erwartung unabhängig von der App: Ende des Blocks gegen die gestellte Uhr (Fr 18.12., 17:00)
const READ = `const L=await import('/js/logic.js'),T=await import('/js/time.js'); const NOW=new Date(2026,11,18,17,0).getTime();
  const all=[-7,0,7].flatMap(o=>[...(L.getPlan(T.addDays('2026-12-14',o))?.blocks||[]),...T.weekDates(T.addDays('2026-12-14',o)).map(L.meteorBlock).filter(Boolean)]); const over=b=>{const d=new Date(b.date+'T00:00'); d.setMinutes(b.end); return d.getTime()<=NOW};
  const check=(sel)=>{const els=[...document.querySelectorAll(sel)].filter(e=>e.dataset.id); const wrong=els.filter(e=>{const b=all.find(x=>x.id===e.dataset.id); return !b||over(b)!==e.classList.contains('past')}); return {n:els.length,past:els.filter(e=>e.classList.contains('past')).length,wrong:wrong.map(e=>e.textContent.trim().slice(0,30))}};
  const lum=c=>{const v=c.map(x=>{x/=255;return x<=.03928?x/12.92:((x+.055)/1.055)**2.4});return .2126*v[0]+.7152*v[1]+.0722*v[2]}; const px=s=>{const c=document.createElement('canvas').getContext('2d');c.fillStyle=s;c.fillRect(0,0,1,1);return [...c.getImageData(0,0,1,1).data].slice(0,3)};
  const con=(sel)=>Math.min(...[...document.querySelectorAll(sel)].map(e=>{const a=lum(px(getComputedStyle(e).color)),b=lum(px(getComputedStyle(e).backgroundColor));return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)}));`;
try {
  for (const [w, h, mob, theme] of [[412, 915, true, 'dark'], [412, 915, true, 'light'], [1920, 1080, false, 'light'], [1920, 1080, false, 'dark']]) {
    const p = await C.page(w, h, mob); const tag = `${w} ${theme}`;
    await p.S('Page.addScriptToEvaluateOnNewDocument', { source: clock });
    await p.go(srv.url); await sleep(600);
    await p.ev(SEED.replaceAll('__N__', '1').replaceAll('__M__', '6') + `S.setSettings({theme:'${theme}'}); for(const o of [-7,0,7]) L.generatePlan(T.addDays(ws,o)); const b=L.getPlan(ws).blocks.find(b=>b.kind==='routine'&&b.date<t); if(b) L.setCheck(b,{done:true,feeling:'good'});`);
    await p.S('Page.reload'); await sleep(1200); await p.ev(`location.hash='#/woche'`); await sleep(700);
    for (const view of mob ? ['list', 'grid'] : ['grid']) {
      if (mob) { await p.ev(`document.querySelector('.wk-toggle [data-val=${view}]').click()`); await sleep(400); }
      const sel = view === 'grid' ? '.g-blk' : '.day-card .blk';
      let r = await p.ev(READ + `return {...check('${sel}'), con:${view === 'grid'}?con('.g-blk.past'):0, sh:[...document.querySelectorAll('.shift-day')].map(e=>e.classList.contains('past')?'x':'o').join(''), hd:[...document.querySelectorAll('.g-head,.day-card')].map(e=>e.classList.contains('past')?'x':'o').join(''), ov:document.documentElement.scrollWidth-innerWidth}`);
      console.log(tag, view, JSON.stringify(r));
      ok(r.n && r.past && r.past < r.n && !r.wrong.length, `${tag} ${view}: genau das Vergangene ist grau`, r.wrong.join());
      ok(r.sh === 'xxxxooo' && r.hd === 'xxxxooo' && r.ov <= 0, `${tag} ${view}: Schichten und Tagesköpfe`);
      if (view === 'grid') ok(r.con >= 4.5, `${tag}: Graues bleibt lesbar (${r.con.toFixed(2)})`);
      await p.ev(`scrollTo(0,0); document.querySelector('${view === 'grid' ? '.week-grid' : '.day-cards'}').scrollIntoView({block:'${mob ? 'start' : 'nearest'}'})`); await sleep(250);
      if (!mob) await p.ev('scrollTo(0,0)'); await sleep(150); await p.shot(`${OUT}wp-${w}-${theme}-${view}.png`);
      for (const [act, want] of [['prev', 'alle'], ['next', 'keine']]) {
        await p.ev(`document.querySelector('[data-act=${act}]').click()`); await sleep(350);
        r = await p.ev(READ + `return check('${sel}')`); ok(r.n && !r.wrong.length && (want === 'alle' ? r.past === r.n : r.past === 0), `${tag} ${view}: ${act} → ${want} grau`, JSON.stringify(r));
        await p.ev(`document.querySelector('[data-act=now]').click()`); await sleep(350);
      }
    }
    ok(!p.errors.length, 'Konsole ohne Fehler', JSON.stringify(p.errors)); await p.shut();
  }
} catch (e) { bad++; console.error(e); } finally { console.log(bad ? `\n${bad} FEHLER` : '\nalles ok'); await C.close(); srv.close(); setTimeout(() => process.exit(bad ? 1 : 0), 1500); }
