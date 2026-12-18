// Ruhiger Timer für die Gewohnheit, die gerade läuft: ein Ring, der sich langsam füllt, nur ganze Minuten
// und am Ende ein leiser Ton. Er läuft auch bei geschlossenem Fenster weiter und übersteht einen Neustart.

import { esc, icon, openSheet, toast } from '../ui.js';
import { today } from '../time.js';
import { PREFIX } from '../env.js';

const KEY = `${PREFIX}timer`;        // nur auf diesem Gerät
const SOUND_KEY = `${PREFIX}timerSound`;
const FORGET = 3 * 3600;             // so lange nach dem Ende bleibt er noch stehen (Sekunden)

const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
let t = read();
let sheet = null;
let ticker = null;
let finish = () => {};

const elapsed = () => (t ? t.before + (t.paused ? 0 : Math.max(0, Date.now() - t.since) / 1000) : 0);
const left = () => t.sec - elapsed();
const save = () => { if (t) localStorage.setItem(KEY, JSON.stringify(t)); else localStorage.removeItem(KEY); };
const soundOn = () => localStorage.getItem(SOUND_KEY) !== '0';

/** "noch 12 Min" – bewusst ohne Sekunden */
function leftText() {
  const s = left();
  if (s <= 0) return 'Zeit ist um';
  return s < 60 ? 'gleich geschafft' : `noch ${Math.ceil(s / 60)} Min`;
}

export const timerFor = (b) => (t && t.id === b.id && t.date === b.date ? leftText() : null);

// ---------- Leiser Ton am Ende ----------

let audio = null;
/** Muss in einem Klick vorbereitet werden, sonst bleibt der Browser stumm */
function prepareSound() {
  try { audio ||= new AudioContext(); audio.resume(); } catch { audio = null; }
}

/** Klangschale: zwei reine Töne, die fünf Sekunden ausklingen */
function chime() {
  navigator.vibrate?.([50, 150, 50]);
  if (!audio || !soundOn()) return;
  const at = audio.currentTime + 0.05;
  for (const [hz, vol] of [[264, 0.14], [396, 0.07], [792, 0.02]]) {
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = hz;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 5);
    o.connect(g).connect(audio.destination);
    o.start(at); o.stop(at + 5.1);
  }
}

// ---------- Bildschirm anlassen, solange das Fenster offen ist ----------

let lock = null;
async function keepAwake() {
  const want = sheet && t && !t.paused && left() > 0 && document.visibilityState === 'visible';
  if (want && !lock) {
    try {
      lock = await navigator.wakeLock?.request('screen');
      lock?.addEventListener('release', () => { lock = null; });
    } catch { lock = null; }
  } else if (!want && lock) { lock.release(); lock = null; }
}

// ---------- Anzeige ----------

function body() {
  return `
    <div class="tm ${t.color ? `c-${t.color}` : ''}">
      <div class="tm-ring">
        <progress class="sr-only" max="100" value="0" aria-label="Fortschritt"></progress>
        <svg viewBox="0 0 220 220" aria-hidden="true">
          <circle class="tm-breath" cx="110" cy="110" r="76"/>
          <circle class="tm-track" cx="110" cy="110" r="98"/>
          <circle class="tm-fill" cx="110" cy="110" r="98" pathLength="100" transform="rotate(-90 110 110)"/>
        </svg>
        <div class="tm-mid" aria-hidden="true"><span class="tm-num"></span><span class="tm-unit"></span></div>
      </div>
      <div class="tm-ctrl">
        <button type="button" class="btn ghost" data-act="less" aria-label="5 Minuten weniger">− 5</button>
        <button type="button" class="tm-play" data-act="toggle"></button>
        <button type="button" class="btn ghost" data-act="more" aria-label="5 Minuten mehr">+ 5</button>
      </div>
      <div class="row center-row gap wrap">
        <button type="button" class="btn ghost" data-act="stop">Beenden</button>
        <button type="button" class="btn primary" data-act="done">${icon('check', 16)} Geschafft</button>
      </div>
      <label class="switch small"><input type="checkbox" data-act="sound" ${soundOn() ? 'checked' : ''}><span>Leiser Ton am Ende</span></label>
      <p class="muted small">Du kannst das Fenster schließen, der Timer läuft weiter. Der Ton kommt nur, solange die App offen ist.</p>
    </div>`;
}

/** Nur die Teile auffrischen, die sich ändern */
function draw() {
  const pill = document.getElementById('timer-pill');
  if (!t) { pill?.remove(); return; }
  const s = left(), pct = Math.min(100, Math.max(0, (elapsed() / t.sec) * 100)), over = s <= 0;
  if (sheet) {
    const q = (x) => sheet.dlg.querySelector(x);
    const num = over ? '✓' : s < 60 ? '< 1' : String(Math.ceil(s / 60));
    const unit = over ? 'Nimm dir einen Moment' : t.paused ? 'Pause' : s < 60 || Math.ceil(s / 60) === 1 ? 'Minute' : 'Minuten';
    const label = t.paused ? 'Weiter' : 'Pause';
    if (q('.tm-num').textContent !== num) q('.tm-num').textContent = num;
    if (q('.tm-unit').textContent !== unit) q('.tm-unit').textContent = unit;
    q('.tm-fill').style.strokeDasharray = `${pct.toFixed(2)} 100`;
    q('progress').value = pct;
    q('progress').setAttribute('aria-valuetext', leftText());
    q('.tm').classList.toggle('paused', t.paused);
    q('.tm').classList.toggle('over', over);
    const play = q('.tm-play');
    if (play.getAttribute('aria-label') !== label) { play.setAttribute('aria-label', label); play.innerHTML = icon(t.paused ? 'play' : 'pause', 26); }
    play.disabled = over;
  }
  if (sheet) { pill?.remove(); return; }
  const el = pill || Object.assign(document.createElement('button'), { id: 'timer-pill', type: 'button' });
  if (!pill) { el.dataset.global = 'timer'; document.body.appendChild(el); }
  el.className = `${t.color ? `c-${t.color}` : ''} ${over ? 'over' : ''}`;
  const html = `<span class="tp-ring" style="--p:${Math.round(pct)}"></span><span>${esc(t.emoji || '')} ${esc(t.title)}</span><b>${t.paused ? 'Pause' : leftText()}</b>`;
  if (el.dataset.html !== html) { el.dataset.html = html; el.innerHTML = html; }
}

function tick() {
  if (t && left() < -FORGET) { t = null; save(); }
  if (t && !t.paused && !t.rung && left() <= 0) {
    t.rung = true; save();
    chime();
    if (!sheet) toast(`${t.title}: Zeit ist um. Nimm dir einen Moment.`);
  }
  draw();
  keepAwake();
  clearTimeout(ticker);
  if (t) ticker = setTimeout(tick, t.paused ? 5000 : 1000);
}

function change(patch) { Object.assign(t, patch); save(); tick(); }
function clear() { t = null; save(); tick(); }

export function openTimer() {
  if (!t || sheet) return;
  sheet = openSheet({
    title: `${t.emoji || ''} ${t.title}`,
    cls: 'timer',
    body: body(),
    onClose: () => { sheet = null; tick(); },
    handlers: {
      click: {
        toggle: () => { prepareSound(); change(t.paused ? { paused: false, since: Date.now() } : { before: elapsed(), paused: true }); },
        less: () => change({ sec: Math.max(60, elapsed() + 60, t.sec - 300) }),
        more: () => { prepareSound(); change({ sec: Math.max(t.sec, elapsed()) + 300, rung: false }); },
        stop: (_, __, { close }) => { close(); clear(); },
        done: (_, __, { close }) => { const was = t; close(); clear(); finish(was); },
      },
      change: { sound: (el) => { localStorage.setItem(SOUND_KEY, el.checked ? '1' : '0'); } },
    },
  });
  tick();
}

/** Timer für einen Block starten. Läuft er schon, geht nur das Fenster auf. */
export function startTimer(b) {
  prepareSound();
  if (!timerFor(b)) {
    t = { id: b.id, date: b.date, title: b.title, emoji: b.emoji, color: b.color, sec: Math.max(1, b.end - b.start) * 60, before: 0, since: Date.now(), paused: false, rung: false };
    save();
  }
  openTimer();
}

/** Läuft gerade ein Timer, der noch klingen soll? */
export const timerRunning = () => !!t && !t.paused && left() > 0;

/** Kann für diesen Block ein Timer laufen? Nur für heutige, noch offene Gewohnheiten */
export const timeable = (b, done) => b.kind === 'routine' && !done && b.date === today();

/** Beim Start der App: `onFinish(timer)` wird bei „Geschafft“ aufgerufen */
export function initTimer(onFinish) {
  finish = onFinish;
  document.addEventListener('visibilitychange', () => { if (t) tick(); });
  addEventListener('storage', (e) => { if (e.key === KEY) { t = read(); tick(); } }); // zweites Fenster
  tick();
}
