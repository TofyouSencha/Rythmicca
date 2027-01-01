// Schichtplan aus einem Screenshot über den Jahreswechsel. node tests/browser/schichtbild.mjs
import { serve, chrome, sleep, SEED, ROOT, SHOTS } from './browser.mjs';
const srv = await serve(ROOT); const C = await chrome();
let bad = 0; const ok = (c, m, x = '') => { if (!c) bad++; console.log(c ? '✓' : '✗ FEHLER', m, c ? '' : JSON.stringify(x)?.slice(0, 900)); };
// Freitag, 1.1.2027, 16:30. Die Woche vom 28.12. ist eingetragen und geplant, danach steht nichts.
const clock = `{const RD=Date; const t0=performance.now(); const base=new RD(2027,0,1,16,30).getTime(); Date=class extends RD{constructor(...a){a.length?super(...a):super(Date.now())} static now(){return Math.floor(base+performance.now()-t0)}};}`;
const H = `const S=await import('/js/store.js'),L=await import('/js/logic.js'); const w=ms=>new Promise(r=>setTimeout(r,ms)); const $=(q,e=document)=>e.querySelector(q),$$=(q,e=document)=>[...e.querySelectorAll(q)]; const dlg=()=>$('dialog[open]');
  const past=()=>JSON.stringify([Object.entries(S.getState().shifts).filter(([d])=>d<'2027-01-01').sort(), (L.getPlan('2026-12-28')?.blocks||[]).filter(b=>b.date<'2027-01-01'&&b.kind!=='task').map(b=>[b.date,b.kind,b.title,b.start,b.end]).sort()]);
  const read=async(days)=>{
    window.fetch=async(u,o)=>{ if(!String(u).includes('generativelanguage')) throw new Error('offline'); window.asked=JSON.parse(o.body).contents[0].parts[0].text; return new Response(JSON.stringify({candidates:[{content:{parts:[{text:JSON.stringify({days})}]}}]})); };
    $('[data-act=importShot]').click(); await w(300);
    const cv=document.createElement('canvas'); cv.width=cv.height=20; const blob=await new Promise(r=>cv.toBlob(r));
    const dt=new DataTransfer(); dt.items.add(new File([blob],'plan.png',{type:'image/png'})); const f=$('.drop input',dlg()); f.files=dt.files; f.dispatchEvent(new Event('change',{bubbles:true})); await w(150);
    $('[data-act=read]',dlg()).click(); for(let i=0;i<30&&!$('.imp-row',dlg())&&!$('.warn-text',dlg());i++) await w(100);
  };`;
// Was auf dem Bild steht: 28.12. bis 16.1., `year(monat)` = das Jahr, das Gemini dazu angibt
const two = (n) => String(n).padStart(2, '0');
const plan = (year) => [[12, 28, '07:00', '15:30'], [12, 30, '10:00', '16:30'], [12, 31, '09:00', '16:10'], [1, 2, '09:15', '15:45'], [1, 4, '10:00', '18:30'], [1, 5, '13:00', '21:30'], [1, 7, '07:00', '15:30'], [1, 11, '13:00', '21:30'], [1, 16, '09:00', '17:30']]
  .map(([m, d, start, end]) => ({ date: `${year(m)}-${two(m)}-${two(d)}`, off: false, start, end }));
const CASES = { 'Jahr stimmt': (m) => (m === 12 ? 2026 : 2027), 'alles 2026': () => 2026, 'alles 2027': () => 2027 };
const WEEK = { '2026-12-28': ['10:00', '16:30'], '2026-12-29': null, '2026-12-30': ['10:00', '16:30'], '2026-12-31': ['09:00', '16:10'], '2027-01-01': null, '2027-01-02': ['09:15', '15:45'], '2027-01-03': null };
const run = async ([w, h, mob, theme]) => {
  for (const [name, year] of Object.entries(CASES)) {
    const t = (s) => `${w}, ${name}: ${s}`, p = await C.page(w, h, mob);
    await p.S('Page.addScriptToEvaluateOnNewDocument', { source: clock }); await p.go(srv.url); await sleep(600);
    await p.ev(SEED.replaceAll('__N__', '0').replaceAll('__M__', '2') + `S.setSettings({theme:'${theme}'}); S.setMeta({onboarded:true}); localStorage.setItem('${'rhythmus.'}geminiKey','test');
      const W=${JSON.stringify(WEEK)}; for(const [d,x] of Object.entries(S.getState().shifts)) if(!W[d]) S.put('shifts',d,{deleted:true});
      for(const [d,x] of Object.entries(W)) S.put('shifts',d,{type:x?'early':'off',start:x?x[0]:null,end:x?x[1]:null,deleted:false}); L.generatePlan('2026-12-28'); location.hash='#/woche';`);
    await sleep(700);
    let r = await p.ev(H + `window.before=past(); await read(${JSON.stringify(plan(year))}); const rows=$$('.imp-row',dlg()); return {n:rows.length,first:$('.imp-date',rows[0])?.textContent.trim(),last:$('.imp-date',rows.at(-1))?.textContent.trim(),txt:$('.imp-body',dlg()).innerText.slice(0,200),over:document.documentElement.scrollWidth-innerWidth}`);
    ok(r.n === 16 && r.first === 'Fr 1.1.' && r.last === 'Sa 16.1.' && /2027/.test(r.txt) && r.over <= 0, t('nur ab heute, bis zum letzten Tag im Bild'), r);
    await p.shot(`${SHOTS}schichtbild-${w}-${theme}.png`);
    r = await p.ev(H + `$('.imp-body .btn.primary',dlg()).click(); await w(700); const s=S.getState().shifts; return {zu:!dlg(),jan:['2027-01-04','2027-01-05','2027-01-06','2027-01-11','2027-01-16'].map(d=>s[d]?.start||s[d]?.type||'-').join(' '),plan:['2027-01-04','2027-01-11'].map(x=>!!L.getPlan(x)?.blocks.some(b=>b.kind==='shift')).join(),same:past()===window.before,stray:Object.keys(s).filter(d=>!s[d].deleted&&(d<'2026-12-28'||d>'2027-01-16')).length}`);
    ok(r.zu && r.jan === '10:00 13:00 off 13:00 09:00' && r.plan === 'true,true', t('alle Schichten eingetragen, beide Wochen geplant'), r);
    ok(r.same && !r.stray, t('Vergangenes unverändert, nichts im falschen Jahr'), r);
    if (name === 'Jahr stimmt') {
      r = await p.ev(H + `const a=JSON.stringify(S.getState().shifts); await read(${JSON.stringify(plan(year).slice(0, 3))}); return {msg:$('.warn-text',dlg())?.textContent,rows:$$('.imp-row',dlg()).length,same:a===JSON.stringify(S.getState().shifts)}`);
      ok(/nur vergangene Tage \(.*2026\)/.test(r.msg) && !r.rows && r.same, t('nur vergangene Tage im Bild: sagt es, statt leer zu bleiben'), r);
    }
    const odd = p.errors.filter((e) => !/nur vergangene Tage/.test(e)); ok(!odd.length, t('Konsole ohne Fehler'), p.errors); await p.shut();
  }
};
try { await Promise.all([run([412, 915, true, 'dark']), run([360, 780, true, 'light']), run([1920, 1080, false, 'dark'])]); }
catch (e) { bad++; console.error(e); } finally { console.log(bad ? `${bad} FEHLER` : 'alles ok'); await C.close(); srv.close(); setTimeout(() => process.exit(bad ? 1 : 0), 1000); }
