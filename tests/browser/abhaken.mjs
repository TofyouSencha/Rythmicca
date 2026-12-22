// Aus der Woche abhaken und pflanzen: Gewohnheit, Aufgabe, Termin, Serie. node tests/browser/abhaken.mjs
import { serve, chrome, sleep, SEED, ROOT, SHOTS } from './browser.mjs';
const srv = await serve(ROOT); const C = await chrome();
let bad = 0; const ok = (c, m, x = '') => { if (!c) bad++; console.log(c ? '✓' : '✗ FEHLER', m, c ? '' : JSON.stringify(x)); };
const clock = `{const RD=Date; const t0=performance.now(); const base=new RD(2026,11,18,17,0).getTime(); Date=class extends RD{constructor(...a){a.length?super(...a):super(Date.now())} static now(){return base+performance.now()-t0}};}`;
const H = `const S=await import('/js/store.js'),L=await import('/js/logic.js'),T=await import('/js/time.js'),Ga=await import('/js/garden.js'); const w=ms=>new Promise(r=>setTimeout(r,ms)); const dlg=()=>document.querySelector('dialog[open]'); const D='2026-12-18'; const hit=async(q)=>{dlg().querySelector(q).click(); await w(450)}; const shut=async()=>{if(dlg())await hit('[data-act=__close]')}; const wiese=()=>Ga.planted(T.weekDates('2026-12-14'));`;
const see = `const d=dlg(); return d&&{h:d.querySelector('h2,h3')?.textContent.trim(),tick:d.querySelector('[data-act=tick]')?.textContent.trim(),form:!!d.querySelector('form'),del:!!d.querySelector('[data-act=del],[data-act=delEvent]'),line:d.querySelector('.ok-line')?.textContent.trim(),how:d.querySelectorAll('[data-act=how]').length,fl:d.querySelectorAll('.fl-pick:not(.trees):not(.minis) [data-act=plant]').length,trees:d.querySelectorAll('.fl-pick.trees [data-act=plant]').length,undo:!!d.querySelector('[data-act=undo]')}`;
const one = async ([w, h, mob, theme]) => {
  const t = (s) => `${w}: ${s}`, p = await C.page(w, h, mob); await p.S('Page.addScriptToEvaluateOnNewDocument', { source: clock }); await p.go(srv.url); await sleep(700);
  await p.ev(SEED.replaceAll('__N__', '1').replaceAll('__M__', '3') + `S.setSettings({theme:'${theme}'}); const R=S.list('routines')[0], ws0='2026-12-14';
    for (const id of ['t0','t1']) S.put('tasks',id,{id,title:id==='t0'?'Steuer':'Anruf',dur:30,important:id==='t0',done:false,due:null,createdAt:1});
    S.put('events','z1',{id:'z1',title:'Zahnarzt',emoji:'🦷',date:'2026-12-18',start:'10:00',end:'11:00',buffer:0,note:''});
    S.put('events','y1',{id:'y1',title:'Yoga',emoji:'🧘',date:'2026-12-14',start:'08:00',end:'09:00',buffer:0,note:'',overWork:true,repeat:{every:1,days:[],until:null,skip:[],anchor:ws0}});
    S.put('events','m1',{id:'m1',title:'Morgen',emoji:'📅',date:'2026-12-19',start:'10:00',end:'11:00',buffer:0,note:''});
    L.generatePlan(ws0); const q=L.getPlan(ws0), mk=(id,date,st,o)=>({id,date,start:st*60,end:st*60+60,locked:true,...o}), hab={kind:'routine',refId:R.id,title:R.name,emoji:R.emoji,color:R.color};
    S.put('plans',ws0,{...q,blocks:[...q.blocks.filter(b=>!['routine','task','shower'].includes(b.kind)),mk('g1','2026-12-18',18,hab),mk('g2','2026-12-19',14,hab),mk('a0','2026-12-18',12,{kind:'task',refId:'t0',title:'Steuer',emoji:'⭐',important:true}),mk('a1','2026-12-17',10,{kind:'task',refId:'t1',title:'Anruf',emoji:'•'})]});`);
  await sleep(200); await p.S('Page.reload'); await sleep(900); await p.ev(`location.hash='#/woche'`); await sleep(500);
  if (mob) { await p.ev(`document.querySelector('[data-act=layout][data-val=grid], [data-act=mode][data-val=grid]')?.click()`); await sleep(400); }
  const open = (id) => p.ev(H + `await shut(); const e=[...document.querySelectorAll('#view [data-act=block]')].find(x=>x.dataset.id==='${id}'); if(!e) return 'fehlt'; e.closest('details')?.setAttribute('open',''); e.click(); await w(450);` + see);
  let r;
  // Gewohnheit von heute
  r = await open('g1'); ok(r?.tick === 'Geschafft' && r.form && r.del, t('Gewohnheit: „Geschafft“ steht über Zeit und Entfernen'), r); await p.shot(`${SHOTS}ab-${w}-a.png`);
  r = await p.ev(H + `await hit('[data-act=tick]'); const done=!!L.getCheck(D,'g1')?.done; ${see.replace('return d&&{', 'return d&&{done,')}`);
  ok(r?.done && r.how === 2 && r.fl > 5 && /Such dir eine Blume/.test(r.line), t('abgehakt, Volle Einheit oder Mini, Blumen zur Wahl'), r); await p.shot(`${SHOTS}ab-${w}-b.png`);
  r = await p.ev(H + `dlg().querySelector('[data-act=how][data-val=mini]').click(); await w(120); dlg().querySelector('.fl-pick.minis [data-act=plant]').click(); await w(120); await hit('[data-act=save]'); await shut(); const c=L.getCheck(D,'g1'); return [c.mini,!!c.flower,wiese().filter(x=>x.key===D+'|g1').length,document.querySelector('#view [data-act=block][data-id=g1]').classList.contains('done')]`);
  ok(r.join() === 'true,true,1,true', t('Mini-Pflanze steht auf der Wiese, Eintrag durchgestrichen'), r);
  r = await open('g1'); ok(/Geschafft.*Pflanze ändern/.test(r?.tick) && r.form, t('noch einmal antippen: Pflanze ändern'), r); await p.shot(`${SHOTS}ab-${w}-c.png`);
  r = await p.ev(H + `await hit('[data-act=tick]'); await hit('[data-act=uncheck]'); return [!!L.getCheck(D,'g1')?.done,wiese().length]`); ok(r.join() === 'false,0', t('Haken wieder entfernt'), r);
  // Aufgabe: wichtig = Baum, sonst Blume
  r = await open('a0'); ok(r?.tick === 'Geschafft' && r.form, t('wichtige Aufgabe'), r);
  r = await p.ev(H + `await hit('[data-act=tick]');` + see); ok(r?.trees > 1 && !r.undo, t('ein Baum zur Wahl'), r);
  r = await p.ev(H + `await hit('.trees [data-act=plant]'); return [S.get('tasks','t0').done,!!S.get('tasks','t0').flower,wiese().filter(x=>x.tree&&x.kind==='task').length]`); ok(r.join() === 'true,true,1', t('Baum gepflanzt'), r);
  await open('a1'); r = await p.ev(H + `await hit('[data-act=tick]'); const n=dlg().querySelectorAll('.fl-pick:not(.trees) [data-act=plant]').length; await hit('[data-act=plant]'); return [n>5,S.get('tasks','t1').done]`); ok(r.join() === 'true,true', t('andere Aufgabe (gestern geplant): Blume'), r);
  await open('a1'); r = await p.ev(H + `await hit('[data-act=tick]'); await hit('[data-act=undo]'); return [S.get('tasks','t1').done,S.get('tasks','t1').flower,!!dlg()]`); ok(r[0] === false && !r[1] && !r[2], t('Aufgabe: Haken entfernt'), r);
  // Termin und Serie
  r = await open('ev-z1'); ok(r?.tick === 'Geschafft' && r.form && r.del, t('Termin'), r); await p.shot(`${SHOTS}ab-${w}-d.png`);
  r = await p.ev(H + `await hit('[data-act=tick]'); const a=dlg().querySelector('.ok-line').textContent.trim(); return [a,dlg().querySelectorAll('[data-act=plant]').length]`); ok(/Geschafft!/.test(r[0]) && r[1] > 5, t('Termin abgehakt, Blumen zur Wahl'), r); await p.shot(`${SHOTS}ab-${w}-e.png`);
  r = await p.ev(H + `await hit('[data-act=plant]'); const e=document.querySelector('#view [data-act=block][data-id="ev-z1"]'); return [wiese().filter(x=>x.kind==='event').map(x=>x.title+x.date+!!x.flower).join(),e.classList.contains('done'),document.querySelector('.meadow .mw-head p').textContent]`);
  ok(r[0] === 'Zahnarzt2026-12-18true' && r[1] && /und ein Termin /.test(r[2]), t('Blume für den Termin auf der Wiese'), r);
  r = await p.ev(H + `const f=document.querySelector('.meadow [data-act=flower][data-id="2026-12-18|ev-z1"]'); f.click(); await w(450);` + see); ok(/Zahnarzt/.test(r?.h) && r.undo && /Geschafft am Freitag/.test(r.line), t('Blume antippen zeigt den Termin'), r); await p.ev(H + `await shut()`);
  r = await open('ev-y1@2026-12-17'); ok(r?.tick === 'Geschafft', t('Serie: der angetippte Tag'), r);
  r = await p.ev(H + `await hit('[data-act=tick]'); await hit('[data-act=plant]'); return S.list('checks').filter(c=>c.kind==='event'&&c.refId==='y1').map(c=>c.date+c.done).join()`); ok(r === '2026-12-17true', t('nur dieser Tag der Serie'), r);
  // Kommendes
  r = await open('ev-m1'); ok(r?.form && !r.tick, t('Termin von morgen: noch kein „Geschafft“'), r);
  r = await open('g2'); ok(r?.tick === 'Geschafft' && r.form, t('Gewohnheit von morgen schon geschafft: geht'), r); await p.ev(H + `await shut()`);
  await p.ev(`scrollTo(0,0)`); await sleep(200); await p.shot(`${SHOTS}ab-${w}-f.png`);
  // Heute: dasselbe Fenster
  await p.ev(`location.hash='#/heute'`); await sleep(600); r = await open('ev-z1'); ok(/Pflanze ändern/.test(r?.tick), t('auch auf „Heute“'), r); await p.ev(H + `await shut()`);
  ok(!p.errors.length, t('Konsole ohne Fehler'), p.errors); await p.shut();
};
try { await Promise.all([[412, 915, true, 'light'], [1920, 1080, false, 'dark']].map(one)); }
catch (e) { bad++; console.error(e); } finally { console.log(bad ? `\n${bad} FEHLER` : '\nalles ok'); await C.close(); srv.close(); setTimeout(() => process.exit(bad ? 1 : 0), 1200); }
