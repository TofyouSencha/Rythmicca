// Datumsfelder und Zeiten. node tests/browser/datum.mjs
import { serve, chrome, sleep, SEED, ROOT, SHOTS } from './browser.mjs';
const srv = await serve(ROOT); const C = await chrome(); const OUT = SHOTS;
const clock = `{const RD=Date; const t0=performance.now(); const base=new RD(2026,11,18,12,0).getTime(); Date=class extends RD{constructor(...a){a.length?super(...a):super(Date.now())} static now(){return base+performance.now()-t0}};}`;
let bad = 0; const ok = (c, m, x = '') => { if (!c) bad++; console.log(c ? '✓' : '✗ FEHLER', m, c ? '' : typeof x === 'string' ? x : JSON.stringify(x)); };
try {
  for (const [w, h, mob, theme] of [[412, 915, true, 'dark'], [1920, 1080, false, 'light']]) {
    const p = await C.page(w, h, mob); await p.S('Page.addScriptToEvaluateOnNewDocument', { source: clock + `window.__pick=0; HTMLInputElement.prototype.showPicker=function(){ window.__pick++; window.__p=this; };` }); await p.go(srv.url); await sleep(500);
    await p.ev(SEED.replaceAll('__N__', '0').replaceAll('__M__', '0') + `S.setSettings({theme:'${theme}'}); L.generatePlan(T.addDays(ws,14));
      S.put('tasks','k',{id:'k',title:'Geschenkkarte',dur:60,important:true,due:null,done:false,createdAt:1}); const b=(id,d,s)=>({id,date:d,kind:'task',refId:'k',title:'Geschenkkarte',emoji:'⭐',important:true,start:s,end:s+60});
      S.put('tasks','k',{due:'2026-12-24'}); for(const [i,d,s] of [['b1','2026-12-20',860],['b2','2026-12-22',900],['b3','2026-12-28',1020]]){const x=T.weekStart(d); S.putBlocks(x,[...L.getPlan(x).blocks,b(i,d,s)]);}`);
    const cnt = `const S=await import('/js/store.js'); return S.list('plans').flatMap(p=>p.blocks.filter(b=>b.refId==='k')).map(b=>b.date).sort()`;
    ok((await p.ev(cnt)).length === 3, `${w}: Ausgangslage wie gemeldet (dreimal)`);
    await sleep(700); await p.S('Page.reload'); await sleep(1100); let r = await p.ev(cnt); ok(r.join() === '2026-12-20', `${w}: nach dem Öffnen nur noch einmal`, r);
    // Termin: Ende bleibt stehen
    await p.ev(`location.hash='#/woche'`); await sleep(400); await p.ev(`document.querySelector('[data-act=newEvent]').click()`); await sleep(400);
    r = await p.ev(`const f=document.querySelector('dialog[open] form[data-act=saveEvent]'); f.start.value='16:30'; f.start.dispatchEvent(new Event('change',{bubbles:true})); const a=[f.end.value,f.querySelector('.ev-next').hidden]; f.start.value='21:00'; f.start.dispatchEvent(new Event('change',{bubbles:true})); const b=[f.end.value,f.querySelector('.ev-next').hidden]; f.start.value='18:00'; f.start.dispatchEvent(new Event('change',{bubbles:true})); return [a,b,f.querySelector('date-field input').value]`);
    ok(JSON.stringify(r) === '[["20:00",true],["20:00",false],"18.12.2026"]', `${w}: Ende bleibt, Hinweis bei Ende vor Beginn, Datum deutsch`, r);
    const box = (sel) => p.ev(`const r=document.querySelector('${sel}').getBoundingClientRect(); return [r.x+r.width/3,r.y+r.height/2]`);
    const click = async ([x, y]) => { for (const type of ['mousePressed', 'mouseReleased']) await p.S('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); await sleep(150); };
    const type = async (t) => { for (const c of t) { await p.S('Input.dispatchKeyEvent', { type: 'keyDown', text: c, key: c }); await p.S('Input.dispatchKeyEvent', { type: 'keyUp', key: c }); } };
    await p.shot(`${OUT}dt-event-${w}.png`); await click(await box('dialog[open] date-field .df'));
    if (mob) ok(await p.ev(`return window.__pick`) === 1, `${w}: Tipp aufs Feld öffnet den Kalender`);
    else { await p.ev(`document.querySelector('dialog[open] date-field .df').select()`); await type('2412'); r = await p.ev(`const d=document.querySelector('dialog[open] date-field'); return [d.txt.value,d.value]`); ok(r[0] === '24.12.' && r[1] === '2026-12-24', `${w}: 2412 getippt wird 24.12.`, r); await p.ev(`document.querySelector('dialog[open] [name=title]').focus()`); await sleep(150);
      r = await p.ev(`const d=document.querySelector('dialog[open] date-field'); return d.txt.value`); ok(r === '24.12.2026', `${w}: beim Verlassen ausgeschrieben`, r);
      await click(await p.ev(`const r=document.querySelector('dialog[open] .df-cal').getBoundingClientRect(); return [r.x+r.width/2,r.y+r.height/2]`)); ok(await p.ev(`return window.__pick===1&&window.__p.value==='2026-12-24'`), `${w}: Kalender-Knopf öffnet den Kalender am gewählten Tag`); }
    r = await p.ev(`const d=document.querySelector('dialog[open] date-field'); d.pick.value='2026-12-30'; d.pick.dispatchEvent(new Event('change',{bubbles:true})); const f=d.form; f.title.value='Probe'; const x=[d.txt.value,new FormData(f).get('date'),f.checkValidity()]; d.txt.value='12/24/2026'; d.txt.dispatchEvent(new InputEvent('input',{bubbles:true})); x.push(f.checkValidity()); d.value='2026-12-30'; f.requestSubmit(); return x`); await sleep(400);
    ok(JSON.stringify(r) === '["30.12.2026","2026-12-30",true,false]', `${w}: Auswahl übernommen, Unlesbares wird abgelehnt`, r);
    r = await p.ev(`const S=await import('/js/store.js'); return S.list('events').filter(e=>e.title==='Probe').map(e=>[e.date,e.start,e.end])`); ok(JSON.stringify(r) === '[["2026-12-30","18:00","20:00"]]', `${w}: Termin richtig gespeichert`, r);
    // Aufgabe: Deadline vorziehen rückt den Platz davor
    await p.ev(`location.hash='#/aufgaben'`); await sleep(400); await p.shot(`${OUT}dt-tasks-${w}.png`);
    await p.ev(`document.querySelector('.task[data-id=k]').click()`); await sleep(350); await p.ev(`const d=document.querySelector('dialog[open] date-field'); d.value='2026-12-19'; d.form.requestSubmit()`); await sleep(400);
    r = await p.ev(`const S=await import('/js/store.js'); return [S.get('tasks','k').due,S.list('plans').flatMap(p=>p.blocks.filter(b=>b.refId==='k')).map(b=>b.date),document.body.innerText.match(/Neu eingeplant[^\\n]*|keine passende Lücke frei/)?.[0]]`);
    ok(r[0] === '2026-12-19' && r[1].length <= 1 && r[1].every((d) => d <= '2026-12-19') && r[2], `${w}: Deadline vorgezogen → ${r[2]}`, r);
    r = await p.ev(`const f=document.querySelector('.quick-add'); f.title.value='Neu'; f.due.value='2027-01-04'; f.requestSubmit(); await new Promise(r=>setTimeout(r,300)); const S=await import('/js/store.js'); return [S.list('tasks').find(t=>t.title==='Neu')?.due,document.documentElement.scrollWidth-innerWidth,document.querySelectorAll('input[type=date]:not(.df-pick)').length]`); ok(r[0] === '2027-01-04' && r[1] <= 0 && r[2] === 0, `${w}: Schnelleingabe`, r);
    ok(!p.errors.length, `${w}: Konsole ohne Fehler`, p.errors); await p.shut();
  }
} catch (e) { bad++; console.error(e); } finally { console.log(bad ? `\n${bad} FEHLER` : '\nalles ok'); await C.close(); srv.close(); setTimeout(() => process.exit(bad ? 1 : 0), 1500); }
