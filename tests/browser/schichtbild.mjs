// Schichtplan aus einem Screenshot über den Jahreswechsel, und falsche Tage reparieren. node tests/browser/schichtbild.mjs
import { serve, chrome, sleep, SEED, ROOT, SHOTS } from './browser.mjs';
const srv = await serve(ROOT); const C = await chrome();
let bad = 0; const ok = (c, m, x = '') => { if (!c) bad++; console.log(c ? '✓' : '✗ FEHLER', m, c ? '' : JSON.stringify(x)?.slice(0, 900)); };
// Freitag, 1.1.2027, 16:30. Die Woche vom 28.12. ist eingetragen und geplant, danach steht nichts.
const clock = `{const RD=Date; const t0=performance.now(); const base=new RD(2027,0,1,16,30).getTime(); Date=class extends RD{constructor(...a){a.length?super(...a):super(Date.now())} static now(){return Math.floor(base+performance.now()-t0)}};}`;
const H = `const S=await import('/js/store.js'),L=await import('/js/logic.js'); const w=ms=>new Promise(r=>setTimeout(r,ms)); const $=(q,e=document)=>e.querySelector(q),$$=(q,e=document)=>[...e.querySelectorAll(q)]; const dlg=()=>$('dialog[open]');
  const past=()=>JSON.stringify([Object.entries(S.getState().shifts).filter(([d])=>d<'2027-01-01').sort(), (L.getPlan('2026-12-28')?.blocks||[]).filter(b=>b.date<'2027-01-01'&&b.kind!=='task').map(b=>[b.date,b.kind,b.title,b.start,b.end]).sort()]);
  const answer=(list)=>{ window.asked=[]; window.fetch=async(u,o)=>{ if(!String(u).includes('generativelanguage')) throw new Error('offline'); asked.push(JSON.parse(o.body).contents[0].parts[0].text); return new Response(JSON.stringify({candidates:[{content:{parts:[{text:list[Math.min(asked.length,list.length)-1]}]}}]})); }; };
  const tap=async()=>{ $('[data-act=read]',dlg()).click(); await w(100); for(let i=0;i<30&&!$('.imp-row',dlg())&&!$('.warn-text',dlg());i++) await w(100); };
  const read=async(list)=>{
    answer(list); $('[data-act=importShot]').click(); await w(300);
    const cv=document.createElement('canvas'); cv.width=cv.height=20; const blob=await new Promise(r=>cv.toBlob(r));
    const dt=new DataTransfer(); dt.items.add(new File([blob],'plan.png',{type:'image/png'})); const f=$('.drop input',dlg()); f.files=dt.files; f.dispatchEvent(new Event('change',{bubbles:true})); await w(150); await tap();
  };`;
// Monatsansicht „Jan. 2027“, wie sie in der Arbeits-App steht: 28.12. bis 31.1., die letzten zwei Wochen sind noch leer
const CELLS = { 28: '07:00 15:30', 30: '10:00 16:30', 31: '09:00 16:10', 101: 'FT', 102: '09:15 15:45', 104: '10:00 18:30', 105: '13:00 21:30', 106: 'FREI', 107: '07:00 15:30', 111: '13:00 21:30', 112: 'FREI', 116: '09:00 17:30' };
const days = [28, 29, 30, 31, ...Array.from({ length: 31 }, (_, i) => 101 + i)];
const PLAN = `TITLE|Jan. 2027\n${days.map((d, i) => `${d % 100}|${['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'][i % 7]}|${CELLS[d] || ''}`).join('\n')}`;
const lines = (n) => PLAN.split('\n').slice(0, n + 1).join('\n'), ONE = lines(1);
const WEEK = { '2026-12-28': ['10:00', '16:30'], '2026-12-29': null, '2026-12-30': ['10:00', '16:30'], '2026-12-31': ['09:00', '16:10'], '2027-01-01': null, '2027-01-02': ['09:15', '15:45'], '2027-01-03': null };
// Antworten von Gemini nacheinander: gleich vollständig, oder erst beim Nachfragen (so kam es an: nur das erste Kästchen)
const CASES = { vollständig: [[PLAN], 1], 'erst nur ein Tag': [[ONE, PLAN], 2] };
const run = async ([w, h, mob, theme]) => {
  for (const [name, [list, calls]] of Object.entries(CASES)) {
    const t = (s) => `${w}, ${name}: ${s}`, p = await C.page(w, h, mob);
    await p.S('Page.addScriptToEvaluateOnNewDocument', { source: clock }); await p.go(srv.url); await sleep(600);
    await p.ev(SEED.replaceAll('__N__', '0').replaceAll('__M__', '2') + `S.setSettings({theme:'${theme}'}); S.setMeta({onboarded:true}); localStorage.setItem('${'rhythmus.'}geminiKey','test');
      const W=${JSON.stringify(WEEK)}; for(const [d,x] of Object.entries(S.getState().shifts)) if(!W[d]) S.put('shifts',d,{deleted:true});
      for(const [d,x] of Object.entries(W)) S.put('shifts',d,{type:x?'early':'off',start:x?x[0]:null,end:x?x[1]:null,deleted:false}); L.generatePlan('2026-12-28'); location.hash='#/woche';`);
    await sleep(700);
    let r = await p.ev(H + `window.before=past(); await read(${JSON.stringify(list)}); const rows=$$('.imp-row',dlg()); return {n:rows.length,calls:asked.length,first:$('.imp-date',rows[0])?.textContent.trim(),last:$('.imp-date',rows.at(-1))?.textContent.trim(),hint:$('.imp-body .hint:not(.same-time)',dlg())?.textContent,txt:$('.imp-body',dlg()).innerText.slice(0,200),over:document.documentElement.scrollWidth-innerWidth}`);
    ok(r.n === 17 && r.calls === calls && r.first === 'Fr 1.1.' && r.last === 'So 17.1.' && /2027/.test(r.txt) && !r.hint && r.over <= 0, t('ab heute bis zur letzten geplanten Woche'), r);
    await p.shot(`${SHOTS}schichtbild-${w}-${theme}.png`);
    r = await p.ev(H + `$('.imp-body .btn.primary',dlg()).click(); await w(700); const s=S.getState().shifts; return {zu:!dlg(),jan:['2027-01-04','2027-01-05','2027-01-06','2027-01-11','2027-01-16'].map(d=>s[d]?.start||s[d]?.type||'-').join(' '),plan:['2027-01-04','2027-01-11'].map(x=>!!L.getPlan(x)?.blocks.some(b=>b.kind==='shift')).join(),same:past()===window.before,stray:Object.keys(s).filter(d=>!s[d].deleted&&(d<'2026-12-28'||d>'2027-01-17')).length}`);
    ok(r.zu && r.jan === '10:00 13:00 off 13:00 09:00' && r.plan === 'true,true', t('alle Schichten eingetragen, beide Wochen geplant'), r);
    ok(r.same && !r.stray, t('Vergangenes unverändert, ungeplante Wochen bleiben leer'), r);
    if (calls === 2) {
      r = await p.ev(H + `const a=JSON.stringify(S.getState().shifts); await read(${JSON.stringify([ONE])}); const o={msg:$('.warn-text',dlg())?.textContent,rows:$$('.imp-row',dlg()).length,calls:asked.length,same:a===JSON.stringify(S.getState().shifts)};
        answer(${JSON.stringify([lines(6)])}); await tap(); o.hint=$('.imp-body .hint',dlg())?.textContent.trim(); o.n=$$('.imp-row',dlg()).length; $('[data-act=again]',dlg()).click(); await w(100); $('dialog[open] [aria-label*="chlie"]')?.click(); await w(300); return o`);
      ok(/nur einen Tag gelesen \(.*2026\).*nochmal/.test(r.msg) && !r.rows && r.calls === 2 && r.same, t('bleibt es bei einem Tag, sagt es das richtig'), r);
      ok(/^Nur 6 Tage sicher erkannt/.test(r.hint) && r.n === 2, t('unvollständig gelesen: Hinweis über der Liste'), r);
    } else {
      r = await p.ev(H + `await read([${JSON.stringify(PLAN.replaceAll('Jan. 2027', 'Nov. 2026').split('\n').slice(0, 1).concat(Array.from({ length: 14 }, (_, i) => `${i + 2}|${['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'][i % 7]}|08:00 16:00`)).join('\n'))}]); const o={msg:$('.warn-text',dlg())?.textContent,calls:asked.length}; $('dialog[open] [aria-label*="chlie"]')?.click(); await w(300); return o`);
      ok(/nur vergangene Tage \(.*2026\)/.test(r.msg) && r.calls === 1, t('alter Plan: sagt es, statt leer zu bleiben'), r);
      // Alter Fehler: Januar landete im Jahr 2026, und alles bis Dezember wurde frei
      r = await p.ev(H + `location.hash='#/einstellungen'; await w(500); const btn=()=>$('[data-act=shiftCheck]'); btn().closest('details').open=true; btn().click(); await w(300); const o={none:$('#toast').textContent};
        const T=await import('/js/time.js'); const src=JSON.stringify(Object.fromEntries(Object.entries(S.getState().shifts).filter(([,s])=>!s.deleted).map(([d,s])=>[d,[s.type,s.start,s.end]]))); const g=S.getState().plans['2026-12-28'];
        S.putPlan('2026-12-21',{blocks:[{id:'x1',kind:'shift',date:'2026-12-22',title:'Spätschicht',start:810,end:1290}],hash:''});
        const q=[]; for(let d='2026-01-04';d<='2026-12-31';d=T.addDays(d,1)) q.push([d,d==='2026-01-04'||d>='2026-12-30'?{type:'early',start:'10:00',end:'16:30',deleted:false}:d==='2026-12-28'?{type:'early',start:'10:00',end:'16:30',deleted:false}:{type:'off',start:null,end:null,deleted:false}]); S.putMany('shifts',q);
        await w(300); btn().closest('details').open=true; btn().click(); await w(400); o.text=dlg()?.innerText; window.broken=S.list('shifts').length; return o`);
      ok(/Keine falschen/.test(r.none), t('Prüfung: nichts zu finden'), r);
      ok(/358 Tage zwischen .*4\. Jan 2026 und .*27\. Dez 2026/.test(r.text) && /Eine echte Schicht steht/.test(r.text), t('Prüfung: falsche Tage gefunden, echte Schicht erkannt'), r);
      await p.shot(`${SHOTS}schichtpruefung-${w}-${theme}.png`);
      r = await p.ev(H + `$('[data-act=yes]',dlg()).click(); await w(500); const live=()=>S.list('shifts').length, s=S.getState().shifts; const o={n:live(),back:[s['2026-12-22'].type,s['2026-12-22'].start,s['2026-12-22'].end].join(' '),gone:s['2026-06-01'].deleted,kept:s['2026-12-28'].start,jan:s['2027-01-04'].start,broken}; $('#toast button').click(); await w(200); o.undo=live(); return o`);
      ok(r.back === 'late 13:30 21:30' && r.gone && r.kept === '10:00' && r.jan === '10:00' && r.n === r.broken - 357 && r.undo === r.broken, t('repariert, und rückgängig geht auch'), r);
    }
    const odd = p.errors.filter((e) => !/nur vergangene Tage|nur einen Tag/.test(e)); ok(!odd.length, t('Konsole ohne Fehler'), odd); await p.shut();
  }
};
try { await Promise.all([run([412, 915, true, 'dark']), run([360, 780, true, 'light']), run([1920, 1080, false, 'dark'])]); }
catch (e) { bad++; console.error(e); } finally { console.log(bad ? `${bad} FEHLER` : 'alles ok'); await C.close(); srv.close(); setTimeout(() => process.exit(bad ? 1 : 0), 1000); }
