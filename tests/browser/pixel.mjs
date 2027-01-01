// Pixelstil mit flüssiger Bewegung in der Beta: „Heute“ und Insel. Die Hauptversion behält ihr Bild. node tests/browser/pixel.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { serve, chrome, sleep, SEED, ROOT, SHOTS } from './browser.mjs';
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'rh-pixel-'));
const copy = (to) => fs.cpSync(ROOT, to, { recursive: true, filter: (s) => !/[\\/](\.git|\.github|\.claude|tests)([\\/]|$)/.test(s.slice(ROOT.length)) });
copy(DIR); copy(path.join(DIR, 'beta'));
const srv = await serve(DIR), C = await chrome();
let bad = 0; const ok = (c, m, x = '') => { if (!c) bad++; console.log(c ? '✓' : '✗ FEHLER', m, c ? '' : JSON.stringify(x)); };
const clock = `{const RD=Date; const t0=performance.now(); const base=new RD(2027,0,3,12,20).getTime(); window.__add=0; Date=class extends RD{constructor(...a){a.length?super(...a):super(Date.now())} static now(){return Math.floor(base+__add+performance.now()-t0)}}; const f=window.fetch; window.fetch=(u,o)=>/open-meteo/.test(u)?Promise.reject(new Error('Test')):f(u,o);}`;
const H = `const w=ms=>new Promise(r=>setTimeout(r,ms)); const S=await import('/beta/js/store.js'),P=await import('/beta/js/spiel.js'); const sky=()=>document.querySelector('sky-view'), q=s=>sky().querySelector(s), isle=()=>document.querySelector('#view spiel-insel');
  const K='rhythmicca-beta.'; const wx=(code,cloud)=>localStorage.setItem(K+'weather',JSON.stringify({at:'51.1,10.4',ts:Date.now(),code,cloud,temp:6})); const wet=(on=true)=>on?localStorage.setItem(K+'wet',JSON.stringify({from:Date.now()-72e5,last:Date.now(),level:2})):localStorage.removeItem(K+'wet');
  const at=(d,h,m=0)=>{__add+=new Date(2027,0,d,h,m).getTime()-Date.now()}; const data=c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data; const snap=e=>[...e.querySelectorAll('canvas:not(.p-cloud,.p-drops,.p-met,.p-bank)')].map(c=>{let h=7; const d=new Uint32Array(data(c).buffer); for(const v of d) h=(h*31+v)|0; return h}).join();
  const pos=e=>{const m=new DOMMatrix(getComputedStyle(e).transform); return [m.e,m.f]}; const frame=()=>new Promise(requestAnimationFrame);`;
const one = async ([w, h, mob, theme, dpr]) => {
  const t = (s) => `${w}: ${s}`, p = await C.page(w, h, mob); await p.S('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile: mob });
  await p.S('Page.addScriptToEvaluateOnNewDocument', { source: clock }); await p.go(`${srv.url}beta/`); await sleep(700);
  await p.ev(SEED.replaceAll("'/js/", "'/beta/js/").replaceAll('__N__', '0').replaceAll('__M__', '2') + `const F=await import('/beta/flowers/flowers.js'); S.setSettings({theme:'${theme}',place:{lat:51.1,lon:10.4,name:'Mitte'}}); S.setMeta({onboarded:true});
    for(let i=0;i<9;i++) S.put('tasks','f'+i,{id:'f'+i,title:'Fertig '+i,done:true,important:i%4===3,doneAt:Date.now()-6e4*(9-i),flower:(i%4===3?F.TREES:F.FLOWERS)[i%3].id});
    for(let i=0;i<50;i++) S.put('tasks','g'+i,{id:'g'+i,title:'x',done:true,important:i%5===0,doneAt:Date.now()-864e5*3,createdAt:1,flower:i%5?F.FLOWERS[i%6].id:F.TREES[i%3].id});
    localStorage.setItem('rhythmicca-beta.weather',JSON.stringify({at:'51.1,10.4',ts:Date.now(),code:63,cloud:70,temp:4})); const P=await import('/beta/js/spiel.js'); P.board(); P.board().basket.flatMap(g=>g.items).slice(0,45).forEach((x,i)=>P.place(x.key,(i*7)%10,(i*3+Math.floor(i/10)*2)%10));`);
  await sleep(300); await p.S('Page.reload'); await sleep(3200);

  // Raster: Jeder Bildpunkt fällt auf ganze Gerätepixel, und alles hat dieselbe Punktgröße, auch Pflanzen und Wetter
  let r = await p.ev(H + `sky().scrollIntoView({block:'center'}); wet(); sky().update(); await w(200); const e=sky(), P0=e.P*devicePixelRatio, c=[...e.querySelectorAll('canvas')], size=c.map(x=>parseFloat(x.style.width)/x.width*devicePixelRatio);
    const box=q('.p-air').getBoundingClientRect(), fl=[...e.querySelectorAll('.fl')].map(f=>{const b=f.getBoundingClientRect(); return Math.max(...[(b.left-box.left)/e.P,(b.top-box.top)/e.P].map(v=>Math.abs(v-Math.round(v))))});
    return [Math.abs(P0-Math.round(P0))<1e-6, size.every(x=>Math.abs(x-P0)<1e-3), c.every(x=>getComputedStyle(x).imageRendering==='pixelated'), Math.max(...fl), e.querySelectorAll('svg:not(.s-pause svg)').length, c.length]`);
  ok(r[0] && r[1] && r[2] && r[3] < 0.06 && !r[4] && r[5] > 8, t('„Heute“: alles im selben Raster, scharf, nichts Glattes mehr'), r);
  ok(await p.ev(H + `const b=sky().getBoundingClientRect(), a=q('.p-air').getBoundingClientRect(); return a.left<=b.left+.5&&a.top<=b.top+.5&&a.right>=b.right-.5&&a.bottom>=b.bottom-.5&&document.documentElement.scrollWidth<=innerWidth`), t('das Bild füllt die ganze Fläche'));
  // Regen und Wolken bewegen sich in jedem Bild, auch um Bruchteile eines groben Punkts
  const glide = `const go=async(e,n=30)=>{const v=[]; for(let i=0;i<n;i++){ await frame(); v.push(pos(e).join()); } return new Set(v).size/n};`;
  r = await p.ev(H + glide + `const d=q('.p-drops'); return [await go(d), await go(q('.p-cloud')), q('.p-front').querySelectorAll('.p-drops').length, d.getAnimations()[0]?.animationName]`);
  ok(r[0] > 0.9 && r[1] > 0.9 && r[2] === 2 && r[3] === 'p-fall', t('Regen und Wolken gleiten mit voller Bildrate'), r);
  // Nahtlos: Das letzte Bild des Durchlaufs gleicht dem ersten
  r = await p.ev(H + `return [...sky().querySelectorAll('.p-drops')].map(c=>{const W=sky().cols,h=sky().rows,dx=c.width-W,g=c.getContext('2d'),a=g.getImageData(0,h,W,h).data,b=g.getImageData(dx,0,W,h).data; let n=0,f=0; for(let i=3;i<a.length;i+=4){ if(a[i]) f++; if(!!a[i]!==!!b[i]) n++; } return [n,f>20]})`);
  ok(r.every((x) => x[0] === 0 && x[1]), t('Regen ohne Naht'), r);
  // Pfützen: Spiegelbild gleich groß und unverzerrt, Wasser wechselt in wenigen Einzelbildern, Pfützen selbst bleiben stehen
  r = await p.ev(H + `const e=sky(), pools=e.pools, seen=new Set(); let n=0, last; const t0=performance.now(); const kinds=pools.map(x=>x.kind); while(performance.now()-t0<1500){ await frame(); const s=snap(e); if(s!==last){n++; last=s;} } const same=e.pools.every((x,i)=>x.kind===kinds[i]);
    const big=pools.map(q=>{const d=q.mirror.getContext('2d').getImageData(0,0,q.w+4,q.h).data; let c=0; for(let i=3;i<d.length;i+=4) if(d[i]) c++; return c}); return [pools.length, n, same, big.some(x=>x>20), pools.every(x=>x.kind.filter(v=>v>2).length>20)]`);
  ok(r[0] === 3 && r[1] >= 5 && r[1] <= 16 && r[2] && r[3] && r[4], t('Pfützen: Wasser schimmert in wenigen Einzelbildern, der Umriss bleibt'), r);
  await p.shot(`${SHOTS}pixel-${w}-regen.png`);
  // Auffrischen ohne Änderung fasst nichts an
  r = await p.ev(H + `while(sky().playing) await w(100); const real=Date.now, out=[]; for(const h of [12,16,23]) for(const code of [63,1,95,73]){ at(3,h,10); const now=real(); Date.now=()=>now; wx(code,70); wet(); sky().update(); await w(20); sky().update(); const e=sky(), cl=q('.p-cloud'), base=e.base, n=[], o=new MutationObserver(m=>n.push(...m)); o.observe(e.closest('.card'),{subtree:true,childList:true,attributes:true,characterData:true}); e.update(); await w(20); n.push(...o.takeRecords()); o.disconnect(); if(n.length||e.base!==base||q('.p-cloud')!==cl) out.push([h,code,n.length,n[0]?.target.className,n[0]?.attributeName]); Date.now=real; } return out`);
  ok(!r.length, t('Auffrischen ohne Änderung lässt das Bild unberührt'), r);
  // Regen beginnt: Die Pfützen wachsen genau einmal
  r = await p.ev(H + `wet(false); at(3,12,40); wx(1,20); sky().update(); const dry=!sky().wet; const area=()=>(sky().pools||[]).reduce((a,x)=>a+x.kind.filter(v=>v>1).length,0); wx(63,70); sky().update(); await w(500); const a=area(); await w(4200); const b=area(); let least=b; for(let i=0;i<4;i++){ sky().update(); await w(150); least=Math.min(least,area()); } return [dry,a,b,least]`);
  ok(r[0] && r[1] < r[2] * 0.6 && r[2] > 200 && r[3] >= r[2], t('bei neuem Regen wachsen sie genau einmal'), r);
  // Sonne und Mond: unter dem Horizont nie zu sehen, und nichts springt
  r = await p.ev(H + `const wrong=[], out=[0,0]; for(const place of [{lat:51.1,lon:10.4,name:'a'},{lat:-33.9,lon:151.2,name:'b'}]){ S.setSettings({place}); await w(60); let old=null; for(let i=0;i<48*12;i++){ __add=i*3e5; const e=sky(); e.update(); const d=e.disc, s=e.s; if(!!d!==(s.day||s.alt>=-0.833)) wrong.push(['sichtbar',i]); const show=d?Math.max(0,Math.min(2*d.r+1,e.hor+1-(d.y-d.r))):0; if(d) out[d.day?0:1]++; if(d&&d.y-d.r<-1) wrong.push(['oben',i,d.y]); const body=s.day; if(old&&old.body===body&&Math.abs(show-old.show)>12) wrong.push(['springt',i,old.show,show]); old={body,show}; } } __add=0; S.setSettings({place:{lat:51.1,lon:10.4,name:'Mitte'}}); await w(200); return [wrong.slice(0,4),wrong.length,...out]`);
  ok(!r[1] && r[2] > 200 && r[3] > 80, t('Sonne und Mond auf ihrer Bahn, kein Sprung'), r);
  // Nacht: Sternschnuppen, blinzelnde Sterne. Pause hält alles an.
  r = await p.ev(H + glide + `at(3,23,20); wx(0,10); wet(false); sky().update(); await w(150); const n=new Set(), t0=performance.now(); while(performance.now()-t0<1500){ await frame(); n.add(snap(sky())); } const met=sky().querySelectorAll('.p-met').length; q('.s-pause').click(); await w(200); const a=snap(sky()), c=pos(q('.p-cloud')).join(); await w(600); const held=a===snap(sky())&&c===pos(q('.p-cloud')).join(); q('.s-pause').click(); await w(100); return [n.size,met,held,await go(q('.p-cloud'))]`);
  ok(r[0] > 3 && r[0] <= 16 && r[1] >= 4 && r[2] && r[3] > 0.9, t('Nacht: Sterne blinzeln, Sternschnuppen, Pause hält alles an'), r); await p.shot(`${SHOTS}pixel-${w}-nacht.png`);
  r = await p.ev(H + `at(3,18,20); dispatchEvent(new Event('rhythmus:refresh')); await w(500); const m=document.querySelector('px-meteors'); return [!!m, m?.querySelectorAll('.p-met').length, document.documentElement.scrollWidth<=innerWidth]`);
  ok(r.join() === 'true,6,true', t('Hinweis auf Sternschnuppen im selben Stil'), r);

  // Insel: Tiere gleiten, Insel und Pflanzen werden dafür nicht neu gemalt
  r = await p.ev(H + glide + `at(3,12,30); wx(63,70); location.hash='#/spiel'; await w(1200); const e=isle(), g=e.cv.getContext('2d'); let paints=0; const real=g.clearRect; g.clearRect=(...a)=>{paints++; real.apply(g,a)}; const seen=new Map(), t0=performance.now(); let sub=false; const most=()=>Math.max(0,...[...seen.values()].map(s=>s.size)); while(performance.now()-t0<2500||(most()<20&&performance.now()-t0<15000)){ await frame(); for(const a of e.fauna){ const k=a.a.id; if(!seen.has(k)) seen.set(k,new Set()); seen.get(k).add(a.x+','+a.y); if(a.x%1||a.y%1) sub=true; } } g.clearRect=real; return [most(),sub,paints,await go(e.querySelector('.p-drops')),e.zoo.width===e.W*e.zoom,[...e.querySelectorAll('canvas')].every(c=>getComputedStyle(c).imageRendering==='pixelated')]`);
  ok(r[0] >= 20 && r[1] && r[2] === 0 && r[3] > 0.9 && r[4] && r[5], t('Insel: Tiere und Regen gleiten, der Rest bleibt unberührt'), r); await p.shot(`${SHOTS}pixel-${w}-insel.png`);
  // Was vor einem Tier steht, verdeckt es
  r = await p.ev(H + `const e=isle(), tree=[...e.stood].filter(t=>t.p.kind==='tree').sort((a,b)=>b.z-a.z)[0], a=e.fauna.find(t=>!t.lift)||e.fauna[0]; if(!tree||!a) return 'fehlt'; const [mx,my]=e.mid(tree.p.c,tree.p.r), real=e.awake; const put=(z)=>{ e.awake=()=>[{...a,z,x:mx-(a.w>>1),y:my-44,foot:[mx,my-8],lift:0}]; e.last=null; e.animals(performance.now(),0); const s=e.zoom; return e.zoo.getContext('2d').getImageData((mx-a.w/2|0)*s,(my-44)*s,a.w*s,a.pic.height*s).data; }; const front=put(tree.z+1), behind=put(tree.z-1), cv=e.cv.getContext('2d').getImageData(mx-(a.w>>1),my-44,a.w,a.pic.height).data; let same=0,all=0,diff=0; const s=e.zoom; for(let y=0;y<a.pic.height;y++) for(let x=0;x<a.w;x++){ const i=(y*a.w+x)*4, j=(y*s*a.w*s+x*s)*4; if(behind[j+3]>250){ all++; if(Math.abs(behind[j]-cv[i])<6&&Math.abs(behind[j+1]-cv[i+1])<6) same++; } if(front[j]!==behind[j]) diff++; } delete e.awake; e.paint(); return [all,same,diff]`);
  ok(r[0] > 15 && r[1] / r[0] > 0.9 && r[2] > 5, t('ein Baum verdeckt, was hinter ihm läuft'), r);
  // Weniger Bewegung: beides steht still
  await p.S('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  r = await p.ev(H + `dispatchEvent(new Event('rhythmus:refresh')); await w(400); const a=snap(isle())+pos(isle().querySelector('.p-cloud')); await w(700); const one=a===snap(isle())+pos(isle().querySelector('.p-cloud')); location.hash='#/heute'; await w(700); wet(); sky().update(); await w(100); const b=snap(sky())+pos(q('.p-drops')); await w(700); return [one,b===snap(sky())+pos(q('.p-drops'))]`);
  ok(r.join() === 'true,true', t('bei „weniger Bewegung“ steht alles still'), r); await p.S('Emulation.setEmulatedMedia', { features: [] });
  ok(!p.errors.length, t('Konsole ohne Fehler'), p.errors);
  // Hauptversion unverändert
  await p.go(srv.url); await sleep(900); r = await p.ev(`const e=document.querySelector('sky-view'); return [!!e?.querySelector('.s-hill'),!!e?.querySelector('canvas'),!!document.querySelector('px-meteors')]`);
  ok(r.join() === 'true,false,false', t('die Hauptversion behält ihren Himmel'), r); await p.shut();
};
try { await Promise.all([[412, 915, true, 'light', 2.625], [1920, 1080, false, 'dark', 1]].map(one)); }
catch (e) { bad++; console.error(e); } finally { console.log(bad ? `\n${bad} FEHLER` : '\nalles ok'); await C.close(); srv.close(); fs.rmSync(DIR, { recursive: true, force: true }); setTimeout(() => process.exit(bad ? 1 : 0), 1200); }
