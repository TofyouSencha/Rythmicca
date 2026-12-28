// Pfützen mit Spiegelbildern, Morgenrot und Sternschnuppen-Nächte. node tests/browser/regen.mjs
import { serve, chrome, sleep, SEED, ROOT, SHOTS } from './browser.mjs';
const srv = await serve(ROOT); const C = await chrome();
let bad = 0; const ok = (c, m, x = '') => { if (!c) bad++; console.log(c ? '✓' : '✗ FEHLER', m, c ? '' : JSON.stringify(x)); };
const clock = `{const RD=Date; const t0=performance.now(); const base=new RD(2027,0,3,18,20).getTime(); window.__add=0; Date=class extends RD{constructor(...a){a.length?super(...a):super(Date.now())} static now(){return base+__add+performance.now()-t0}}; const f=window.fetch; window.fetch=(u,o)=>/open-meteo/.test(u)?Promise.reject(new Error('Test')):f(u,o);}`;
const H = `const w=ms=>new Promise(r=>setTimeout(r,ms)); const S=await import('/js/store.js'), L=await import('/js/logic.js'); const sky=()=>document.querySelector('sky-view'); const q=s=>sky().querySelector(s);
  const wx=(code,cloud)=>localStorage.setItem('rhythmus.weather',JSON.stringify({at:'51.1,10.4',ts:Date.now(),code,cloud,temp:6})); const vis=s=>getComputedStyle(q(s)).display!=='none'; const at=(d,h,m=0)=>{__add+=new Date(2027,0,d,h,m).getTime()-Date.now()};`;
const one = async ([w, h, mob, theme]) => {
  const t = (s) => `${w}: ${s}`, p = await C.page(w, h, mob);
  await p.S('Page.addScriptToEvaluateOnNewDocument', { source: clock }); await p.go(srv.url); await sleep(600);
  await p.ev(SEED.replaceAll('__N__', '0').replaceAll('__M__', '2') + `const F=await import('/flowers/flowers.js'); S.setSettings({theme:'${theme}',place:{lat:51.1,lon:10.4,name:'Mitte'}}); S.setMeta({onboarded:true}); L.generatePlan(ws);
    for(let i=0;i<8;i++) S.put('tasks','f'+i,{id:'f'+i,title:'Fertig '+i,done:true,important:i%4===3,doneAt:Date.now()-6e4*(9-i),flower:(i%4===3?F.TREES:F.FLOWERS)[i%4===3?0:i].id});
    localStorage.setItem('rhythmus.weather',JSON.stringify({at:'51.1,10.4',ts:Date.now(),code:0,cloud:5,temp:4}));`);
  await sleep(400); await p.S('Page.reload'); await sleep(2800);

  // Sternschnuppen: Hinweis und Himmel
  let r = await p.ev(H + `const c=document.querySelector('.meteor-hint'); return [c?.innerText, vis('.s-meteors'), q('.s-meteors').querySelectorAll('.s-met').length, getComputedStyle(q('.s-met')).animationName, document.documentElement.scrollWidth<=innerWidth, L.blocksOn('2027-01-03').some(b=>b.kind==='meteor')]`);
  ok(/Heute Nacht viele Sternschnuppen/.test(r[0]) && /Quadrantiden/.test(r[0]) && r[1] && r[2] >= 4 && r[3] === 'sky-meteor' && r[4] && !r[5], t('Hinweis auf „Heute“, Sternschnuppen am Himmel'), r);
  await p.shot(`${SHOTS}regen-${w}-heute.png`);
  await p.ev(`document.querySelector('sky-view').scrollIntoView({block:'center'})`); await sleep(500); await p.shot(`${SHOTS}regen-${w}-sterne.png`);
  // Jede fliegt wirklich: über einige Sekunden sind immer wieder welche zu sehen, aber nie viele zugleich
  r = await p.ev(H + `let seen=new Set(), most=0; for(let i=0;i<70;i++){ const on=[...sky().querySelectorAll('.s-met')].map((m,k)=>[k,+getComputedStyle(m).opacity]).filter(x=>x[1]>.1); most=Math.max(most,on.length); on.forEach(x=>seen.add(x[0])); await w(60); } return [seen.size,most]`);
  ok(r[0] >= 1 && r[1] <= 4, t('Sternschnuppen fliegen nacheinander'), r);
  r = await p.ev(H + `const out=[]; const see=async()=>{ location.hash='#/woche'; await w(250); location.hash='#/heute'; await w(350); return [!!document.querySelector('.meteor-hint'), vis('.s-meteors')]; };
    at(4,5,30); out.push(await see()); at(4,12); out.push(await see()); at(2,20); out.push(await see()); at(3,18,20); S.setSettings({meteors:false}); out.push(await see()); S.setSettings({meteors:true}); out.push(await see()); return out`);
  ok(JSON.stringify(r) === '[[true,true],[false,false],[false,true],[false,true],[true,true]]' || (r[0].join() === 'true,true' && r[1].join() === 'false,false' && !r[2][0] && !r[3][0] && r[4].join() === 'true,true'), t('Hinweis bis zum Morgengrauen, danach weg, abschaltbar'), r);

  // Woche: Eintrag am Abend, antippen erklärt ihn
  r = await p.ev(H + `location.hash='#/woche'; await w(500); const b=[...document.querySelectorAll('[data-id="meteor-2027-01-03"]')].find(x=>x.offsetParent); b?.scrollIntoView({block:'center'}); await w(200); const txt=b?.innerText; b?.click(); await w(500); const s=document.querySelector('dialog[open], .sheet'); return [txt, s?.innerText, document.querySelectorAll('.g-blk.k-meteor').length]`);
  ok(/Sternschnuppen/.test(r[0]) && /Viele Sternschnuppen/.test(r[1]) && /Quadrantiden/.test(r[1]) && r[2] <= 1, t('Woche: Eintrag am Abend, antippen erklärt ihn'), r);
  await p.shot(`${SHOTS}regen-${w}-fenster.png`); await p.S('Page.reload'); await sleep(1200);
  await p.ev(`[...document.querySelectorAll('[data-id="meteor-2027-01-03"]')].find(x=>x.offsetParent)?.scrollIntoView({block:'center'})`); await sleep(300); await p.shot(`${SHOTS}regen-${w}-woche.png`);
  // Einstellungen
  r = await p.ev(H + `location.hash='#/einstellungen'; await w(500); const i=document.querySelector('input[name="meteors"]'); i.closest('details')&&(i.closest('details').open=true); await w(100); i.click(); await w(200); const off=S.getState().settings.meteors; document.querySelector('input[name="meteors"]').click(); await w(200); document.querySelector('input[name="meteors"]').scrollIntoView({block:'center'}); await w(200); return [off,S.getState().settings.meteors]`);
  ok(r[0] === false && r[1] === true, t('Schalter in den Einstellungen'), r); await p.shot(`${SHOTS}regen-${w}-schalter.png`);

  // Regen: Pfützen wachsen, spiegeln und trocknen wieder
  r = await p.ev(H + `at(3,12,30); wx(63,70); location.hash='#/heute'; await w(500); sky().scrollIntoView({block:'center'}); sky().update(); await w(300); const area=()=>sky().puddles.reduce((a,x)=>a+x.rx*x.ry,0);
    const e=sky(), a=area(), n=e.puddles.length, img=q('.w-plants').querySelectorAll('image').length, inside=e.puddles.every(x=>x.x-x.rx>0&&x.x+x.rx<e.W&&x.y-x.ry>e.yH&&x.y+x.ry<=e.H+3), rings=q('.w-rings').children.length;
    const out=[vis('.s-wet'),n,img,inside,rings]; for(let i=0;i<4;i++){ __add+=20*6e4; wx(63,70); sky().update(); } const b=area(); wx(2,30); sky().update(); const dry0=[vis('.s-wet'),q('.w-rings').children.length,q('.s-fall').children.length]; __add+=60*6e4; wx(2,30); sky().update(); const c=area(); __add+=70*6e4; wx(2,30); sky().update(); return [...out,a,b,c,dry0,vis('.s-wet')]`);
  ok(r[0] && r[1] === 3 && r[2] >= 1 && r[3] && r[4] >= 3, t('bei Regen Pfützen auf der Wiese, Pflanzen gespiegelt, Tropfenkreise'), r);
  ok(r[6] > r[5] && r[8][0] && !r[8][1] && !r[8][2] && r[7] < r[6] && r[9] === false, t('Pfützen wachsen und trocknen nach dem Regen'), r);
  // Sonne und Mond im Wasser: genau dann, wenn sie dahinter stehen
  r = await p.ev(H + `while(sky().playing) await w(100); localStorage.removeItem('rhythmus.wet'); const day=[], night=[]; for(let m=0;m<24*60;m+=10){ at(3,4); __add+=m*6e4; wx(61,60); localStorage.setItem('rhythmus.wet',JSON.stringify({from:Date.now()-36e5,last:Date.now(),level:1})); sky().update(); const e=sky(), on=e.svg.dataset.body, seen=vis('.w-body')&&+q('.w-body').style.opacity>.9; const tr=/([-\\d.]+) /.exec(q(on==='sun'?'.s-sun':'.s-moon').getAttribute('transform')); const over=on!=='hidden'&&e.puddles.some(x=>Math.abs(x.x-tr[1])<x.rx); (on==='sun'?day:night).push([over,seen,on]); }
    const bad=[...day,...night].filter(x=>x[0]&&!x[1]).length, hid=night.filter(x=>x[2]==='hidden'&&x[1]).length; return [day.filter(x=>x[1]).length,night.filter(x=>x[1]).length,bad,hid]`);
  ok(r[0] > 5 && r[1] > 0 && !r[2] && !r[3], t('Sonne und Mond spiegeln sich, wenn sie dahinter stehen, sonst nicht'), r);
  await p.ev(H + `at(3,11,20); wx(63,70); localStorage.setItem('rhythmus.wet',JSON.stringify({from:Date.now()-72e5,last:Date.now(),level:2})); sky().update();`); await sleep(6500); await p.shot(`${SHOTS}regen-${w}-pfuetzen.png`);
  // Schnee macht keine Pfützen
  r = await p.ev(H + `localStorage.removeItem('rhythmus.wet'); wx(73,90); sky().update(); return vis('.s-wet')`); ok(r === false, t('bei Schnee keine Pfützen'));
  // Abendrot: rote Sonne, Strahlen, Wolken und Himmel warm. Mittags nichts davon
  r = await p.ev(H + `const look=()=>[+q('.s-beams').style.opacity, q('.s-disc').style.fill, sky().svg.querySelectorAll('linearGradient stop')[2].getAttribute('stop-color')]; wx(1,10); at(3,12,20); sky().update(); const a=look(); at(3,16,10); sky().update(); await w(200); return [a,look()]`);
  ok(r[0][0] < 0.05 && r[1][0] > 0.5 && r[0][1] !== r[1][1], t('Abendrot nur am Horizont'), r); await p.shot(`${SHOTS}regen-${w}-abendrot.png`);
  ok(!p.errors.length, t('Konsole ohne Fehler'), p.errors); await p.shut();
};
try { await Promise.all([[412, 915, true, 'light'], [1920, 1080, false, 'dark']].map(one)); }
catch (e) { bad++; console.error(e); } finally { console.log(bad ? `\n${bad} FEHLER` : '\nalles ok'); await C.close(); srv.close(); setTimeout(() => process.exit(bad ? 1 : 0), 1200); }
