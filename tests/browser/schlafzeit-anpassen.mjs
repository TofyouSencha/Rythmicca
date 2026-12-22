// Schlafzeit nachträglich anpassen: in der Woche auf den Schlaf tippen. node tests/browser/schlafzeit-anpassen.mjs
import { serve, chrome, sleep, SEED, ROOT, SHOTS } from './browser.mjs';
const srv = await serve(ROOT); const C = await chrome(); const OUT = SHOTS;
let bad = 0; const ok = (c, m, x = '') => { if (!c) bad++; console.log(c ? '✓' : '✗ FEHLER', m, c ? '' : JSON.stringify(x)?.slice(0, 700)); };
// Freitag, 18.12.2026, 20:00
const clock = `{const RD=Date; const t0=performance.now(); const base=new RD(2026,11,18,20,0).getTime(); Date=class extends RD{constructor(...a){a.length?super(...a):super(Date.now())} static now(){return base+performance.now()-t0}};}`;
const H = `const S=await import('/js/store.js'),L=await import('/js/logic.js'); const w=ms=>new Promise(r=>setTimeout(r,ms)); const dlg=()=>document.querySelector('dialog[open]');
  const col=(d)=>document.querySelector('.g-col[data-date="'+d+'"]'); const night=(d)=>col(d).querySelector('.g-sleep:not(:first-child), .g-sleep span')?.closest('.g-sleep');
  const lbl=(d)=>night(d).querySelector('span').innerText.replace(/\\s+/g,' ').trim();
  const setT=(v)=>{const f=dlg().querySelector('[name=bed]'); f.value=v; f.dispatchEvent(new Event('input',{bubbles:true})); f.dispatchEvent(new Event('change',{bubbles:true}));};
  const save=async()=>{dlg().querySelector('.btn.primary').click(); await w(330);};`;

const run = async ([w, h, mob, theme, tf]) => {
  const t = (s) => `${w} ${theme}: ${s}`, p = await C.page(w, h, mob);
  await p.S('Page.addScriptToEvaluateOnNewDocument', { source: clock }); await p.go(srv.url); await sleep(600);
  await p.ev(SEED.replaceAll('__N__', '0').replaceAll('__M__', '6') + `S.setSettings({theme:'${theme}',timeFormat:'${tf}'}); S.setMeta({onboarded:true}); localStorage.setItem('${'rhythmus.'}weekView','grid');`);
  await p.S('Page.reload'); await sleep(900); await p.ev(`location.hash='#/woche'`); await sleep(500);

  let r = await p.ev(H + `const ds=[...document.querySelectorAll('.g-col')].map(c=>c.dataset.date);
    return {btn:ds.map(d=>!!col(d).querySelector('button.g-sleep')), plan:L.getPlan('2026-12-14').nights['2026-12-16'].bed, lbl:lbl('2026-12-16'), top:night('2026-12-16').offsetTop}`);
  ok(r.btn.join() === 'true,true,true,true,true,false,false', t('vergangene Nächte und heute antippbar, kommende nicht'), r.btn);
  const plan = r.plan, top0 = r.top, lbl0 = r.lbl;

  // Das gewählte Gesicht am Rand ragt nicht aus dem Fenster
  r = await p.ev(H + `night('2026-12-16').click(); await w(350); const o=[]; for(const v of [1,5]){dlg().querySelector('[data-act=q][data-val="'+v+'"]').click(); await w(300); const b=dlg().querySelector('.sheet-body'); o.push(b.scrollWidth-b.clientWidth)} dlg().querySelector('[data-act=__close]').click(); await w(400); return o`);
  ok(r.every((x) => x <= 0), t('Schlafgesichter passen ins Fenster'), r);

  // Mittwoch: später ins Bett
  r = await p.ev(H + `night('2026-12-16').click(); await w(350); const title=dlg().querySelector('h2').textContent, txt=dlg().innerText;
    setT('${tf === 'h12' ? '23:40' : '23:40'}'); dlg().querySelector('[data-act=q][data-val="4"]').click(); await w(50); await save();
    return {title, txt, day:L.getDay('2026-12-17'), lbl:lbl('2026-12-16'), top:night('2026-12-16').offsetTop, open:!!dlg()}`);
  ok(r.title === 'Nacht von Mi auf Do' && /Geplant war/.test(r.txt), t(`Fenster „${r.title}“`), r.txt);
  ok(r.day.bedActual === '23:40' && r.day.sleep === 4 && !r.open, t('gespeichert, Fenster zu'), r.day);
  ok(r.lbl.startsWith(tf === 'h12' ? '11:40' : '23:40') && r.top > top0, t(`Raster zeigt die echte Zeit: ${r.lbl}`), r);
  await p.ev(`document.querySelector('.week-grid').scrollIntoView({block:'end'})`); await sleep(200); await p.shot(`${OUT}ns-${w}-${theme}-raster.png`);

  // Nach Mitternacht, dann wieder wie geplant
  r = await p.ev(H + `night('2026-12-17').click(); await w(350); setT('00:30'); await save(); const a={lbl:lbl('2026-12-17'),h:night('2026-12-17').getBoundingClientRect().height,col:col('2026-12-17').getBoundingClientRect().height, top:night('2026-12-17').offsetTop};
    night('2026-12-16').click(); await w(350); const knopf=!!dlg().querySelector('[data-act=planned]'); dlg().querySelector('[data-act=planned]').click(); await w(330);
    return {...a, knopf, day:L.getDay('2026-12-17'), back:lbl('2026-12-16'), over:document.documentElement.scrollWidth-innerWidth}`);
  ok(/^(00:30|12:30)/.test(r.lbl) && r.h > 8 && r.top + r.h <= r.col + 1, t(`nach Mitternacht passt ins Raster: ${r.lbl}`), r);
  ok(r.knopf && r.day.bedActual == null && r.day.sleep === 4 && r.back === lbl0 && r.over <= 0, t('„Wie geplant“ setzt zurück, Bewertung bleibt'), r);

  // Kommende Nächte und die nächste Woche: genau wie geplant, nichts ragt über den Tag
  for (const wk of ['diese', 'nächste']) {
    if (wk === 'nächste') { await p.ev(`document.querySelector('[data-act=next]').click()`); await sleep(400); }
    r = await p.ev(H + `const T=await import('/js/time.js'); const g=document.querySelector('.week-grid'), lo=+g.dataset.lo, k=+g.dataset.k;
      return [...document.querySelectorAll('.g-col')].filter(c=>c.dataset.date>T.today()).map(c=>{const d=c.dataset.date, n=L.getPlan(T.weekStart(d)).nights[d], s=[...c.querySelectorAll('.g-sleep')].at(-1);
        return {d, top:parseFloat(s.style.top), soll:(n.bed-lo)*k, lbl:s.innerText.trim(), plan:T.fmt(n.bed)};})`);
    ok(r.length && r.every((x) => Math.abs(x.top - x.soll) < 0.6 && x.top > 0 && x.lbl.startsWith(x.plan)), t(`${wk} Woche: kommende Nächte wie geplant (${r.length})`), r);
    if (wk === 'nächste') { await p.ev(`document.querySelector('[data-act=prev]').click()`); await sleep(400); }
  }

  // Vertippt: Hinweis statt Speichern
  r = await p.ev(H + `night('2026-12-16').click(); await w(350); setT('12:00'); dlg().querySelector('.btn.primary').click(); await w(330); const h=dlg()?.querySelector('.hint'); const o={offen:!!dlg(), txt:h&&!h.hidden&&h.textContent, day:L.getDay('2026-12-17').bedActual}; dlg()?.querySelector('[data-act=__close]').click(); await w(300); return o`);
  ok(r.offen && /Meintest du (00:00|12:00 AM)/.test(r.txt) && r.day == null, t(`12:00 vertippt: „${r.txt}“`), r);
  // Kaputte Werte im Plan: trotzdem nie ein ganzer Tag Schlaf, jede Nacht mit Uhrzeit
  r = await p.ev(H + `const keep=L.getPlan('2026-12-14'), bad=[false,null,0,NaN,undefined,'22:30',-50]; S.put('plans','2026-12-14',{...keep,nights:Object.fromEntries(Object.entries(keep.nights).map(([d,n],i)=>[d,{...n,bed:bad[i]}]))}); await w(400);
    const g=document.querySelector('.week-grid'), H0=(+g.dataset.hi-+g.dataset.lo)*+g.dataset.k; const o=[...document.querySelectorAll('.g-col')].map(c=>{const s=[...c.querySelectorAll('.g-sleep')]; return [s.reduce((a,x)=>a+parseFloat(x.style.height),0)/H0, s.at(-1).innerText.trim().split('\\n')[0]]}); S.put('plans','2026-12-14',keep); await w(400); return o`);
  ok(r.length === 7 && r.every((x) => x[0] < 0.5 && /^\d{1,2}:\d\d/.test(x[1])), t('kaputte Werte: nie ein ganzer Tag Schlaf, immer eine Uhrzeit'), r);

  // Rückblick sieht die echte Zeit
  r = await p.ev(`location.hash='#/rueckblick'; await new Promise(r=>setTimeout(r,450)); return document.querySelector('#view').innerText.includes('tatsächlich')`);
  ok(r, t('Rückblick zeigt „tatsächlich“'), r);
  await p.ev(`location.hash='#/woche'`); await sleep(450);

  // Liste
  if (mob) {
    await p.ev(`document.querySelector('.wk-toggle [data-val=list]').click()`); await sleep(350);
    r = await p.ev(H + `const cards=[...document.querySelectorAll('.day-card')]; const n=cards.map(c=>!!c.querySelector('.dc-night'));
      const c=cards[3]; c.open=true; await w(50); const b=c.querySelector('.dc-night'); b.scrollIntoView({block:'center'}); const vor=b.innerText.replace(/\\s+/g,' ');
      b.click(); await w(350); const title=dlg().querySelector('h2').textContent; setT('23:15'); await save();
      const c2=document.querySelectorAll('.day-card')[3]; return {n, vor, title, nach:c2.querySelector('.dc-night').innerText.replace(/\\s+/g,' '), meta:c2.querySelector('.dc-meta').textContent.replace(/\\s+/g,' ').trim(), over:document.documentElement.scrollWidth-innerWidth}`);
    ok(r.n.join() === 'true,true,true,true,true,false,false', t('Liste: Knopf an vergangenen Tagen und heute'), r.n);
    ok(r.title === 'Nacht von Do auf Fr' && /23:15|11:15/.test(r.nach) && /23:15|11:15/.test(r.meta) && r.over <= 0, t(`Liste: ${r.vor} → ${r.nach}`), r);
    await sleep(150); await p.shot(`${OUT}ns-${w}-${theme}-liste.png`);
    await p.ev(`document.querySelector('.day-card .dc-night').click()`); await sleep(400); await p.shot(`${OUT}ns-${w}-${theme}-fenster.png`);
  }
  ok(!p.errors.length, t('Konsole ohne Fehler'), p.errors); await p.shut();
};
try { await Promise.all([run([412, 915, true, 'dark', 'h24']), run([360, 780, true, 'light', 'h12']), run([1920, 1080, false, 'light', 'h24'])]); }
catch (e) { bad++; console.error(e); } finally { console.log(bad ? `${bad} FEHLER` : 'alles ok'); await C.close(); srv.close(); setTimeout(() => process.exit(bad ? 1 : 0), 1000); }
