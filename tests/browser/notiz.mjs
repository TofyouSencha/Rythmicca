// „Was war schön?“ ist schon beim Tippen gesichert. node tests/browser/notiz.mjs
import { serve, chrome, sleep, SEED, ROOT } from './browser.mjs';
const srv = await serve(ROOT); const C = await chrome();
let bad = 0; const ok = (c, m, x = '') => { if (!c) bad++; console.log(c ? '✓' : '✗ FEHLER', m, c ? '' : JSON.stringify(x)); };
const clock = `{const RD=Date; const t0=performance.now(); const base=new RD(2026,11,16,20,0).getTime(); Date=class extends RD{constructor(...a){a.length?super(...a):super(Date.now())} static now(){return base+performance.now()-t0}};}`;
const field = `document.querySelector('[data-act=dayNote]')`;
try {
  for (const [w, h, mob] of [[412, 915, true], [1920, 1080, false]]) {
    const p = await C.page(w, h, mob);
    await p.S('Page.addScriptToEvaluateOnNewDocument', { source: clock }); await p.go(srv.url); await sleep(600);
    await p.ev(SEED.replaceAll('__N__', '0').replaceAll('__M__', '4') + `S.setMeta({onboarded:true});`); await sleep(200);
    await p.S('Page.reload'); await sleep(900);
    await p.ev(`const f=${field}; f.scrollIntoView({block:'center'}); f.focus(); window.__f=f; window.__y=scrollY;`);
    for (const x of ['Ein ', 'langer ', 'Spaziergang ', 'am See']) { await p.S('Input.insertText', { text: x }); await sleep(150); }
    await sleep(400);
    let r = await p.ev(`return {same:${field}===window.__f && document.activeElement===window.__f, v:${field}.value, y:scrollY===window.__y, saved:(await import('/js/logic.js')).getDay('2026-12-16').note}`);
    ok(r.same && r.y && r.v === 'Ein langer Spaziergang am See', `${w}: beim Tippen bleibt das Feld ruhig stehen`, r);
    ok(r.saved === r.v, `${w}: gesichert, ohne das Feld zu verlassen`, r);
    await p.S('Page.reload'); await sleep(900);
    ok(await p.ev(`return ${field}.value`) === 'Ein langer Spaziergang am See', `${w}: nach dem Schließen der App noch da`);
    // Danach wie gewohnt: Feld verlassen zeichnet neu, Leeren löscht
    r = await p.ev(`const f=${field}; f.focus(); f.select(); document.execCommand('delete'); f.blur(); await new Promise(r=>setTimeout(r,600)); return {v:${field}.value, saved:(await import('/js/logic.js')).getDay('2026-12-16').note, neu:${field}!==f}`);
    ok(r.v === '' && r.saved === '' && r.neu, `${w}: Leeren löscht die Notiz`, r);
    ok(!p.errors.length, `${w}: Konsole ohne Fehler`, p.errors); await p.shut();
  }
} catch (e) { bad++; console.error(e); } finally { console.log(bad ? `${bad} FEHLER` : 'alles ok'); await C.close(); srv.close(); setTimeout(() => process.exit(bad ? 1 : 0), 1500); }
