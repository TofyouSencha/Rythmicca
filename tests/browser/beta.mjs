// Hauptversion und Beta nebeneinander. node tests/browser/beta.mjs
import { serve, chrome, sleep, ROOT, SHOTS } from './browser.mjs'; import fs from 'node:fs'; import path from 'node:path';
const REPO = ROOT; const T = path.join(SHOTS, 'beta-probe'); const OUT = SHOTS;
fs.rmSync(T, { recursive: true, force: true });
const copy = (to) => fs.cpSync(REPO, to, { recursive: true, filter: (s) => !/[\\/](\.git|\.github|\.claude|tests)([\\/]|$)/.test(s.slice(REPO.length)) });
copy(T); copy(path.join(T, 'beta'));
const m = path.join(T, 'beta', 'manifest.webmanifest'); fs.writeFileSync(m, fs.readFileSync(m, 'utf8').replace('"short_name": "Rhythmicca"', '"short_name": "Rhythmicca Beta"'));
const srv = await serve(T); const url = srv.url.replace('localhost', '127.0.0.1'); const C = await chrome();
let bad = 0; const ok = (c, msg, x = '') => { if (!c) bad++; console.log(c ? '✓' : '✗ FEHLER', msg, c ? '' : x); };
try {
  for (const [w, h, mob] of [[412, 915, true], [1920, 1080, false]]) {
    console.log('---', w);
    const p = await C.page(w, h, mob);
    await p.go(url); await sleep(2000);
    await p.ev(`const S=await import('/js/store.js'); S.setSettings({theme:'dark'}); S.put('tasks','echt1',{id:'echt1',title:'Echte Aufgabe',done:false});`);
    await p.go(url + 'beta/'); await sleep(2500); await p.go(url + 'beta/'); await sleep(1500);
    let r = await p.ev(`return { bar: !!document.querySelector('.beta-bar'), title: document.title, theme: document.documentElement.dataset.theme,
      copy: localStorage.getItem('rhythmicca-beta.v1')?.includes('Echte Aufgabe'), ctrl: navigator.serviceWorker.controller?.scriptURL, caches: (await caches.keys()).join() }`);
    console.log(JSON.stringify(r));
    ok(r.bar && r.title === 'Rhythmicca Beta', 'Beta-Leiste und Titel');
    ok(r.theme === 'dark' && r.copy, 'Beta hat beim ersten Öffnen eine Kopie der echten Daten (mit dunklem Thema)');
    ok(/\/beta\/sw\.js$/.test(r.ctrl || ''), 'Beta läuft mit eigenem Service Worker', r.ctrl);
    // In der Beta ändern: echte Daten bleiben gleich
    const mainBefore = await p.ev(`return localStorage.getItem('rhythmus.v1')`);
    await p.ev(`const S=await import('/beta/js/store.js'); S.put('tasks','beta1',{id:'beta1',title:'Nur Beta',done:false}); S.setSettings({theme:'light'});`);
    await sleep(300);
    ok(await p.ev(`return localStorage.getItem('rhythmus.v1')`) === mainBefore, 'Änderungen in der Beta lassen die echten Daten unberührt');
    location: {
      await p.ev(`location.hash='#/einstellungen'`); await sleep(600);
      const txt = await p.ev(`document.querySelectorAll('#view details').forEach(d=>d.open=true); return document.querySelector('#view').innerText`);
      ok(/In der Beta aus/.test(txt) && !/Mit Google verbinden|Verbinden/.test(txt.match(/Google[\s\S]{0,300}/)?.[0] || ''), 'Google ist in der Beta aus');
    }
    await p.shot(`${OUT}beta-${w}.png`);
    // Daten neu holen
    await p.ev(`document.querySelector('.beta-copy').click()`); await sleep(500);
    await p.ev(`[...document.querySelectorAll('dialog[open] button')].find(b=>b.textContent.includes('Neu holen')).click()`); await sleep(2000);
    r = await p.ev(`const d=localStorage.getItem('rhythmicca-beta.v1'); return [d.includes('Nur Beta'), d.includes('Echte Aufgabe'), document.documentElement.dataset.theme]`);
    ok(!r[0] && r[1] && r[2] === 'dark', 'Daten neu holen ersetzt den Beta-Stand', JSON.stringify(r));
    // Zurück zur Hauptversion: eigener Worker, beide Speicher da, keine Leiste
    await p.go(url); await sleep(1500); await p.go(url); await sleep(1200);
    r = await p.ev(`return { bar: !!document.querySelector('.beta-bar'), ctrl: navigator.serviceWorker.controller?.scriptURL, caches: (await caches.keys()).sort().join(), data: localStorage.getItem('rhythmus.v1').includes('Nur Beta') }`);
    console.log(JSON.stringify(r));
    ok(!r.bar && !r.data && /127\.0\.0\.1:\d+\/sw\.js$/.test(r.ctrl || ''), 'Hauptversion: keine Leiste, eigener Worker, echte Daten');
    ok(/beta-rhythmus-[0-9a-f]{8}/.test(r.caches) && /(^|,)rhythmus-[0-9a-f]{8}/.test(r.caches), 'beide Offline-Speicher bestehen nebeneinander', r.caches);
    ok(!p.errors.length, 'Konsole ohne Fehler', JSON.stringify(p.errors)); await p.shut();
  }
} catch (e) { bad++; console.error(e); } finally { console.log(bad ? `\n${bad} FEHLER` : '\nalles ok'); await C.close(); srv.close(); setTimeout(() => process.exit(bad ? 1 : 0), 1500); }
