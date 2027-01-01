// Aufgaben in kleine Schritte aufteilen, abhaken, Gräser und Baum. node tests/browser/schritte.mjs
import { serve, chrome, sleep, SEED, ROOT, SHOTS } from './browser.mjs';
const srv = await serve(ROOT); const C = await chrome();
let bad = 0; const ok = (c, m, x = '') => { if (!c) bad++; console.log(c ? '✓' : '✗ FEHLER', m, c ? '' : JSON.stringify(x)); };
const clock = `{const RD=Date; const t0=performance.now(); const base=new RD(2026,11,18,17,0).getTime(); Date=class extends RD{constructor(...a){a.length?super(...a):super(Date.now())} static now(){return Math.floor(base+performance.now()-t0)}};}`;
const H = `const S=await import('/js/store.js'),L=await import('/js/logic.js'),T=await import('/js/time.js'),G=await import('/js/garden.js'); const w=ms=>new Promise(r=>setTimeout(r,ms)); const $=(q,e=document)=>e.querySelector(q),$$=(q,e=document)=>[...e.querySelectorAll(q)]; const dlg=()=>$('dialog[open]');
  const id=S.list('tasks').find(t=>t.title==='Zimmer streichen')?.id; const rowOf=()=>$('#view .task[data-id="'+id+'"]'), list=()=>{const n=rowOf()?.nextElementSibling; return n?.matches('.subs')?n:null}; const chip=()=>$('.sub-n',rowOf()); const gras=()=>G.planted([T.today()]).filter(c=>c.kind==='sub');
  const shut=async()=>{dlg()?.querySelector('[data-act=__close]')?.click(); await w(350)};`;
const one = async ([w, h, mob, theme]) => {
  const t = (s) => `${w}: ${s}`, p = await C.page(w, h, mob); await p.S('Page.addScriptToEvaluateOnNewDocument', { source: clock }); await p.go(srv.url); await sleep(700);
  await p.ev(SEED.replaceAll('__N__', '1').replaceAll('__M__', '6') + `S.setSettings({theme:'${theme}'}); S.setMeta({onboarded:true});`);
  await sleep(200); await p.ev(`location.hash='#/aufgaben'`); await sleep(200); await p.S('Page.reload'); await sleep(900);
  let r;
  // Anlegen in der Liste
  r = await p.ev(H + `const f=$('.quick-add'); const zu=!$('details',f).open; $('summary',f).click(); f.elements.title.value='Zimmer streichen'; f.elements.subs.value='Farbe kaufen\\nAbkleben\\nStreichen'; S.put('tasks','t1',{note:'x'}); await w(200); const g=$('.quick-add'); return [zu,$('details',g).open,g.elements.subs.value.split('\\n').length,f!==g]`);
  ok(r.join() === 'true,true,3,true', t('Schritte sind erst zugeklappt, Getipptes übersteht das Neuzeichnen'), r); await p.shot(`${SHOTS}schritte-${w}-a.png`);
  r = await p.ev(H + `$('.quick-add .btn.primary').click(); await w(300); const x=S.list('tasks').find(t=>t.title==='Zimmer streichen'), c=$('#view .task[data-id="'+x.id+'"] .sub-n'); return [L.subsOf(x).length,c?.textContent.trim(),$('.quick-add details').open,$('.quick-add').elements.subs.value,$$('.subs .sub').length,c?.getAttribute('aria-expanded')]`);
  ok(r.join() === '3,0/3,false,,3,true', t('angelegt, in der Liste steht 0/3, Schritte gleich zu sehen'), r);
  // Zuklappen, wieder aufklappen und abhaken
  r = await p.ev(H + `chip().click(); await w(150); const zu=!list(); chip().click(); await w(150); return [zu,!!list(),!!dlg()]`);
  ok(r.join() === 'true,true,false', t('ein Tipp auf die Zahl klappt zu, der nächste wieder auf'), r);
  r = await p.ev(H + `const a=$$('.sub',list()).length, offen=!dlg(); $('.sub',list()).click(); await w(250); return [a,offen,chip().textContent.trim(),$$('.sub.on',list()).length,gras().length,/gepflanzt/.test($('#toast').textContent),!!dlg(),S.get('tasks',id).done]`);
  ok(r.join() === '3,true,1/3,1,1,true,false,false', t('ein Tipp hakt ab, das Gras wächst ohne Nachfrage'), r); await p.shot(`${SHOTS}schritte-${w}-b.png`);
  r = await p.ev(H + `const s=$('.sub',list()).getBoundingClientRect(), c=chip().getBoundingClientRect(); return [s.height>=40,c.height>=28,document.documentElement.scrollWidth<=innerWidth]`); ok(r.every(Boolean), t('groß genug zum Tippen, nichts ragt heraus'), r);
  // Heute: Gras in der Landschaft, antippen und tauschen
  await p.ev(`location.hash='#/heute'`); await sleep(700);
  // Die Tafel zeigt nur die dringendsten Aufgaben, deshalb kurz als wichtig markiert
  r = await p.ev(H + `S.put('tasks',id,{important:true}); await w(300); const n=$$('.sub',list()||$('#toast')).length; rowOf()?.scrollIntoView({block:'center'}); await w(200); return [n,document.documentElement.scrollWidth<=innerWidth]`); ok(r.join() === '3,true', t('auch auf „Heute“ sind die Schritte gleich zu sehen'), r); await p.shot(`${SHOTS}schritte-${w}-h.png`);
  await p.ev(H + `chip().click(); await w(150); window.zu=!list(); S.put('tasks',id,{important:false}); window.scrollTo(0,0); await w(300)`); ok(await p.ev(`return window.zu`), t('und lassen sich dort zuklappen'));
  await p.ev(`location.hash='#/aufgaben'`); await sleep(300); await p.ev(H + `chip().click()`); await p.ev(`location.hash='#/heute'`); await sleep(500);
  r = await p.ev(H + `const k=gras()[0].key, e=$('[data-act=flower][data-id="'+k+'"]'); if(!e) return ['kein Gras']; const px=$('img',e).naturalWidth; e.click(); await w(400); const n=$$('.fl-pick [data-act=plant]',dlg()).length, line=$('.ok-line',dlg()).textContent.trim(), h=$('h2',dlg()).textContent; return [px,n,h,line]`);
  ok(r[0] === 16 && r[1] === 3 && r[2] === 'Farbe kaufen' && /Schritt von „Zimmer streichen“/.test(r[3]), t('Gras auf „Heute“ zeigt seinen Schritt'), r); await p.shot(`${SHOTS}schritte-${w}-c.png`);
  r = await p.ev(H + `const neu=$('.fl-pick [data-act=plant]:not(.on)',dlg()); const v=neu.dataset.val; neu.click(); await w(400); return [gras()[0].flower===v,!!dlg()]`); ok(r.join() === 'true,false', t('andere Grasart ausgesucht'), r);
  // Bearbeiten: umbenennen und einen dazu
  await p.ev(`location.hash='#/aufgaben'`); await sleep(400);
  r = await p.ev(H + `$('.t-title',rowOf()).click(); await w(400); const a=$('[name=subs]',dlg()); const auf=a.closest('details').open, v=a.value; a.value='Farbe besorgen\\nAbkleben\\nStreichen\\nAufräumen'; $('form .btn.primary',dlg()).click(); await w(400); return [auf,v.split('\\n').length,L.subsOf(S.get('tasks',id)).map(s=>s.title+(s.done?'!':'')).join('/'),chip().textContent.trim()]`);
  ok(r.join() === 'true,3,Farbe besorgen!/Abkleben/Streichen/Aufräumen,1/4', t('umbenannt behält der Schritt seinen Haken'), r);
  // Verworfene Eingaben zurückholen
  r = await p.ev(H + `$('.t-title',rowOf()).click(); await w(400); $('[name=subs]',dlg()).value+='\\nFenster auf'; await shut(); $('.t-title',rowOf()).click(); await w(400); $('[data-act=__restore]',dlg()).click(); await w(100); const v=$('[name=subs]',dlg()).value.split('\\n').length, o=$('.sub-fold',dlg()).open; $('[name=subs]',dlg()).value='Farbe besorgen\\nAbkleben\\nStreichen'; $('form .btn.primary',dlg()).click(); await w(400); return [v,o,chip().textContent.trim()]`);
  ok(r.join() === '5,true,1/3', t('verworfene Schritte lassen sich wiederherstellen'), r);
  // Im Fenster des Eintrags
  r = await p.ev(H + `const ws=T.weekStart(T.today()), q=L.getPlan(ws); S.put('plans',ws,{...q,blocks:[...q.blocks,{id:'zz',date:T.today(),kind:'task',refId:id,title:'Zimmer streichen',emoji:'•',start:1200,end:1230,locked:true}]}); location.hash='#/heute'; await w(500); const e=$$('#view [data-act=block]').find(x=>x.dataset.id==='zz'); if(!e) return ['fehlt']; e.closest('details')?.setAttribute('open',''); e.click(); await w(450); const n=$$('.sub',dlg()).length; $$('.sub',dlg())[1].click(); await w(200); return [n,$$('.sub.on',dlg()).length,gras().length,!!dlg()]`);
  ok(r.join() === '3,2,2,true', t('Schritte stehen auch im Fenster des Eintrags'), r); await p.shot(`${SHOTS}schritte-${w}-d.png`);
  // Der letzte Schritt: Aufgabe geschafft, ein Baum
  r = await p.ev(H + `$$('.sub',dlg())[2].click(); await w(600); const d=dlg(); return [S.get('tasks',id).done,!!$('.trees',d),$('.ok-line',d)?.textContent.trim(),$('[data-act=undo]',d)?.textContent]`);
  ok(r[0] && r[1] && r[2] === 'Alle Schritte geschafft! Dafür darfst du einen Baum pflanzen.' && r[3] === 'Noch nicht fertig', t('letzter Schritt schafft die ganze Aufgabe, dafür ein Baum'), r); await p.shot(`${SHOTS}schritte-${w}-e.png`);
  r = await p.ev(H + `$('[data-act=undo]',dlg()).click(); await w(400); return [S.get('tasks',id).done,gras().length,!!dlg()]`); ok(r.join() === 'false,3,false', t('„Noch nicht fertig“ lässt sie offen, die Gräser bleiben'), r);
  await p.ev(`location.hash='#/aufgaben'`); await sleep(400);
  r = await p.ev(H + `$('[data-act=toggle]',rowOf()).click(); await w(450); $('.trees [data-act=plant]',dlg()).click(); await w(400); return G.planted([T.today()]).filter(c=>c.key.includes(id)).map(c=>c.kind+c.tree).join()`); ok(r === 'subfalse,subfalse,subfalse,tasktrue', t('drei Gräser und ein Baum'), r);
  r = await p.ev(H + `if(!rowOf()) { $('[data-act=showDone]').click(); await w(200); } const zu=!list(); chip().click(); await w(150); return [zu,$$('.sub',list()).length]`); ok(r.join() === 'true,3', t('bei Erledigtem sind sie zugeklappt und lassen sich öffnen'), r);
  await p.ev(`location.hash='#/woche'`); await sleep(600);
  r = await p.ev(H + `const m=$('.meadow'); m.scrollIntoView({block:'end'}); await w(200); return $('.mw-head p',m).textContent`); ok(/3 kleine Schritte/.test(r), t('Wochenwiese zählt die Schritte'), r); await p.shot(`${SHOTS}schritte-${w}-f.png`);
  await p.ev(`location.hash='#/heute'`); await sleep(500); await p.ev(`window.scrollTo(0,0)`); await p.shot(`${SHOTS}schritte-${w}-g.png`);
  ok(!p.errors.length, t('keine Fehler'), p.errors); await p.shut();
};
await Promise.all([[412, 915, true, 'dark'], [1920, 1080, false, 'light']].map(one));
await C.close(); srv.close(); console.log(bad ? `${bad} Fehler` : 'alles ok'); process.exit(bad ? 1 : 0);
