// Rahmen der Browserprüfungen: eigener Webserver und ein unsichtbares Chrome, das tippt und klickt wie ein Mensch.
// Chrome wird gesucht oder steht in der Umgebungsvariable CHROME.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
/** Ordner der App */
export const ROOT = fileURLToPath(new URL('../../', import.meta.url)).replace(/[\\/]$/, '');
/** Hier landen die Bilder zum Nachsehen (Umgebungsvariable BILDER oder ein Ordner im Zwischenspeicher des Systems) */
export const SHOTS = path.join(process.env.BILDER || path.join(os.tmpdir(), 'rhythmicca-bilder'), '/').replaceAll('\\', '/');
fs.mkdirSync(SHOTS, { recursive: true });
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((f) => f && fs.existsSync(f));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
export function serve(root, opt = {}) {
  const log = []; const o = { delay: 0, ...opt };
  const srv = http.createServer((q, r) => {
    const p = decodeURIComponent(new URL(q.url, 'http://x').pathname); const f = path.join(root, p.endsWith('/') ? p + 'index.html' : p); log.push(p);
    const go = () => { if (!f.startsWith(path.resolve(root)) && !f.startsWith(path.normalize(root))) { r.writeHead(403).end(); return; }
      fs.readFile(f, (e, d) => { if (e) { r.writeHead(404).end(); return; } const tag = `"${d.length}-${fs.statSync(f).mtimeMs}"`;
        if (q.headers['if-none-match'] === tag) { r.writeHead(304, { ETag: tag, 'Cache-Control': 'max-age=600' }).end(); return; }
        r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'text/plain', ETag: tag, 'Cache-Control': 'max-age=600' }).end(d); }); };
    o.delay ? setTimeout(go, o.delay) : go();
  });
  return new Promise((res) => srv.listen(0, '127.0.0.1', () => res({ port: srv.address().port, url: `http://localhost:${srv.address().port}/`, log, opt: o, close: () => { srv.closeAllConnections(); srv.close(); } })));
}
export async function chrome() {
  if (!CHROME) throw new Error('Chrome nicht gefunden. Pfad in der Umgebungsvariable CHROME angeben.');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rh-'));
  const p = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', '--lang=de-DE', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const ws = await new Promise((ok, no) => { let b = ''; p.stderr.on('data', (d) => { b += d; const m = b.match(/ws:\/\/\S+/); if (m) ok(m[0]); }); setTimeout(() => no(new Error('chrome: ' + b)), 20000); });
  const s = new WebSocket(ws); await new Promise((r) => { s.onopen = r; });
  let id = 0; const wait = new Map(); const subs = new Set();
  s.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { const w = wait.get(d.id); wait.delete(d.id); d.error ? w.no(new Error(JSON.stringify(d.error))) : w.ok(d.result); } else subs.forEach((f) => f(d)); };
  const send = (method, params = {}, sessionId) => new Promise((ok, no) => { const i = ++id; wait.set(i, { ok, no }); s.send(JSON.stringify({ id: i, method, params, sessionId })); });
  async function page(w = 1920, h = 1080, mobile = false, inCtx = null) {
    const browserContextId = inCtx || (await send('Target.createBrowserContext')).browserContextId; const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId, ...(inCtx ? { background: false } : { width: w, height: h }) });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true }); const S = (m, a) => send(m, a, sessionId); const errors = [];
    subs.add((d) => { if (d.sessionId !== sessionId) return; if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text); if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push(d.params.args.map((a) => a.value || a.description).join(' ')); });
    await S('Runtime.enable'); await S('Page.enable'); await S('Performance.enable'); const size = (w, h, mobile = false) => S('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile }); await size(w, h, mobile);
    if (mobile) await S('Emulation.setTouchEmulationEnabled', { enabled: true });
    const ev = async (x) => { const r = await S('Runtime.evaluate', { expression: `(async()=>{${x}})()`, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
    const go = async (url) => { const done = new Promise((r) => { const f = (d) => { if (d.sessionId === sessionId && d.method === 'Page.loadEventFired') { subs.delete(f); r(); } }; subs.add(f); }); await S('Page.navigate', { url }); await done; };
    const metrics = async () => Object.fromEntries((await S('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
    const shot = async (f) => fs.writeFileSync(f, Buffer.from((await S('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    const listen = (fn) => subs.add((d) => { if (d.sessionId === sessionId && d.method === 'Fetch.requestPaused') fn(d.params).catch?.(() => {}); });
    return { S, ev, go, metrics, errors, size, shot, listen, ctx: browserContextId, shut: () => send('Target.closeTarget', { targetId }) };
  }
  return { page, send, close: async () => { try { await send('Browser.close'); } catch { /* */ } s.close(); setTimeout(() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* */ } }, 1500); } };
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Füllt die App mit realistischen Testdaten (nur im Testbrowser) */
export const SEED = `
  const L=await import('/js/logic.js'),S=await import('/js/store.js'),T=await import('/js/time.js');
  let x=7; Math.random=()=>{x=(x*16807)%2147483647; return x/2147483647;};
  const t=T.today(), ws=T.weekStart(t); const ty=[['early','07:00','15:30'],['early','07:00','15:30'],['off'],['late','13:30','22:00'],['late','13:30','22:00'],['early','09:00','17:30'],['off']];
  for(let w=-__N__;w<=1;w++) for(let i=0;i<7;i++){const a=ty[(i+w+700)%7]; S.put('shifts',T.addDays(ws,7*w+i),{type:a[0],start:a[1]||null,end:a[2]||null,deleted:false});}
  for(let i=0;i<__M__;i++) S.put('tasks','t'+i,{id:'t'+i,title:'Aufgabe '+i,dur:30,important:i%4===0,due:i%3?null:T.addDays(t,i%9),done:i>=12,doneAt:i>=12?1:null,createdAt:i});
  S.put('events','e1',{id:'e1',title:'Essen',emoji:'🍽️',date:T.addDays(ws,2),start:'18:00',end:'20:00',buffer:30,note:''});
  for(let w=-__N__;w<=1;w++) L.generatePlan(T.addDays(ws,7*w));
`;
