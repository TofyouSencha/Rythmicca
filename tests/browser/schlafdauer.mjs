// Schlafdauer in der Wochenansicht. node tests/browser/schlafdauer.mjs
import { serve, chrome, sleep, SEED, ROOT, SHOTS } from './browser.mjs';
const srv = await serve(ROOT); const C = await chrome(); const OUT = SHOTS;
const clock = `{const RD=Date; const t0=performance.now(); const base=new RD(2026,11,18,12,0).getTime(); Date=class extends RD{constructor(...a){a.length?super(...a):super(Date.now())} static now(){return base+performance.now()-t0}};}`;
let bad = 0; const ok = (c, m, x = '') => { if (!c) bad++; console.log(c ? '✓' : '✗ FEHLER', m, c ? '' : JSON.stringify(x)); };
const run = async ([w, h, mob, theme, tf, rest]) => {
  const tag = `${w} ${theme} ${tf} +${rest}`; const p = await C.page(w, h, mob); await p.S('Page.addScriptToEvaluateOnNewDocument', { source: clock }); await p.go(srv.url); await sleep(500);
  await p.ev(SEED.replaceAll('__N__', '0').replaceAll('__M__', '6') + `S.setSettings({theme:'${theme}',timeFormat:'${tf}'}); L.setWorkToSleep(${rest}); localStorage.removeItem('rhythmus.weekView')`); await sleep(500);
  await p.S('Page.reload'); await sleep(1000); await p.ev(`location.hash='#/woche'`); await sleep(500); await p.ev(`document.querySelector('[data-act=next]').click()`); await sleep(400);
  // Erwartung: Aufstehen am Folgetag minus Schlafenszeit, auch über die Wochengrenze
  const want = await p.ev(`const L=await import('/js/logic.js'),T=await import('/js/time.js'),P=await import('/js/planner.js'),S=await import('/js/store.js'); const st=S.getState(), span=Array.from({length:9},(_,i)=>T.addDays('2026-12-20',i)); const sl=P.computeSleep(span,st.shifts,st.settings,[]);
    return T.weekDates('2026-12-21').map(d=>((sl[T.addDays(d,1)].wake+1440-sl[d].bed)/60).toFixed(1).replace('.0','').replace('.',',')+' Std')`);
  if (mob) {
    await p.ev(`document.querySelector('.wk-toggle [data-val=list]').click()`); await sleep(350);
    const l = await p.ev(`return [...document.querySelectorAll('.day-card')].map(c=>{const m=c.querySelector('.dc-meta'),r=m.getBoundingClientRect(); return [m.textContent.trim().replace(/\\s+/g,' '),r.height<26,r.right<=innerWidth]})`);
    ok(l.every((x, i) => x[0].endsWith(want[i]) && x[1] && x[2]), `${tag}: Liste, eine Zeile`, l); await p.shot(`${OUT}sl-list-${theme}-${rest}.png`);
    await p.ev(`document.querySelector('.wk-toggle [data-val=grid]').click()`); await sleep(350);
  }
  const g = await p.ev(`return [...document.querySelectorAll('.g-col')].map(c=>{const s=c.querySelector('.g-sleep span'),b=s.querySelector('b'),r=b.getBoundingClientRect(),k=c.getBoundingClientRect(),t=s.getBoundingClientRect(); return [b.textContent,r.bottom<=k.bottom-2,t.right<=k.right]})`);
  ok(g.length === 7 && g.every((x, i) => x[0] === want[i] && x[1] && x[2]), `${tag}: Raster stimmt und ist ganz sichtbar (${want.join(', ')})`, g);
  await p.ev(`document.querySelector('.week-grid').scrollIntoView({block:'end'})`); await sleep(200); await p.shot(`${OUT}sl-grid-${w}-${theme}-${rest}.png`);
  ok(!p.errors.length, `${tag}: Konsole ohne Fehler`, p.errors); await p.shut();
};
try { await Promise.all([[412, 915, true, 'dark', 'h24', 150], [412, 915, true, 'light', 'h12', 60], [360, 780, true, 'light', 'h24', 150], [1920, 1080, false, 'light', 'h24', 150], [1920, 1080, false, 'dark', 'h12', 240]].map(run)); }
catch (e) { bad++; console.error(e); } finally { console.log(bad ? `\n${bad} FEHLER` : '\nalles ok'); await C.close(); srv.close(); setTimeout(() => process.exit(bad ? 1 : 0), 1500); }
