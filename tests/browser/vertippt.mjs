// Gleichzeitige Termine nebeneinander, Wecker am Sonntag, vertippte Zeiten. node tests/browser/vertippt.mjs
import { serve, chrome, sleep, SEED, ROOT, SHOTS } from './browser.mjs';
const srv = await serve(ROOT); const C = await chrome(); const OUT = SHOTS;
let bad = 0; const ok = (c, m, x = '') => { if (!c) bad++; console.log(c ? '✓' : '✗ FEHLER', m, c ? '' : JSON.stringify(x)?.slice(0, 700)); };
// Sonntag, 20.12.2026, 9:00. Die Woche danach ist nicht geplant.
const clock = `{const RD=Date; const t0=performance.now(); const base=new RD(2026,11,20,9,0).getTime(); Date=class extends RD{constructor(...a){a.length?super(...a):super(Date.now())} static now(){return base+performance.now()-t0}};}`;
const H = `const S=await import('/js/store.js'),L=await import('/js/logic.js'),T=await import('/js/time.js'); const w=ms=>new Promise(r=>setTimeout(r,ms)); const dlg=()=>document.querySelector('dialog[open]');
  const set=(f,v)=>{f.value=v; f.dispatchEvent(new Event('change',{bubbles:true}));};`;
const run = async ([w, h, mob, theme]) => {
  const t = (s) => `${w} ${theme}: ${s}`, p = await C.page(w, h, mob);
  await p.S('Page.addScriptToEvaluateOnNewDocument', { source: clock }); await p.go(srv.url); await sleep(600);
  await p.ev(SEED.replaceAll('__N__', '0').replaceAll('__M__', '2') + `S.setSettings({theme:'${theme}'}); S.setMeta({onboarded:true}); localStorage.setItem('${'rhythmus.'}weekView','grid'); localStorage.setItem('${'rhythmus.'}geminiKey','test');
    const E=(id,title,a,b)=>S.put('events',id,{id,title,emoji:'📅',date:'2026-12-20',start:a,end:b,buffer:0,note:''});
    E('oma','Geburtstag Oma','14:30','17:00'); E('zahn','Zahnarzt','15:00','16:00'); E('tel','Anruf','16:00','16:45'); E('solo','Kino','18:00','20:00');
    L.generatePlan(ws); S.remove('plans','2026-12-21');`);
  await p.S('Page.reload'); await sleep(900);

  // Wecker für den Montag, obwohl seine Woche noch keinen Plan hat
  let r = await p.ev(H + `await w(300); const c=document.querySelector('.night-vals'); return {txt:c?.innerText.replace(/\\s+/g,' '), plan:!!L.getPlan('2026-12-21'), soll:T.fmt(L.wakeOn?.('2026-12-21')??0)}`);
  ok(!r.plan && new RegExp(`Wecker ${r.soll}`, 'i').test(r.txt), t(`Sonntag zeigt den Wecker: ${r.txt}`), r);

  // Bettzeit unter „Heute“ vertippt
  r = await p.ev(H + `set(document.querySelector('.checkin [data-act=bedActual]'),'12:00'); await w(300); const a={hint:document.querySelector('.checkin .hint')?.textContent, day:L.getDay('2026-12-20').bedActual, feld:document.querySelector('.checkin [data-act=bedActual]')?.value};
    document.querySelector('.checkin [data-act=sleep][data-val="4"]').click(); await w(300); return {...a, sleep:L.getDay('2026-12-20').sleep, da:!!document.querySelector('.checkin .hint'), day2:L.getDay('2026-12-20').bedActual, over:document.documentElement.scrollWidth-innerWidth}`);
  ok(/12:00 passt nicht zu dieser Nacht\. Meintest du 00:00\?/.test(r.hint) && r.day == null && r.feld === '12:00', t(`Heute: „${r.hint}“`), r);
  ok(r.sleep === 4 && r.da && r.day2 == null && r.over <= 0, t('Bewertung gesichert, der Hinweis bleibt bis zur Korrektur'), r);
  await p.ev(`document.querySelector('.checkin').scrollIntoView({block:'center'})`); await sleep(150); await p.shot(`${OUT}vt-${w}-${theme}-heute.png`);
  r = await p.ev(H + `set(document.querySelector('.checkin [data-act=bedActual]'),'00:00'); await w(300); return {day:L.getDay('2026-12-20'), da:!!document.querySelector('[data-act=bedActual]')}`);
  ok(r.day.bedActual === '00:00' && r.day.sleep === 4 && !r.da, t('korrigiert: gespeichert, Karte weg'), r);

  // Rückblick: Alte Tippfehler verzerren nichts
  r = await p.ev(H + `const sec=()=>[...document.querySelectorAll('#view .card')].find(c=>/Schlaf/.test(c.querySelector('h2')?.textContent||''))?.innerText||''; const bed=(o)=>{for(const [d,v] of Object.entries(o)) S.put('days',d,{date:d,bedActual:v});};
    bed({'2026-12-16':'22:30','2026-12-17':'22:30','2026-12-18':'22:30','2026-12-19':null,'2026-12-20':'22:30'}); location.hash='#/rueckblick'; await w(500); const a=sec(); bed({'2026-12-19':'12:00'}); await w(400); return {a, b:sec()}`);
  ok(r.a && /Min/.test(r.a) && r.a === r.b, t('Rückblick: 12:00 zählt nicht mit'), r);

  // Gleichzeitige Termine stehen nebeneinander
  await p.ev(`location.hash='#/woche'`); await sleep(600);
  const boxes = `const col=document.querySelector('.g-col[data-date="2026-12-20"]'); const B=(id)=>{const r=[...col.querySelectorAll('.g-blk')].find(e=>e.dataset.id.includes(id)).getBoundingClientRect(); return [r.left,r.right,r.top,r.bottom].map(Math.round)}; const c=col.getBoundingClientRect(); `;
  r = await p.ev(boxes + `col.scrollIntoView({block:'center',inline:'end'}); await new Promise(r=>setTimeout(r,200)); const c2=col.getBoundingClientRect(); return {oma:B('oma'),zahn:B('zahn'),tel:B('tel'),solo:B('solo'),c:[Math.round(c2.left),Math.round(c2.right)]}`);
  ok(r.oma[1] <= r.zahn[0] && r.zahn[0] === r.tel[0] && r.zahn[1] <= r.c[1] && r.oma[0] >= r.c[0], t('Geburtstag links, Zahnarzt und Anruf rechts daneben'), r);
  ok(Math.abs((r.oma[1] - r.oma[0]) - (r.zahn[1] - r.zahn[0])) <= 1 && r.solo[1] - r.solo[0] > 1.8 * (r.oma[1] - r.oma[0]), t('gleich breit, ein einzelner Termin behält die ganze Breite'), r);
  await p.shot(`${OUT}vt-${w}-${theme}-woche.png`);
  r = await p.ev(boxes + `return ['oma','zahn'].map(id=>[...col.querySelectorAll('.g-blk')].find(e=>e.dataset.id.includes(id)).querySelector('.gt')).map(e=>[e.innerText.trim(), e.scrollWidth-e.clientWidth])`);
  ok(!mob || r.every((x) => /^(Geburtstag|Zahnarzt)/.test(x[0]) && x[1] <= 0), t('Namen bleiben auf dem Handy lesbar'), r);
  // Nirgends in der Woche verdeckt sich noch etwas (Arbeit, Wege und Abschalten liegen dahinter)
  r = await p.ev(`const o=[]; for(const c of document.querySelectorAll('.g-col')){const e=[...c.querySelectorAll('.g-blk')].filter(x=>!/k-(shift|prep|commute|winddown)/.test(x.className)).map(x=>[x.title,x.getBoundingClientRect(),x.style.height]); for(let i=0;i<e.length;i++)for(let j=i+1;j<e.length;j++){const a=e[i][1],b=e[j][1]; if(a.left<b.right-1&&b.left<a.right-1&&a.top<b.bottom-3&&b.top<a.bottom-3&&a.height>8&&b.height>8)o.push([e[i][0],e[j][0]])}} return o`);
  ok(!r.length, t('nichts verdeckt sich'), r);

  // Screenshot-Import: gleicher Beginn und gleiches Ende
  await p.ev(`const real=window.fetch; window.fetch=(u,o)=>String(u).includes('generativelanguage')?Promise.resolve(new Response(JSON.stringify(String(u).includes(':generateContent')?{candidates:[{content:{parts:[{text:JSON.stringify({days:[{date:'2026-12-22',off:false,start:'07:00',end:'07:00',label:'Früh'},{date:'2026-12-23',off:false,start:'08:00',end:'16:00',label:'Früh'}]})}]}}]}:{models:[{name:'models/gemini-2.5-flash',supportedGenerationMethods:['generateContent']}]}),{status:200,headers:{'Content-Type':'application/json'}})):real(u,o);`);
  r = await p.ev(H + `const I=await import('/js/views/import.js'); const cv=document.createElement('canvas'); cv.width=cv.height=20; const blob=await new Promise(r=>cv.toBlob(r)); I.importSheet(blob); await w(400); dlg().querySelector('[data-act=read]').click();
    for(let i=0;i<30&&!dlg().querySelector('.imp-row');i++) await w(100); if(!dlg().querySelector('.imp-row')) return {msg:dlg().innerText};
    const vor=JSON.stringify(S.get('shifts','2026-12-22')); dlg().querySelector('.imp-body .btn.primary').click(); await w(400); const x=dlg()?.querySelector('.same-time');
    return {offen:!!dlg(), txt:x&&!x.hidden&&x.textContent, gleich:JSON.stringify(S.get('shifts','2026-12-22'))===vor}`);
  ok(r.offen && /22\. Dez: Beginn und Ende sind gleich/.test(r.txt) && r.gleich, t(`Import: „${r.txt}“`), r);
  await p.shot(`${OUT}vt-${w}-${theme}-import.png`);
  r = await p.ev(H + `const row=[...dlg().querySelectorAll('.imp-row')].find(x=>x.innerText.includes('22.12')); set(row.querySelector('[name^=end]'),'15:30'); dlg().querySelector('.imp-body .btn.primary').click(); await w(500); const s=S.get('shifts','2026-12-22'); return {zu:!dlg(), s:[s.start,s.end]}`);
  ok(r.zu && r.s.join() === '07:00,15:30', t('Import: korrigiert und übernommen'), r);
  ok(!p.errors.length, t('Konsole ohne Fehler'), p.errors); await p.shut();
};
try { await Promise.all([run([412, 915, true, 'dark']), run([360, 780, true, 'light']), run([1920, 1080, false, 'dark'])]); }
catch (e) { bad++; console.error(e); } finally { console.log(bad ? `${bad} FEHLER` : 'alles ok'); await C.close(); srv.close(); setTimeout(() => process.exit(bad ? 1 : 0), 1000); }
