// Einträge im Wochenraster ziehen. node tests/browser/ziehen.mjs
import { serve, chrome, sleep, SEED, ROOT } from './browser.mjs';
const srv = await serve(ROOT); const C = await chrome();
const clock = `{const RD=Date; const t0=performance.now(); const base=new RD(2026,11,18,17,0).getTime(); Date=class extends RD{constructor(...a){a.length?super(...a):super(Date.now())} static now(){return base+performance.now()-t0}};}`;
let bad = 0; const ok = (c, m, x = '') => { if (!c) bad++; console.log(c ? '✓' : '✗ FEHLER', m, c ? '' : x); };
try {
  const p = await C.page(1920, 1400); await p.S('Page.addScriptToEvaluateOnNewDocument', { source: clock }); await p.go(srv.url); await sleep(500);
  await p.ev(SEED.replaceAll('__N__', '1').replaceAll('__M__', '2') + `S.setSettings({theme:'light'}); L.generatePlan(ws); S.putBlocks(ws,[...L.getPlan(ws).blocks,{id:'zz',date:T.addDays(ws,2),kind:'task',refId:'t0',title:'Ziehprobe',emoji:'📦',start:600,end:660}]); location.hash='#/woche'`); await sleep(900);
  const q = `const e=document.querySelector('.g-blk[data-id=zz]:not(.ghost)')`;
  const a = await p.ev(`${q}; e.scrollIntoView({block:'center'}); const r=e.getBoundingClientRect(), z=document.querySelector('.g-col[data-date="2026-12-20"]').getBoundingClientRect(); return {past:e.classList.contains('past'),f:getComputedStyle(e).filter,x:r.x+r.width/2,y:r.y+r.height/2,zx:z.x+z.width/2}`);
  ok(a.past && /grayscale\(1\)/.test(a.f), 'vergangener Block ist grau');
  const M = (type, x, y, buttons) => p.S('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1 });
  await M('mousePressed', a.x, a.y, 1); for (let i = 1; i <= 8; i++) { await M('mouseMoved', a.x + (a.zx - a.x) * i / 8, a.y + 2, 1); await sleep(25); }
  await sleep(300);
  const g = await p.ev(`const e=document.querySelector('.g-blk.ghost'); return e&&getComputedStyle(e).filter`); ok(g === 'none', 'beim Ziehen farbig', g);
  await M('mouseReleased', a.zx, a.y + 2, 0); await sleep(500);
  const b = await p.ev(`${q}; return {d:e.dataset.date,past:e.classList.contains('past')}`); ok(b.d === '2026-12-20' && !b.past, 'nach dem Ablegen am Sonntag nicht mehr grau', JSON.stringify(b));
  const c = await p.ev(`location.hash='#/heute'; await new Promise(r=>setTimeout(r,600)); const t=[...document.querySelectorAll('.timeline .blk')], col=n=>getComputedStyle(t.find(x=>x.textContent.includes(n)).querySelector('.blk-title')).color; return [col('Heimweg'),col('Abschalten'),col('Anfahrt')]`);
  ok(c[0] === c[1] && c[0] !== c[2], 'kommender Heimweg leuchtet wie alles Kommende, Anfahrt ist grau', c.join(' | '));
  ok(!p.errors.length, 'Konsole ohne Fehler', JSON.stringify(p.errors));
} catch (e) { bad++; console.error(e); } finally { console.log(bad ? `\n${bad} FEHLER` : '\nalles ok'); await C.close(); srv.close(); setTimeout(() => process.exit(bad ? 1 : 0), 1500); }
