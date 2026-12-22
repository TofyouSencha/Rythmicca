// Koffein-Widget. node tests/browser/koffein.mjs
import { serve, chrome, sleep, SEED, ROOT, SHOTS } from './browser.mjs';
const srv = await serve(ROOT); const C = await chrome(); const OUT = SHOTS;
let bad = 0; const ok = (c, m, x = '') => { if (!c) bad++; console.log(c ? '✓' : '✗ FEHLER', m, c ? '' : JSON.stringify(x)?.slice(0, 600)); };
// Mittwoch, 16.12.2026, 10:00 – früh genug, dass noch alle drei Mengen gehen
const clock = `{const RD=Date; const t0=performance.now(); const base=new RD(2026,11,16,10,0).getTime(); Date=class extends RD{constructor(...a){a.length?super(...a):super(Date.now())} static now(){return base+performance.now()-t0}};}`;
const H = `const S=await import('/js/store.js'); const w=ms=>new Promise(r=>setTimeout(r,ms)); const dlg=()=>document.querySelector('dialog[open]'), v=document.getElementById('view');
  const open=async()=>{v.querySelector('.page-head [data-act=arrange]').click(); await w(350);}; const shut=async()=>{dlg().querySelector('[data-act=done]').click(); await w(330);};
  const caf=()=>v.querySelector('.caf'); const main=()=>caf()?.querySelector('.caf-main').innerText.replace(/\\s+/g,' ').trim();
  const list=()=>[...caf().querySelectorAll('.caf-list li')].map(x=>x.innerText.replace(/\\s+/g,' ').trim());`;

const run = async ([w, h, mob, theme]) => {
  const t = (s) => `${w}: ${s}`, p = await C.page(w, h, mob);
  await p.S('Page.addScriptToEvaluateOnNewDocument', { source: clock }); await p.go(srv.url); await sleep(600);
  await p.ev(SEED.replaceAll('__N__', '1').replaceAll('__M__', '4') + `S.setSettings({theme:'${theme}', bedtime:'22:30'}); S.setMeta({onboarded:true});`);
  await p.S('Page.reload'); await sleep(900);

  // anfangs aus
  let r = await p.ev(H + `return {da:!!caf(), txt:v.innerText.includes('Koffein')}`);
  ok(!r.da && !r.txt, t('anfangs nicht zu sehen'), r);

  // im Fenster einschalten
  r = await p.ev(H + `await open(); const spare=[...dlg().querySelectorAll('.tl-add')].map(x=>x.dataset.id); const b=[...dlg().querySelectorAll('.tl-add')].find(x=>x.dataset.id==='caffeine');
    const name=b.innerText.replace(/\\s+/g,' ').trim(); b.click(); await w(80); const inBoard=[...dlg().querySelectorAll('.tl')].some(x=>x.dataset.tile==='caffeine'); await shut();
    return {spare,name,inBoard,da:!!caf(),main:main(),on:S.getState().settings.tilesOn1||S.getState().settings.tilesOn2}`);
  ok(r.spare.includes('caffeine') && /Koffein/.test(r.name) && r.inBoard && r.da, t('unter „Weitere Widgets“, lässt sich einschalten'), r);
  ok(r.main === 'Auch Großes noch bis 09:30' || r.main === 'Eine Tasse Kaffee noch bis 13:30', t(`um 10 Uhr: „${r.main}“`), r);
  ok(r.on.caffeine === true, t('bleibt gemerkt'), r.on);

  // Liste und Modus
  r = await p.ev(H + `caf().querySelector('details').open=true; await w(50); const vorher=list(); const voll=caf().innerText.replace(/\\s+/g,' ');
    const over=document.documentElement.scrollWidth-innerWidth; return {vorher,voll,over}`);
  ok(/Klein.*18:30/.test(r.vorher[0]) && /Mittel.*13:30/.test(r.vorher[1]) && /vorbei/.test(r.vorher[2]), t('alle drei Mengen mit Uhrzeit, Vorbeies als vorbei'), r.vorher);
  ok(/keine Gesundheitsberatung/.test(r.voll) && r.over <= 0, t('Hinweis steht da, nichts ragt heraus'), r.over);
  await p.shot(`${OUT}kf-${w}-offen.png`);

  r = await p.ev(H + `[...caf().querySelectorAll('.seg [data-act=caf]')].find(x=>x.dataset.val==='easy').click(); await w(350);
    caf().querySelector('details').open=true; await w(50); return {m:main(),l:list(),set:S.getState().settings.caffeine,aria:caf().querySelector('.seg .on').textContent}`);
  ok(r.set === 'easy' && /14:30/.test(r.l[2]) && /18:30/.test(r.l[1]) && /20:30/.test(r.l[0]), t('„Locker“ rückt alle Zeiten nach hinten'), r);
  ok(r.m === 'Auch Großes noch bis 14:30' && r.aria === 'Locker', t(`locker um 10 Uhr: „${r.m}“`), r);

  // Spätschicht: später ins Bett, alles rückt mit. Und ein Tag, an dem nichts mehr geht.
  r = await p.ev(H + `const L=await import('/js/logic.js'),T=await import('/js/time.js'); const t=T.today();
    S.put('shifts',t,{type:'late',start:'13:30',end:'22:00',deleted:false}); L.generatePlan(T.weekStart(t)); await w(450);
    const bed=L.nightOf(t).bed, kopf=caf().querySelector('.card-head span').textContent; caf().querySelector('details').open=true; await w(50);
    return {bed,kopf,m:main(),l:list()}`);
  ok(r.bed > 22.5 * 60 && /Schlafen/.test(r.kopf) && /Auch Großes/.test(r.m), t(`Spätschicht: Schlafen ${r.kopf}, „${r.m}“`), r);

  r = await p.ev(H + `const L=await import('/js/logic.js'),T=await import('/js/time.js'); const t=T.today();
    S.setSettings({caffeine:'careful'}); S.put('shifts',t,{type:'early',start:'07:00',end:'15:30',deleted:false}); L.generatePlan(T.weekStart(t));
    const p=L.getPlan(T.weekStart(t)); S.put('plans',T.weekStart(t),{...p,nights:{...p.nights,[t]:{...p.nights[t],bed:12*60}}}); await w(450);
    caf().querySelector('details').open=true; await w(50); return {m:main(),l:list()}`);
  ok(r.m === 'Ab jetzt besser koffeinfrei 🌿' && r.l.every((x) => /vorbei/.test(x)), t('wenn nichts mehr geht: ruhiger Hinweis'), r);
  await p.shot(`${OUT}kf-${w}-leer.png`);

  // wieder ausschalten
  r = await p.ev(H + `await open(); [...dlg().querySelectorAll('.tl')].find(x=>x.dataset.tile==='caffeine').querySelector('[data-act=hide]').click(); await w(80); await shut(); return {da:!!caf()}`);
  ok(!r.da, t('lässt sich wieder ausschalten'), r);
  ok(!p.errors.length, t('Konsole ohne Fehler'), p.errors);
  await p.shut();
};
try { await Promise.all([run([412, 915, true, 'dark']), run([1920, 1080, false, 'light'])]); } catch (e) { bad++; console.error(e); } finally { console.log(bad ? `${bad} FEHLER` : 'alles ok'); await C.close(); srv.close(); setTimeout(() => process.exit(bad ? 1 : 0), 1000); }
