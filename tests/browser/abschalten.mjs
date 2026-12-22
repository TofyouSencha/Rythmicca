// Zeit zwischen Arbeit und Schlaf. node tests/browser/abschalten.mjs
import { serve, chrome, sleep, SEED, ROOT, SHOTS } from './browser.mjs';
const srv = await serve(ROOT); const C = await chrome(); const OUT = SHOTS;
const clock = `{const RD=Date; const t0=performance.now(); const base=new RD(2026,11,18,12,0).getTime(); Date=class extends RD{constructor(...a){a.length?super(...a):super(Date.now())} static now(){return base+performance.now()-t0}};}`;
let bad = 0; const ok = (c, m, x = '') => { if (!c) bad++; console.log(c ? '✓' : '✗ FEHLER', m, c ? '' : x); };
const NW = '2026-12-21';
const PLAN = `const L=await import('/js/logic.js'),T=await import('/js/time.js'),S=await import('/js/store.js'); const p=L.getPlan('${NW}'); return {sh:Object.fromEntries(T.weekDates('${NW}').map(d=>[d,S.get('shifts',d)?.type])),n:p.nights,b:p.blocks.map(b=>({d:b.date,k:b.kind,t:b.title,s:b.start,e:b.end,r:b.refId,l:b.locked})),now:L.getPlan('2026-12-14').nights}`;
try {
  for (const [w, h, mob, theme] of [[412, 915, true, 'dark'], [1920, 1080, false, 'light']]) {
    const p = await C.page(w, h, mob); await p.S('Page.addScriptToEvaluateOnNewDocument', { source: clock }); await p.go(srv.url); await sleep(500);
    await p.ev(SEED.replaceAll('__N__', '0').replaceAll('__M__', '9') + `S.setSettings({theme:'${theme}'});`);
    await p.S('Page.reload'); await sleep(1000);
    const a = await p.ev(PLAN); await p.ev(`location.hash='#/einstellungen'`); await sleep(500);
    const before = await p.ev(`const d=document.querySelector('[data-keep=set-schlaf]'); d.open=true; const i=d.querySelector('[name=workToSleep]'); return [i.value,d.innerText,d.querySelector('[name=unwindAfterWork]')]`);
    ok(before[0] === '60' && /frühestens um 23:00/.test(before[1]) && !before[2], `${w}: startet mit 60 Min (wie bisher)`, JSON.stringify(before));
    await p.ev(`const i=document.querySelector('[name=workToSleep]'); i.focus(); i.value='150'; i.dispatchEvent(new Event('change',{bubbles:true}))`); await sleep(500);
    const t = await p.ev(`const d=document.querySelector('[data-keep=set-schlaf]'); d.scrollIntoView({block:'center'}); return [d.open,d.innerText,document.body.innerText.includes('Plan angepasst'),document.documentElement.scrollWidth-innerWidth]`);
    ok(t[0] && /frühestens um 0?0:30/.test(t[1]) && t[2] && t[3] <= 0, `${w}: Hinweis 00:30, Karte bleibt offen, Rückmeldung`, JSON.stringify(t)); await p.shot(`${OUT}un-set-${w}.png`);
    const b = await p.ev(PLAN); const days = Object.keys(a.n); const late = days.filter((d) => a.sh[d] === 'late'); const key = (x) => JSON.stringify(x);
    ok(late.length && late.every((d) => a.n[d].bed === 1380 && b.n[d].bed === 1470), `${w}: nach Spätschichten 23:00 → 00:30 (${late.length} Tage)`, JSON.stringify(b.n));
    const moved = new Set(days.filter((d) => a.n[d].bed !== b.n[d].bed || a.n[d].wake !== b.n[d].wake)); const rest = days.filter((d) => !moved.has(d));
    const L1 = (x) => `${x.d} ${x.k} ${x.t} ${x.s}-${x.e}`; const has = new Set(b.b.map(L1)); const gone = a.b.filter((x) => rest.includes(x.d) && !has.has(L1(x))).map(L1);
    const extra = b.b.filter((x) => rest.includes(x.d) && !a.b.some((y) => L1(y) === L1(x))); const cnt = (P, r) => P.filter((x) => x.r === r && x.k === 'routine').length;
    ok(rest.length && !gone.length, `${w}: an Tagen ohne neue Schlafzeit verrutscht nichts (${rest.length})`, gone.join());
    ok([...new Set(a.b.filter((x) => x.k === 'routine').map((x) => x.r))].every((r) => cnt(b.b, r) === cnt(a.b, r)), `${w}: alle Gewohnheiten gleich oft in der Woche`, JSON.stringify(extra));
    const line = (x) => `${x.d} ${x.k} ${x.t} ${x.s}-${x.e}`; const A = a.b.map(line), B = b.b.map(line);
    if (mob) console.log('weg:', A.filter((x) => !B.includes(x)), 'neu:', B.filter((x) => !A.includes(x)), 'bewegte Tage', [...moved].join());
    const ev = late.flatMap((d) => { const end = b.b.find((x) => x.d === d && x.k === 'shift').e; return b.b.filter((x) => x.d === d && x.s >= end && !['commute', 'winddown', 'sleep'].includes(x.k) && x.t !== 'Lesen'); });
    ok(!ev.length, `${w}: Abend nach der Spätschicht bleibt frei`, JSON.stringify(ev));
    for (const d of late) console.log('  ', d, b.b.filter((x) => x.d === d && x.s >= 1320).map((x) => `${Math.floor(x.s / 60)}:${String(x.s % 60).padStart(2, '0')} ${x.t}`).join(', '));
    await p.ev(`location.hash='#/woche'`); await sleep(400); await p.ev(`document.querySelector('[data-act=next]').click()`); await sleep(400);
    if (mob) { await p.ev(`document.querySelector('.wk-toggle [data-val=grid]').click()`); await sleep(400); }
    await p.ev(`document.querySelector('.week-grid').scrollIntoView({block:'end'})`); await sleep(200); await p.shot(`${OUT}un-week-${w}.png`);
    await p.S('Page.reload'); await sleep(900); const c = await p.ev(`const S=await import('/js/store.js'); return S.getState().settings.workToSleep`); ok(c === 150, `${w}: bleibt nach Neustart`, c);
    ok(!p.errors.length, `${w}: Konsole ohne Fehler`, JSON.stringify(p.errors)); await p.shut();
  }
} catch (e) { bad++; console.error(e); } finally { console.log(bad ? `\n${bad} FEHLER` : '\nalles ok'); await C.close(); srv.close(); setTimeout(() => process.exit(bad ? 1 : 0), 1500); }
