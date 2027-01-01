// Das Spiel in der Beta: pflanzen, umsetzen, Tiere, Woche, Schalter. In der Hauptversion ist nichts davon zu sehen.
// node tests/browser/spiel.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { serve, chrome, sleep, SEED, ROOT, SHOTS } from './browser.mjs';
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'rh-spiel-'));
const copy = (to) => fs.cpSync(ROOT, to, { recursive: true, filter: (s) => !/[\\/](\.git|\.github|\.claude|tests)([\\/]|$)/.test(s.slice(ROOT.length)) });
copy(DIR); copy(path.join(DIR, 'beta'));
const srv = await serve(DIR); const C = await chrome();
let bad = 0; const ok = (c, m, x = '') => { if (!c) bad++; console.log(c ? '✓' : '✗ FEHLER', m, c ? '' : JSON.stringify(x)); };
const clock = (hour) => `{const RD=Date; const t0=performance.now(); const base=new RD(2026,5,18,${hour},0).getTime(); Date=class extends RD{constructor(...a){a.length?super(...a):super(Date.now())} static now(){return Math.floor(base+performance.now()-t0)}};}`;
const H = `const S=await import('/beta/js/store.js'),L=await import('/beta/js/logic.js'),T=await import('/beta/js/time.js'),P=await import('/beta/js/spiel.js'); const w=ms=>new Promise(r=>setTimeout(r,ms)); const $=(q,e=document)=>e.querySelector(q),$$=(q,e=document)=>[...e.querySelectorAll(q)]; const dlg=()=>$('dialog[open]');
  const isle=()=>$('#view spiel-insel'), line=()=>$('.ga-line').textContent.trim(), n=()=>P.board().placed.size;
  const pos=(c,r,up=0)=>{const e=isle(),[x,y]=e.client(c,r); return [x,y-up*e.cv.clientHeight/e.H]};
  const tap=async(c,r,up)=>{const [x,y]=pos(c,r,up); isle().dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:x,clientY:y,detail:1})); await w(120)};
  const whole=()=>{const e=isle(), c=new OffscreenCanvas(e.W,e.H), g=c.getContext('2d'); for(const l of [e.view.sky,e.view.land,e.cv,e.zoo]) g.drawImage(l,0,0,e.W,e.H); return g}; // feste Ebenen zusammengesetzt
  const choose=async(id)=>{$('[data-act=choose][data-id="'+id+'"]').click(); await w(80)};`;
const DATA = `const now=Date.now(), day=864e5; const add=(id,o)=>S.put('tasks',id,{id,title:o.title||id,dur:30,important:false,done:true,doneAt:now-3600e3,createdAt:1,...o});
  ['tulpe','klatschmohn','kornblume','lavendel','sonnenblume','osterglocke'].forEach((f,i)=>{for(let k=0;k<4;k++) add('f'+i+k,{flower:f,title:['Anruf','Wäsche','Einkauf','Brief'][k],doneAt:now-3600e3-k*day})});
  for(let i=0;i<7;i++) add('e'+i,{important:true,title:'Steuer '+i,flower:['eiche','birke','fichte'][i%3]});
  S.put('tasks','viel',{id:'viel',title:'Umzug',dur:30,done:false,createdAt:1,...Object.fromEntries(Array.from({length:14},(_,i)=>['sub_s'+i,{title:'Kiste '+i,n:i,done:true,doneAt:now-7200e3,flower:['wiesengras','wollgras','zittergras'][i%3]}]))});`;

const one = async ([w, h, mob, theme, dpr, hour]) => {
  const t = (s) => `${w}: ${s}`, p = await C.page(w, h, mob); await p.S('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile: mob });
  await p.S('Page.addScriptToEvaluateOnNewDocument', { source: clock(hour) });
  await p.go(`${srv.url}beta/`); await sleep(700);
  await p.ev(SEED.replaceAll("'/js/", "'/beta/js/").replaceAll('__N__', '1').replaceAll('__M__', '4') + `S.setSettings({theme:'${theme}'}); S.setMeta({onboarded:true});` + DATA);
  await sleep(300); await p.ev(`location.hash='#/spiel'`); await sleep(200); await p.S('Page.reload'); await sleep(1100);
  let r;
  r = await p.ev(H + `const b=$('canvas',isle()).getBoundingClientRect(); return [$('#view h1').textContent,$$('.tabbar a').length,$$('.tabbar a').every(a=>a.scrollWidth<=a.clientWidth+1),line(),n(),$$('.ga-animals li.on').length,$$('.ga-pick button').length,Math.abs(b.width*devicePixelRatio/$('canvas',isle()).width-isle().zoom)<.01&&isle().zoom>=(innerWidth<800?3:2),b.left>=0&&b.right<=innerWidth,document.documentElement.scrollWidth<=innerWidth]`);
  ok(r.slice(0, 4).join() === `Spiel,6,true,Wähle eine Pflanze aus dem Korb.` && r[4] === 0 && r[5] === 0 && r[6] === 12 && r.slice(7).every(Boolean), t('eigener Menüpunkt, karge Insel, voller Korb, scharf und ganz im Bild'), r);
  r = await p.ev(H + `const v=q=>{const e=$(q); return !!e&&e.getClientRects().length>0}; return [v('.tabbar'),v('.side nav')||v('#side-nav')]`); ok(r[0] === mob && r[1] === !mob, t('nur eine Menüleiste'), r); await p.shot(`${SHOTS}spiel-${w}-a.png`);
  if (mob) { // auch mit einer breiten Schrift (Verdana, auf GitHub DejaVu) passt jedes Wort in die Leiste
    r = await p.ev(H + `const bar=$('.tabbar'); bar.style.fontFamily='Verdana,"DejaVu Sans"'; const a=$$('a',bar), b=bar.getBoundingClientRect(); const o=[a.every(x=>x.scrollWidth<=x.clientWidth+1),a.every(x=>{const q=x.getBoundingClientRect(); return q.left>=b.left&&q.right<=b.right}),a.map(x=>Math.round(x.getBoundingClientRect().width)).join(' ')]; return o`);
    ok(r[0] && r[1], t('die Leiste passt auch mit breiter Schrift'), r); await p.shot(`${SHOTS}spiel-${w}-f.png`); await p.ev(`document.querySelector('.tabbar').style.fontFamily=''`);
  }
  // Pflanzen: Art wählen, Feld antippen
  r = await p.ev(H + `await choose('tulpe'); const a=isle().getAttribute('plan'); await tap(4,4); const b=[n(),line()]; await tap(4,4); return [a,...b,n(),$('.ga-pick .on b')?.textContent]`);
  ok(r[0] === 'tulpe' && r[1] === 1 && /^Gepflanzt für: .*Rückgängig$/.test(r[2]) && r[3] === 1 && r[4] === '3', t('Tulpe gepflanzt, besetztes Feld bleibt, wie es ist'), r);
  r = await p.ev(H + `if(dlg()){$('[data-act=__close]',dlg()).click(); await w(350)} const back=$('[data-act=undo]'); if(!back) return 'kein Rückgängig'; back.click(); await w(80); return n()`); ok(r === 0, t('Rückgängig'), r);
  r = await p.ev(H + `await tap(0,0); await tap(9,9); await tap(0,9); const first=[line(),$('.ga-pick .on')?.dataset.id]; await choose('tulpe'); await tap(9,0); return [n(),[...P.board().placed.keys()].join(' '),$('.ga-pick .on')?.dataset.id,...first]`);
  ok(r[0] === 4 && r[1].split(' ').sort().join(' ') === '0,0 0,9 9,0 9,9' && !r[2] && /^Ein neues Tier ist da!/.test(r[3]) && !r[4], t('alle vier Ecken treffen genau, danach ist diese Art aufgebraucht'), r);
  // Entdecken: erst nur ein Umriss, nach dem Antippen auf der Insel in Farbe, dann der Steckbrief
  r = await p.ev(H + `return [$$('.ga-animals li.on').length,$$('.ga-animals li.here').length,$('.ga-animals li').textContent,$$('.ga-animals button').length]`);
  ok(r.join() === '0,1,?da, tagsüber,0', t('der Marienkäfer ist da, aber noch ein Umriss'), r);
  const hunt = (id) => `await w(200); const e=isle(), a=e.drawn.find(x=>x.a?.id==='${id}'); if(!a) return 'nicht unterwegs'; const b=e.cv.getBoundingClientRect(),k=b.width/e.W; e.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:b.left+(a.x+a.w/2)*k,clientY:b.top+(a.y+a.pic.height/2)*k,detail:1})); await w(250);`;
  r = await p.ev(H + hunt('marienkaefer') + `return [line(),$('.ga-animals li.on b')?.textContent]`); ok(r.join() === 'Marienkäfer entdeckt!Steckbrief,Marienkäfer', t('angetippt und entdeckt'), r);
  r = await p.ev(H + `$('.ga-animals li.on button').click(); await w(350); const d=dlg(); return [$('h2',d).textContent,$('dl',d).textContent,$$('li',d).length,$('a',d).href,d.scrollWidth<=d.clientWidth]`);
  ok(r[0] === 'Marienkäfer' && /Magalles GrüneKommt ab3 PflanzenUnterwegstagsüberEntdeckt.*Juni/.test(r[1]) && r[2] === 3 && /nabu\.de/.test(r[3]) && r[4], t('Steckbrief mit Spiel und Natur'), r); await p.shot(`${SHOTS}spiel-${w}-g.png`);
  r = await p.ev(H + `$('[data-act=__close]',dlg()).click(); await w(350);` + hunt('marienkaefer') + `const o=!!dlg(); if(o) $('[data-act=__close]',dlg()).click(); await w(350); return o`); ok(r === true, t('noch einmal antippen öffnet den Steckbrief'), r);
  // Ansehen und umpflanzen: Tipp auf die Blüte, nicht nur auf den Boden
  r = await p.ev(H + `await w(100); await tap(9,9,13); await w(350); const d=dlg(); if(!d) return ['kein Fenster']; const o=[$('h2',d).textContent,$('.ga-info p',d).textContent]; return o`);
  ok(/Anruf|Wäsche|Einkauf|Brief/.test(r[0]) && /^TulpeGeschafft am .*Juni/.test(r[1]), t('Blüte antippen zeigt, wofür sie steht'), r); await p.shot(`${SHOTS}spiel-${w}-b.png`);
  r = await p.ev(H + `const m=$('[data-act=move]',dlg()).textContent; $('[data-act=move]',dlg()).click(); await w(450); const a=line(); await tap(6,6); return [m,a,P.board().placed.has('9,9'),P.board().placed.has('6,6'),n()]`);
  ok(r.join() === 'Umpflanzen,Wohin soll Tulpe?Abbrechen,false,true,4', t('umgepflanzt'), r);
  r = await p.ev(H + `await tap(6,6); await w(350); $('[data-act=back]',dlg()).click(); await w(450); return [n(),P.board().animals.length]`); ok(r.join() === '3,1', t('zurück in den Korb, das Tier bleibt'), r);
  // Mit der Tastatur
  r = await p.ev(H + `await choose('lavendel'); isle().focus(); const k=x=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:x,bubbles:true,cancelable:true})); k('ArrowRight'); k('ArrowDown'); const a=isle().getAttribute('aria-label'); k('Enter'); await w(150); return [a,P.board().placed.get('5,5')?.plant.id,document.activeElement===isle()]`);
  ok(/Feld 6, 6: frei/.test(r[0]) && r[1] === 'lavendel' && r[2], t('pflanzen mit der Tastatur'), r); await p.ev(H + `if(!isle().getAttribute('plan')) await choose('lavendel'); isle().aim({c:6,r:3})`); await p.shot(`${SHOTS}spiel-${w}-c.png`); await p.ev(H + `await choose('lavendel')`);
  r = await p.ev(H + `const fehlt=38-P.board().placed.size; return [fehlt>1&&$('.ga-land span')?.textContent==='Noch '+fehlt+' Pflanzen bis zu neuem Land',!!$('[data-act=grow]')]`); ok(r.join() === 'true,false', t('zeigt, wie weit es noch ist'), r);
  // Viel pflanzen: Wiese, Wald, alle Tiere
  await p.ev(H + `const spots=[[2,2],[7,1],[1,6],[3,7],[8,4],[5,1],[6,8]]; let i=0; const all=()=>P.board().basket.flatMap(g=>g.items); for(const x of all().filter(x=>x.kind==='tree')) P.place(x.key,...spots[i++]);
    let f=0; for(const x of all().filter(x=>x.kind!=='tree')){ while(f<100&&(P.board().placed.has((f*37%100%10)+','+Math.floor((f*37%100)/10)))) f++; P.place(x.key,f*37%100%10,Math.floor((f*37%100)/10)); } dispatchEvent(new Event('rhythmus:refresh')); await w(1200);`);
  r = await p.ev(H + `return [P.board().animals.length,$$('.ga-animals li.on, .ga-animals li.here').length,$('.ga-side .card').textContent.trim(),line()]`); ok(r[0] === 8 && r[1] === 8 && /^Korb\s*Leer/.test(r[2]), t('alle acht Tiere, Korb leer'), r); await p.shot(`${SHOTS}spiel-${w}-d.png`);
  r = await p.ev(H + `const snap=()=>whole().getImageData(0,0,isle().W,isle().H).data.join(); const a=snap(); await w(1500); return a!==snap()`); ok(r, t('die Tiere bewegen sich'));
  // Hintergründe durchwählen
  r = await p.ev(H + `const o=[], px=()=>{const g=whole(); return [...g.getImageData(3,3,1,1).data].join(' ')+'|'+[...g.getImageData(3,isle().H-3,1,1).data].join(' ')}; for(let i=0;i<5;i++){ o.push([$('.ga-scene').textContent.trim(),px()]); $('.ga-scene').click(); await w(200); } return o`);
  ok(r.map((x) => x[0]).join() === 'Meer,Hügel,Berge,Wolken,Schlicht' && new Set(r.map((x) => x[1])).size === 5 && r[4][1] === '0 0 0 0|0 0 0 0', t('fünf Hintergründe'), r);
  r = await p.ev(H + `const e=isle(), d=e.disc, b=e.cv.getBoundingClientRect(), k=b.width/e.W; if(!d) return 'kein Gestirn'; e.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:b.left+d.x*k,clientY:b.top+Math.max(1,d.y-d.r+1)*k,detail:1})); await w(100); return line()`);
  ok(hour === 14 ? /^Sonne, Untergang um 21:\d\d$/.test(r) : /Mond|Sichel|Viertel|kein Gestirn/i.test(r), t('Sonne oder Mond wie auf Heute'), r);
  await p.S('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }); await p.ev(`dispatchEvent(new Event('rhythmus:refresh'))`); await sleep(300);
  r = await p.ev(H + `const snap=()=>whole().getImageData(0,0,isle().W,isle().H).data.join(); const a=snap(); await w(900); return a===snap()`); ok(r, t('bei „weniger Bewegung“ steht das Bild still'));
  await p.S('Emulation.setEmulatedMedia', { features: [] });
  // Neues Land: sobald gut ein Drittel bewachsen ist, hier 45 von 100 Feldern
  r = await p.ev(H + `return [P.board().placed.size,!!$('.ga-land'),!!$('[data-act=grow]')]`); ok(r.join() === '45,false,true', t('genug gewachsen: neues Land ist da'), r);
  await p.ev(H + `const now=Date.now(); for(let i=0;i<34;i++) S.put('tasks','n'+i,{id:'n'+i,title:'Neu '+i,dur:30,important:false,done:true,doneAt:now-3600e3,createdAt:1,flower:'tulpe'}); dispatchEvent(new Event('rhythmus:refresh')); await w(300);`);
  const plot = (x, y) => `{const e=isle(),[X,Y]=e.client(${x}*5+2,${y}*5+2); e.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:X,clientY:Y,detail:1})); await w(200)}`;
  r = await p.ev(H + `$('[data-act=grow]').click(); await w(200); return [line(),isle().open.length]`); ok(r.join() === 'Wo soll das neue Land hin?Abbrechen,8', t('acht Plätze zur Auswahl'), r); await p.shot(`${SHOTS}spiel-${w}-h.png`);
  r = await p.ev(H + plot(2, 2) + `const a=P.board().fields; $('[data-act=stop]')?.click(); await w(100); $('[data-act=grow]')?.click(); await w(100);` + plot(-1, 0) + `const b=P.board().fields, c=line(); $('[data-act=undo]').click(); await w(150); return [a,b,c,P.board().fields]`);
  ok(r.join() === '100,125,Deine Insel ist gewachsen! Rückgängig,100', t('Land anlegen und zurücknehmen'), r);
  r = await p.ev(H + `$('[data-act=grow]').click(); await w(150);` + plot(2, 0) + `await w(1200); await choose('tulpe'); await tap(12,3); return [P.board().placed.get('12,3')?.plant.id,$('.ga-land span').textContent,document.documentElement.scrollWidth<=innerWidth]`);
  ok(r.join() === 'tulpe,Noch 1 Pflanze bis zu neuem Land,true', t('auf dem neuen Land gepflanzt'), r); await p.shot(`${SHOTS}spiel-${w}-i.png`);
  // Sehr groß: seitlich ziehen, und danach zählt das Loslassen nicht als Antippen
  r = await p.ev(H + `const k='rhythmicca-beta.spiel', s=JSON.parse(localStorage.getItem(k)), keep=JSON.stringify(s); s.land=[[2,0],[3,0],[4,0],[0,2],[0,3],[0,4]]; localStorage.setItem(k,JSON.stringify(s)); dispatchEvent(new StorageEvent('storage',{key:k,newValue:JSON.stringify(s)})); dispatchEvent(new Event('rhythmus:refresh')); await w(300);
    const e=isle(), b=e.cv.getBoundingClientRect(), y=b.top+b.height/2, x=b.left+b.width/2, before=e.client(0,0)[0], n0=n(), f=(t,X,o)=>e.dispatchEvent(new PointerEvent(t,{bubbles:true,clientX:X,clientY:y,pointerId:1,button:0,buttons:1,...o})); e.setPointerCapture=()=>{}; f('pointerdown',x); f('pointermove',x-30); f('pointermove',x-60); f('pointerup',x-60); e.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,clientX:x-60,clientY:y,detail:1})); await w(150);
    const o=[e.slack,Math.round(before-isle().client(0,0)[0]),n()-n0,!!dlg(),document.documentElement.scrollWidth<=innerWidth]; localStorage.setItem(k,keep); dispatchEvent(new StorageEvent('storage',{key:k,newValue:keep})); dispatchEvent(new Event('rhythmus:refresh')); return o`);
  ok(mob ? r[0] > 0 && Math.abs(r[1] - 60) < 3 && r[2] === 0 && !r[3] && r[4] : r[4] && !r[3], t('große Insel lässt sich ziehen'), r);
  await p.ev(H + `$('[data-act=stop]')?.click()`);
  // Woche: Insel statt Wiese
  await p.ev(`location.hash='#/woche'`); await sleep(900);
  r = await p.ev(H + `const m=$('.meadow'); m.scrollIntoView({block:'end'}); await w(300); return [$('h2',m).textContent,!!$('spiel-insel canvas',m),!!$('.mw-land',m),/geschafft/.test($('.mw-head p',m).textContent),document.documentElement.scrollWidth<=innerWidth]`);
  ok(r.join() === 'Deine Insel,true,false,true,true', t('in der Woche steht die Insel statt der Wiese'), r); await p.shot(`${SHOTS}spiel-${w}-e.png`);
  r = await p.ev(H + `$('.meadow .ga-link').click(); await w(500); return location.hash`); ok(r === '#/spiel', t('Tipp auf die Insel öffnet das Spiel'), r);
  // Neu geholte Daten lassen die Insel stehen
  r = await p.ev(H + `const a=n(); localStorage.setItem('rhythmus.v1',localStorage.getItem('rhythmicca-beta.v1')); $('.beta-copy').click(); await w(300); $('dialog[open] [data-act=yes]').click(); return a`); await sleep(1500);
  ok(r === await p.ev(H + `return n()`) && r > 40, t('„Daten neu holen“ lässt die Insel stehen'), r);
  // Ausschalten
  await p.ev(`location.hash='#/einstellungen'`); await sleep(500);
  r = await p.ev(H + `$('[data-act=game]').click(); await w(200); const a=$$('.tabbar a').length; location.hash='#/spiel'; await w(300); const b=$('#view').dataset.view; location.hash='#/woche'; await w(500); return [a,b,!!$('.meadow .mw-land'),!!$('spiel-insel')]`);
  ok(r.join() === '5,heute,true,false', t('ausgeschaltet ist alles wie vorher'), r);
  ok(!p.errors.length, t('keine Fehler'), p.errors);
  // Hauptversion: nichts davon
  await p.go(srv.url); await sleep(700);
  r = await p.ev(`const a=document.querySelectorAll('.tabbar a').length; location.hash='#/spiel'; await new Promise(r=>setTimeout(r,300)); const b=document.querySelector('#view').dataset.view; location.hash='#/einstellungen'; await new Promise(r=>setTimeout(r,300)); return [a,b,!!document.querySelector('[data-act=game]')]`);
  ok(r.join() === '5,heute,false', t('in der Hauptversion gibt es kein Spiel'), r);
  await p.shut();
};
await Promise.all([[412, 915, true, 'dark', 2.625, 14], [360, 740, true, 'light', 3, 14], [1920, 1080, false, 'light', 1, 14], [2560, 1440, false, 'dark', 1, 23]].map(one));
await C.close(); srv.close(); fs.rmSync(DIR, { recursive: true, force: true }); console.log(bad ? `${bad} Fehler` : 'alles ok'); process.exit(bad ? 1 : 0);
