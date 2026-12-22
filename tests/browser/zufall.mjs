// Wildes Klicken auf der echten Oberfläche. node tests/browser/zufall.mjs [Sekunden] [Startzahl]
import { serve, chrome, sleep, SEED, ROOT, SHOTS } from './browser.mjs';
const repo = ROOT, secs = Number(process.argv[2] || 25), s0 = Number(process.argv[3] || 1);
const srv = await serve(repo), C = await chrome(); const OUT = SHOTS;
const clock = (d, h, m) => `{const RD=Date; const t0=performance.now(); const base=new RD(2026,11,${d},${h},${m}).getTime(); Date=class extends RD{constructor(...a){a.length?super(...a):super(Date.now())} static now(){return base+performance.now()-t0}};}`;
const RUN = (seed, ms) => `
 let x=(${seed}*7919)%2147483647; const rnd=()=>{x=(x*16807)%2147483647;return x/2147483647}; for(let i=0;i<5;i++)rnd();
 const pick=a=>a[Math.floor(rnd()*a.length)], ri=(a,b)=>a+Math.floor(rnd()*(b-a+1)), wait=ms=>new Promise(r=>setTimeout(r,ms));
 const bad=new Map(), hist=[]; let n=0; const note=(k,i='')=>{const e=bad.get(k)||{n:0,ex:[]};e.n++;if(e.ex.length<2)e.ex.push(i+' || '+hist.slice(-7).join(' > '));bad.set(k,e)};
 window.__note=note; addEventListener('error',e=>note('FEHLER '+e.message,(e.error?.stack||'').split('\\n')[1])); addEventListener('unhandledrejection',e=>note('ABGELEHNT '+(e.reason?.message||e.reason),(e.reason?.stack||'').split('\\n')[1]));
 const SKIP=/^(connect|syncNow|disconnect|locate|exportJson|importJson|ics|export|geminiKey|key|saveKey|reset|geminiForget|widgetHelp|file)$/;
 const vis=e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(e).visibility!=='hidden'&&!e.disabled};
 const LONG='Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft <b>x</b> & "Anführung" 👨‍👩‍👧‍👦';
 const vals=(el)=>{const t=el.localName==='time-field'?'time':el.localName==='date-field'?'date':el.type;
  if(t==='time')return pick(['00:00','00:10','03:55','04:00','07:30','12:00','23:59','']);
  if(t==='date')return pick(['2026-12-18','2026-12-24','2025-01-01','2027-02-28','2028-02-29','']);
  if(t==='number')return pick(['','0','1','5','7','37','60','480','99999','-5','0.5']);
  return pick(['','a','Yoga',LONG,'   ','<img src=x onerror=alert(1)>','😀'])};
 const t0=performance.now(); window.__acts={}; window.__titles=new Set(); const PLANT=${process.env.PLANT?1:0};
 const probe=(lbl)=>{ const last=(hist.at(-1)||'').split(/[:= ]/)[0]; window.__acts[last]=(window.__acts[last]||0)+1; const ti=document.querySelector('dialog[open] h2'); if(ti) window.__titles.add(ti.textContent.trim().slice(0,18)); if(PLANT&&n===20){document.querySelector('#view').insertAdjacentHTML('beforeend','<p style="width:3000px">NaN Min</p>');setTimeout(()=>{throw new Error('geplant')})}

  const W=innerWidth, dlg=[...document.querySelectorAll('dialog[open]')].at(-1);
  const de=document.documentElement; if(de.scrollWidth>W+1) {const o=[...document.querySelectorAll('#view *')].find(e=>e.getBoundingClientRect().right>W+2&&!e.closest('.g-scroll'));note('Seite zu breit @'+W+' '+location.hash+' '+(o?.className||''),de.scrollWidth+' '+(o?.outerHTML||'').slice(0,150))}
  if(dlg&&!dlg.classList.contains('closing')){const b=dlg.querySelector('.sheet-body'); if(b&&b.scrollWidth>b.clientWidth+1){const r0=b.getBoundingClientRect().right;const o=[...b.querySelectorAll('*')].find(e=>e.getBoundingClientRect().right>r0+1);note('Fenster zu breit @'+W+' '+(dlg.querySelector('h2')?.textContent||'').slice(0,20)+' '+(o?.className||o?.localName||''),b.scrollWidth+'>'+b.clientWidth+' '+(o?.outerHTML||'').slice(0,160))}
   const r=dlg.getBoundingClientRect(); if(!dlg.getAnimations().length&&(r.bottom>innerHeight+2||r.right>W+2||r.left<-2)) note('Fenster ragt hinaus @'+W,JSON.stringify(r))}
  const txt=(document.body.innerText||''); const m=/(.{0,30})(NaN|undefined|Invalid Date|\\[object )(.{0,20})/.exec(txt); if(m) note('Text '+m[2]+' '+location.hash,m[0]);
  if(document.querySelector('img[src="x"]')) note('HTML eingeschleust');
  for(const e of document.querySelectorAll('#view .card h2, #view .card .btn')) if(vis(e)&&e.scrollWidth>e.clientWidth+2&&getComputedStyle(e).overflow==='visible'&&getComputedStyle(e).display!=='inline') note('Text laeuft ueber: '+e.className+' '+e.textContent.trim().slice(0,30)+' @'+W);
 };
 while(performance.now()-t0<${ms}){
  n++;
  const open=[...document.querySelectorAll('dialog[open]:not(.closing)')].at(-1), pop=document.querySelector('[popover]:popover-open'), root=open||pop||document.body;
  const r=rnd();
  try{
  if(!open&&r<0.1){const h=pick(['heute','woche','gewohnheiten','aufgaben','rueckblick','einstellungen']);hist.push('#'+h);location.hash='#/'+h}
  else if(r<0.14){hist.push('Esc');(open||document.body).dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));if(open)open.dispatchEvent(new Event('cancel',{cancelable:true}))}
  else if(r<0.17){window.__skip=(window.__skip||0);const m=pick([20,90,300,700]);hist.push('+'+m+'min');const D=Date;const base=D.now();/* Zeit springt */ const t1=performance.now();const O=D.now;D.now=()=>base+m*60000+performance.now()-t1;dispatchEvent(new Event('rhythmus:refresh'))}
  else if(r<0.42){const f=[...root.querySelectorAll('input:not([type=file]):not(.df):not(.df-pick):not(.tf),select,textarea,time-field,date-field')].filter(vis);if(f.length){const el=pick(f);if(/password/.test(el.type))continue;
    if(el.type==='checkbox'||el.type==='radio'){hist.push('Haken '+(el.name||el.dataset.act));el.click()}
    else{const v=el.localName==='select'?pick([...el.options]).value:vals(el);hist.push((el.name||el.dataset.act||el.localName)+'='+String(v).slice(0,14));el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))}}}
  else if(r<0.5&&root.querySelector('form')){const f=pick([...root.querySelectorAll('form')]);hist.push('Absenden '+f.dataset.act+(f.checkValidity()?'':' (ungueltig)'));f.requestSubmit()}
  else{const b=[...root.querySelectorAll('button,[role=button],summary,a[href^="#"]')].filter(e=>vis(e)&&!SKIP.test(e.dataset.act||'')&&!e.dataset.global&&!e.classList.contains('df-cal')&&!/accounts/.test(e.href||''));if(b.length){const el=pick(b);hist.push((el.dataset.act||el.className||el.localName).slice(0,22)+':'+(el.dataset.val||el.textContent.trim()).slice(0,16));el.click()}}
  }catch(e){note('WURF '+e.message,(e.stack||'').split('\\n')[1])}
  await wait(rnd()<.3?200:25); probe();
 }
 return {n,bad:[...bad],acts:window.__acts,titles:[...window.__titles]};`;
const DEV = [[412, 915, true, 18, 12, 0], [360, 640, true, 18, 23, 50], [1920, 1080, false, 20, 22, 30], [1100, 700, false, 31, 1, 30], [768, 1024, false, 21, 6, 0], [2560, 1440, false, 18, 16, 0]];
const res = await Promise.all(DEV.map(async ([w, h, mob, d, hh, mm], i) => {
  const p = await C.page(w, h, mob); await p.S('Network.enable'); await p.S('Network.setBlockedURLs', { urls: ['*://*.google.com/*', '*googleapis.com*', '*open-meteo.com*'] });
  await p.S('Page.addScriptToEvaluateOnNewDocument', { source: clock(d, hh, mm) }); await p.go(srv.url); await sleep(500);
  if (i !== 4) await p.ev(SEED.replaceAll('__N__', '2').replaceAll('__M__', '14')); await p.S('Page.reload'); await sleep(1000);
  if (!(await p.ev(`return document.querySelector('#view').children.length`))) throw new Error('App startet nicht @' + w);
  const r = await p.ev(RUN(s0 * 100 + i, secs * 1000)); await p.shot(`${OUT}monkey-${w}.png`);
  return { w, r, errors: p.errors };
}));
const all = new Map(); let n = 0;
for (const { w, r, errors } of res) { n += r.n; for (const [k, v] of r.bad) { const e = all.get(k) || { n: 0, ex: [] }; e.n += v.n; e.ex.push(`[${w}] ` + v.ex[0]); all.set(k, e); } for (const e of new Set(errors)) { const k = 'KONSOLE ' + e.split('\n')[0].slice(0, 120); const z = all.get(k) || { n: 0, ex: [] }; z.n++; z.ex.push(`[${w}] ` + e.split('\n').slice(1, 3).join('|').slice(0, 250)); all.set(k, z); } }
console.log('Klicks', n); const A={}; for(const {r} of res) for(const [k,v] of Object.entries(r.acts)) A[k]=(A[k]||0)+v; console.log(Object.entries(A).sort((a,b)=>b[1]-a[1]).map(([k,v])=>k+' '+v).join(', ')); console.log('Fenster:',[...new Set(res.flatMap(x=>x.r.titles))].join(' | ')); for (const [k, v] of [...all].sort((a, b) => b[1].n - a[1].n).slice(0, 45)) console.log(`\n### ${v.n}× ${k}\n    ${v.ex.slice(0, 2).map((x) => x.slice(0, 480)).join('\n    ')}`);
await C.close(); srv.close(); setTimeout(() => process.exit(all.size ? 1 : 0), 1500);
