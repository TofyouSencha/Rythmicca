// Himmel auf „Heute“: Sonne und Mond nur über dem Horizont, nichts springt. node tests/browser/himmel.mjs
import { serve, chrome, sleep, SEED, ROOT, SHOTS } from './browser.mjs';
const srv = await serve(ROOT); const C = await chrome();
let bad = 0; const ok = (c, m, x = '') => { if (!c) bad++; console.log(c ? '✓' : '✗ FEHLER', m, c ? '' : JSON.stringify(x)); };
// Uhr: Montag, 28.12.2026, 18:28, der Mond geht erst nach 22 Uhr auf. `__add` stellt sie vor.
const clock = `{const RD=Date; const t0=performance.now(); const base=new RD(2026,11,28,18,28).getTime(); window.__add=0; Date=class extends RD{constructor(...a){a.length?super(...a):super(Date.now())} static now(){return base+__add+performance.now()-t0}}; const f=window.fetch; window.fetch=(u,o)=>/open-meteo/.test(u)?Promise.reject(new Error('Test')):f(u,o);}`; // ohne echtes Wetter
const H = `const w=ms=>new Promise(r=>setTimeout(r,ms)); const S=await import('/js/store.js'); const sky=()=>document.querySelector('sky-view'); const q=s=>sky().querySelector(s); const cap=()=>document.querySelector('.sky-cap').textContent;
  const cloudX=()=>new DOMMatrix(getComputedStyle(q('.s-cloud')).transform).e;`;
const one = async ([w, h, mob, theme]) => {
  const t = (s) => `${w}: ${s}`, p = await C.page(w, h, mob);
  await p.S('Page.addScriptToEvaluateOnNewDocument', { source: clock }); await p.go(srv.url); await sleep(600);
  await p.ev(SEED.replaceAll('__N__', '0').replaceAll('__M__', '2') + `S.setSettings({theme:'${theme}',place:{lat:51.1,lon:10.4,name:'Mitte'}}); S.setMeta({onboarded:true}); L.generatePlan(ws);
    localStorage.setItem('rhythmus.weather',JSON.stringify({at:'51.1,10.4',ts:Date.now(),code:63,cloud:90,temp:4}));`);
  await sleep(500); await p.S('Page.reload'); await sleep(3200);
  let r = await p.ev(H + `sky().scrollIntoView({block:'center'}); await w(200); const m=q('.s-moon'); return [getComputedStyle(m).display, sky().querySelectorAll('.s-ghost').length, q('svg').dataset.body, cap(), sky().dataset.wx]`);
  ok(r[0] === 'none' && !r[1] && r[2] === 'hidden' && /^Mondaufgang 22:\d\d$/.test(r[3]) && r[4] === 'rain', t('Mond unter dem Horizont: nicht zu sehen, darunter der Mondaufgang'), r);
  await p.shot(`${SHOTS}himmel-${w}-abend.png`);
  // Drei Tage in kleinen Schritten, an drei Orten: Unter dem Horizont nie sichtbar, Auf- und Untergang ohne Sprung
  r = await p.ev(H + `const e=sky(), wrong=[]; let moonUp=0, sun=0; const A=await import('/js/astro.js');
    for (const place of [{lat:51.1,lon:10.4,name:'a'},{lat:-33.9,lon:151.2,name:'b'},{lat:69.6,lon:19,name:'c'}]) { S.setSettings({place}); let old=null;
      for (let i=0;i<72*20;i++) { __add=i*18e4; const el=sky(); el.update(); const s=el.s, sunOn=el.el('.s-sun').style.display!=='none', moonOn=el.el('.s-moon').style.display!=='none', alt=s.alt;
        const g=el.el(sunOn?'.s-sun':'.s-moon'), y=+(/ ([-\\d.]+)\\)/.exec(g.getAttribute('transform'))||[])[1], seen=sunOn||moonOn?Math.max(0,Math.min(2*el.r,el.yH+4-(y-el.r))):0; // wie viel der Scheibe über dem Hügel steht
        if (sunOn&&moonOn || sunOn!==s.day || moonOn!==(!s.day&&alt>=-0.833)) wrong.push(['falsch sichtbar',i,alt]);
        if (y-el.r<0) wrong.push(['ragt oben hinaus',i,y]); if (moonOn) moonUp++; if (sunOn) sun++;
        const body=s.day?'sun':'moon'; if (old && (old.body===body) && Math.abs(seen-old.seen)>14) wrong.push(['springt',place.name,i,old.seen,seen,alt]);
        if (old && old.body!==body && body==='sun' && seen>10) wrong.push(['Sonne springt hervor',i,seen]);
        old={body,seen}; } }
    __add=0; S.setSettings({place:{lat:51.1,lon:10.4,name:'Mitte'}}); await w(300); sky().update(); return [wrong.slice(0,5),wrong.length,moonUp,sun]`);
  ok(!r[1] && r[2] > 300 && r[3] > 300, t('drei Tage an drei Orten: nichts Falsches, kein Sprung'), r);
  // Neu gezeichnet wird nur, was sich ändert. Zu altes Wetter verschwindet.
  r = await p.ev(H + `localStorage.setItem('rhythmus.weather',JSON.stringify({at:'51.1,10.4',ts:Date.now(),code:63,cloud:90,temp:4})); sky().update(); await w(100); const n=q('.s-cloud'), d=q('.s-drops'), a=cloudX(); dispatchEvent(new Event('rhythmus:weather')); sky().layout(); const same=n===q('.s-cloud')&&d===q('.s-drops'), b=cloudX();
    __add=3*36e5; sky().update(); const gone=[sky().dataset.wx, !q('.s-drops')]; __add=0; sky().update(); return [same,Math.abs(a-b)<2,gone]`);
  ok(r[0] && r[1] && r[2][0] === 'none' && r[2][1], t('Wolken springen nicht, veraltetes Wetter verschwindet'), r);
  // Angehalten bleibt angehalten, auch nach dem Neuzeichnen. Danach geht es an derselben Stelle weiter.
  r = await p.ev(H + `const R=async()=>{const o=sky(), n=document.createElement('sky-view'); o.replaceWith(n); await w(120);}; q('.s-pause').click(); await w(60); const a=cloudX(); await w(700); const b=cloudX(); await R(); const c=cloudX(); await w(300); await R(); const d=cloudX(); q('.s-pause').click(); await w(60); const e=cloudX(); await w(700); await R(); const f=cloudX(); return [a,b,c,d,e,f]`);
  ok(Math.max(...r.slice(0, 5)) - Math.min(...r.slice(0, 5)) < 1.5 && r[5] > r[4] && r[5] - r[4] < 12, t('Pause hält auch beim Neuzeichnen, danach geht es dort weiter'), r);
  // Zurück aus dem Hintergrund: sofort der richtige Stand
  r = await p.ev(H + `__add=6*36e5; document.dispatchEvent(new Event('visibilitychange')); await w(500); return [q('svg').dataset.body,cap()]`);
  ok(r[0] === 'moon' && /Mond/.test(r[1]) && !/aufgang/.test(r[1]), t('nach Stunden im Hintergrund gleich der richtige Stand'), r); await p.shot(`${SHOTS}himmel-${w}-nacht.png`);
  // Mit angehaltener Bewegung auch kein Zeitraffer beim Öffnen
  r = await p.ev(H + `const on=async(v)=>{localStorage.setItem('rhythmus.skyPaused',v); const o=sky(), at=o.parentNode; o.remove(); await w(1700); const n=document.createElement('sky-view'); at.append(n); return n.intro;}; return [await on('1'), await on('0'), document.visibilityState]`);
  ok(r[0] === false && r[1] === true, t('Zeitraffer beim Öffnen, aber nicht, wenn angehalten'), r); ok(!p.errors.length, t('Konsole ohne Fehler'), p.errors); await p.shut();
};
try { await Promise.all([[412, 915, true, 'light'], [1920, 1080, false, 'dark']].map(one)); }
catch (e) { bad++; console.error(e); } finally { console.log(bad ? `\n${bad} FEHLER` : '\nalles ok'); await C.close(); srv.close(); setTimeout(() => process.exit(bad ? 1 : 0), 1200); }
