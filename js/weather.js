// Aktuelles Wetter am eingetragenen Ort, vom freien Dienst Open-Meteo (ohne Konto und Schlüssel).
// Verschickt wird nur der auf etwa 10 km gerundete Ort. Ohne Ort oder ohne Netz bleibt der Himmel, wie er ist.

import { getState } from './store.js';
import { PREFIX } from './env.js';

const KEY = `${PREFIX}weather`;
const FRESH = 20 * 60_000, USABLE = 2 * 3_600_000, RETRY = 3 * 60_000;

// WMO-Wettercodes -> was vom Himmel fällt, wie stark (1–3), Text
const CODES = [
  [[45, 48], 'fog', 1, 'Nebel'],
  [[51, 53, 55], 'rain', 1, 'Nieselregen'],
  [[61, 80], 'rain', 1, 'Leichter Regen'],
  [[63, 81], 'rain', 2, 'Regen'],
  [[65, 82], 'rain', 3, 'Starker Regen'],
  [[56, 57, 66, 67], 'rain', 2, 'Gefrierender Regen'],
  [[71, 85], 'snow', 1, 'Leichter Schneefall'],
  [[73, 77], 'snow', 2, 'Schneefall'],
  [[75, 86], 'snow', 3, 'Starker Schneefall'],
  [[95], 'storm', 2, 'Gewitter'],
  [[96, 99], 'storm', 3, 'Gewitter mit Hagel'],
];

/** { kind: 'clear' | 'clouds' | 'fog' | 'rain' | 'snow' | 'storm', level, cover (0–1), text } */
export function describe(code, cloud) {
  const c = CODES.find(([codes]) => codes.includes(code));
  const cover = Math.max(0, Math.min(1, (Number(cloud) || 0) / 100));
  if (c) return { kind: c[1], level: c[2], text: c[3], cover: Math.max(cover, 0.75) };
  if (cover < 0.15) return { kind: 'clear', level: 0, cover, text: 'Klarer Himmel' };
  return { kind: 'clouds', level: 0, cover, text: cover < 0.4 ? 'Leicht bewölkt' : cover < 0.7 ? 'Wolkig' : cover < 0.9 ? 'Stark bewölkt' : 'Bedeckt' };
}

const place = () => {
  const { weather, place: p } = getState().settings;
  return weather !== false && p && Number.isFinite(p.lat) && Number.isFinite(p.lon) ? `${p.lat.toFixed(1)},${p.lon.toFixed(1)}` : null;
};
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
const current = () => { const w = read(), at = place(); return at && w?.at === at && Date.now() - w.ts < USABLE ? w : null; };

/** Wetter jetzt: { kind, level, cover, text, temp } oder null */
export function weather() {
  const w = current();
  return w && { ...describe(w.code, w.cloud), temp: w.temp };
}

let tried = null, busy = false; // nach einem Fehlschlag kurz warten
/** Holt das Wetter, wenn es fehlt oder alt ist, und meldet sich mit „rhythmus:weather“ */
export async function refreshWeather() {
  const at = place(), w = current();
  if (!at || busy || navigator.onLine === false || (w && Date.now() - w.ts < FRESH) || (tried?.at === at && Date.now() - tried.ts < RETRY)) return;
  busy = true;
  try {
    const [lat, lon] = at.split(',');
    const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=weather_code,cloud_cover,temperature_2m`, { credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!res.ok) throw new Error(res.status);
    const c = (await res.json()).current;
    localStorage.setItem(KEY, JSON.stringify({ at, ts: Date.now(), code: c.weather_code, cloud: c.cloud_cover, temp: c.temperature_2m }));
    dispatchEvent(new Event('rhythmus:weather'));
  } catch (e) { tried = { at, ts: Date.now() }; console.info('Wetter gerade nicht erreichbar', e.message); } finally { busy = false; }
}
