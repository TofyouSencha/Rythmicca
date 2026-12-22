// Alle Ansichten öffnen, Rückblick und Symbole. node tests/browser/bildschirme.mjs
import { serve, chrome, sleep, SEED, ROOT, SHOTS } from './browser.mjs'; import fs from 'node:fs';
const srv = await serve(ROOT); const C = await chrome(); const OUT = SHOTS;
const clock = (h) => `{const RD=Date; const t0=performance.now(); const base=new RD(2026,11,18,${h},0).getTime(); Date=class extends RD{constructor(...a){a.length?super(...a):super(Date.now())} static now(){return base+performance.now()-t0}};}`;
let bad = 0; const ok = (c, m, x = '') => { if (!c) bad++; console.log(c ? '✓' : '✗ FEHLER', m, c ? '' : x); };
const full = async (p, file) => {
  const [W, H] = await p.ev(`return [innerWidth, document.documentElement.scrollHeight]`);
  const { data } = await p.S('Page.captureScreenshot', { clip: { x: 0, y: 0, width: W, height: Math.min(H, 6000), scale: 1 }, captureBeyondViewport: true });
  fs.writeFileSync(file, Buffer.from(data, 'base64'));
};
try {
  for (const [w, h, mob, theme] of [[412, 915, true, 'dark'], [1920, 1080, false, 'light']]) {
    const p = await C.page(w, h, mob);
    await p.S('Page.addScriptToEvaluateOnNewDocument', { source: clock(19) });
    await p.go(srv.url); await sleep(600);
    await p.ev(SEED.replaceAll('__N__', '2').replaceAll('__M__', '8') + `S.setSettings({theme:'${theme}'}); localStorage.setItem('rhythmus.skyPaused','1');
      for(let w=-2;w<=0;w++) for(const b of L.getPlan(T.addDays(ws,7*w)).blocks.filter(b=>b.kind==='routine'&&b.date<t)) if(Math.random()<.6) L.setCheck(b,{done:true,feeling:['good','ok','bad'][Math.floor(Math.random()*3)]});
      for(let i=-6;i<=0;i++){ const d=T.addDays(t,i); L.setDay(d,{mood:2+Math.floor(Math.random()*4),energy:2+Math.floor(Math.random()*4)}); L.setDay(T.addDays(d,1),{bedActual:['22:40','23:10','23:50','22:55'][(i+8)%4]}); }`);
    await p.S('Page.reload'); await sleep(1500);
    for (const [hash, name] of [['heute', 'heute'], ['woche', 'woche'], ['gewohnheiten', 'gewohnheiten'], ['aufgaben', 'aufgaben'], ['rueckblick', 'rueckblick'], ['einstellungen', 'einstellungen']]) {
      await p.ev(`location.hash='#/${hash}'; await new Promise(r=>setTimeout(r,900)); scrollTo(0,0)`); await sleep(400);
      await full(p, `${OUT}scr-${w}-${name}.png`);
    }
    await p.ev(`location.hash='#/rueckblick'`); await sleep(800);
    let r = await p.ev(`return { tiles:[...document.querySelectorAll('.tile .t-lbl')].map(e=>e.textContent), sleepHead: document.querySelector('.card-head h2:is(:not(x))') && [...document.querySelectorAll('.card-head')].find(c=>/Schlafenszeiten/.test(c.textContent))?.textContent.trim(),
      good: [...document.querySelectorAll('.insights li')].map(e=>e.textContent), body: document.querySelector('main').textContent }`);
    console.log(w, JSON.stringify({ tiles: r.tiles, sleepHead: r.sleepHead, good: r.good }));
    ok(r.tiles.length === 2 && !r.tiles.some((t) => /Sport|Schlaf/.test(t)), `${w}: erste Reihe ohne Sport und Schlaf`);
    ok(/± \d+ Min/.test(r.sleepHead || ''), `${w}: Schwankung steht bei den Schlafenszeiten`);
    ok(!/geplant waren|schwer angefühlt|von \d+ geplant|kein Feedback/.test(r.body), `${w}: nichts Negatives im Rückblick`);
    await p.ev(`location.hash='#/einstellungen'`); await sleep(700);
    r = await p.ev(`const d=document.querySelector('[data-keep=set-symbole]'); const a=d.open, inner=d.querySelector('.emo-row').checkVisibility()?1:0; d.querySelector('summary').click(); await new Promise(r=>setTimeout(r,200));
      const b=d.open; d.querySelector('.emo-pick:not(.on)').click(); await new Promise(r=>setTimeout(r,600)); const d2=document.querySelector('[data-keep=set-symbole]');
      return {a, inner, b, still: d2.open, kal: document.querySelector('[data-keep=set-kalender]')?.open}`);
    console.log(w, JSON.stringify(r));
    ok(r.a === false && r.inner === 0 && r.b === true && r.still === true && r.kal === false, `${w}: Symbole zu, auf Tipp offen, bleibt offen nach Auswahl`);
    await p.ev(`scrollTo(0,0)`); await full(p, `${OUT}scr-${w}-einstellungen-auf.png`);
    ok(!p.errors.length, 'Konsole ohne Fehler', JSON.stringify(p.errors)); await p.shut();
  }
} catch (e) { bad++; console.error(e); } finally { console.log(bad ? `\n${bad} FEHLER` : '\nalles ok'); await C.close(); srv.close(); setTimeout(() => process.exit(bad ? 1 : 0), 1500); }
