// Verpasste Aufgaben bekommen beim Planen einen neuen Platz. node tests/browser/aufgaben.mjs
import { serve, chrome, sleep, SEED, ROOT, SHOTS } from './browser.mjs';
const srv = await serve(ROOT); const C = await chrome();
let bad = 0; const ok = (c, m, x = '') => { if (!c) bad++; console.log(c ? '✓' : '✗ FEHLER', m, c ? '' : JSON.stringify(x)); };
// Donnerstag, 17.12.2026, 9:00
const clock = `{const RD=Date; const t0=performance.now(); const base=new RD(2026,11,17,9,0).getTime(); Date=class extends RD{constructor(...a){a.length?super(...a):super(Date.now())} static now(){return base+performance.now()-t0}};}`;
try {
  for (const [w, h, mob] of [[412, 915, true], [1920, 1080, false]]) {
    const p = await C.page(w, h, mob);
    await p.S('Page.addScriptToEvaluateOnNewDocument', { source: clock }); await p.go(srv.url); await sleep(600);
    await p.ev(SEED.replaceAll('__N__', '0').replaceAll('__M__', '0') + `S.setMeta({onboarded:true}); localStorage.setItem('rhythmus.weekView','grid');
      const add=(id,title,o)=>S.put('tasks',id,{id,title,dur:30,important:false,due:null,done:false,createdAt:1,...o}); add('brief','Brief einwerfen',{}); add('alt','Paket abholen',{due:'2026-12-15'});
      const at=(id,refId,title,date)=>({id,date,kind:'task',refId,title,emoji:'•',start:1100,end:1130}); S.putBlocks(ws,[...L.getPlan(ws).blocks,at('b1','brief','Brief einwerfen','2026-12-14'),at('b2','alt','Paket abholen','2026-12-14')]);`); await sleep(200);
    await p.S('Page.reload'); await sleep(900); await p.ev(`location.hash='#/woche'`); await sleep(500);
    const cols = `const cols=(t)=>[...document.querySelectorAll('.g-blk')].filter(b=>b.textContent.includes(t)).map(b=>b.closest('.g-col').dataset.date);`;
    let r = await p.ev(cols + `return cols('Brief')`); ok(r.join() === '2026-12-14', `${w}: vorher am Montag verpasst`, r);
    await p.ev(`document.querySelector('[data-act=regen]').click()`); await sleep(700);
    r = await p.ev(cols + `document.querySelectorAll('#view details').forEach(d=>d.open=true); return {brief:cols('Brief'), alt:cols('Paket'), hint:/Paket abholen · /.test(document.querySelector('#view').innerText)}`);
    ok(r.brief.length === 1 && r.brief[0] >= '2026-12-17', `${w}: „Neu vorschlagen“ gibt ihr einen neuen Platz`, r);
    ok(!r.alt.length && r.hint, `${w}: Deadline vorbei, dafür steht ein Hinweis da`, r);
    await p.shot(`${SHOTS}aufgaben-${w}.png`);
    ok(!p.errors.length, `${w}: Konsole ohne Fehler`, p.errors); await p.shut();
  }
} catch (e) { bad++; console.error(e); } finally { console.log(bad ? `${bad} FEHLER` : 'alles ok'); await C.close(); srv.close(); setTimeout(() => process.exit(bad ? 1 : 0), 1500); }
