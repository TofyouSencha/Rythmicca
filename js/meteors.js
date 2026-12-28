// Nächte mit besonders vielen Sternschnuppen. Rechnet komplett auf dem Gerät, ohne Internet.
// Ströme aus der Arbeitsliste der International Meteor Organization (Kalender 2027): Sonnenlänge des Höhepunkts,
// Ausstrahlungspunkt (Rektaszension, Deklination), Helligkeitsverteilung `r`, Rate unter besten Bedingungen `zhr`.
// `up` und `down` = wie schnell es davor und danach abklingt (Jenniskens 1994). Damit gilt die Liste für jedes Jahr.
import { HOUR, moonAlt, moonPhase, starAlt, sunAlt, sunLon2000 } from './astro.js';
import { addDays, parseIso, iso } from './time.js';

const SHOWERS = [
  { name: 'Quadrantiden', sun: 283.15, ra: 230, dec: 49, r: 2.1, zhr: 80, up: 2.5, down: 2.5 },
  { name: 'Lyriden', sun: 32.32, ra: 271, dec: 34, r: 2.1, zhr: 18, up: 0.22, down: 0.22 },
  { name: 'Eta-Aquariiden', sun: 45.5, ra: 338, dec: -1, r: 2.4, zhr: 50, up: 0.08, down: 0.08 },
  { name: 'Delta-Aquariiden', sun: 128, ra: 340, dec: -16, r: 2.5, zhr: 25, up: 0.09, down: 0.09 },
  { name: 'Perseiden', sun: 140, ra: 48, dec: 58, r: 2.2, zhr: 110, up: 0.2, down: 0.2 },
  { name: 'Orioniden', sun: 208, ra: 95, dec: 16, r: 2.5, zhr: 20, up: 0.12, down: 0.12 },
  { name: 'Leoniden', sun: 235.27, ra: 152, dec: 22, r: 2.5, zhr: 15, up: 0.39, down: 0.39 },
  { name: 'Geminiden', sun: 262.2, ra: 112, dec: 33, r: 2.6, zhr: 150, up: 0.2, down: 0.5 },
  { name: 'Ursiden', sun: 270.7, ra: 217, dec: 76, r: 2.8, zhr: 10, up: 0.6, down: 0.6 },
];
const DARK = -10;       // Sonnenhöhe, ab der es dunkel genug ist
export const MANY = 25; // ab so vielen je Stunde ist es eine besondere Nacht (sonst sind es 5 bis 10)
const RAD = Math.PI / 180;

/** Sichtbare Sternschnuppen je Stunde auf dem Land bei klarem Himmel. Mondlicht überstrahlt die schwachen. */
function rateAt(ts, pos, s) {
  const h = starAlt(ts, pos, s.ra, s.dec);
  if (h <= 0) return 0;
  const off = ((sunLon2000(ts) - s.sun + 540) % 360) - 180;
  const m = moonAlt(ts, pos), glare = m > 0 ? 2.2 * moonPhase(ts).lit ** 1.5 * Math.sin(m * RAD) ** 0.3 : 0;
  return s.zhr * 10 ** (-(off < 0 ? s.up : s.down) * Math.abs(off)) * Math.sin(h * RAD) * s.r ** (-0.3 - glare);
}

const cache = new Map();
/** Stärkster Strom der Nacht, die am Abend von `date` beginnt: { name, rate, from, to (beste Zeit), dark (ab wann es dunkel ist) } */
function strongest(date, pos) {
  const key = `${date}|${pos.lat}|${pos.lon}`;
  if (cache.has(key)) return cache.get(key);
  const noon = parseIso(date).setHours(12, 0, 0, 0);
  let best = null;
  for (const s of SHOWERS) {
    const off = Math.abs(((sunLon2000(noon + 12 * HOUR) - s.sun + 540) % 360) - 180);
    if (off > 6) continue;
    const at = [];
    for (let ts = noon; ts < noon + 24 * HOUR; ts += HOUR / 4) if (sunAlt(ts, pos) < DARK) at.push([ts, rateAt(ts, pos, s)]);
    const top = Math.max(0, ...at.map((x) => x[1]));
    if (top < MANY || top <= (best?.rate || 0)) continue;
    const good = at.filter((x) => x[1] >= top * 0.7);
    best = { name: s.name, rate: Math.round(top / 5) * 5, from: good[0][0], to: good[good.length - 1][0] + HOUR / 4, dark: at[0][0] };
  }
  if (cache.size > 400) cache.clear();
  cache.set(key, best);
  return best;
}

/** Die Nacht ab dem Abend von `date`, wenn sie besonders ist, sonst null. Je Strom zählen nur die besten ein bis drei Nächte. */
export function meteorNight(date, pos) {
  const n = strongest(date, pos);
  return n && [-2, -1, 1, 2].every((k) => n.rate >= 0.7 * (strongest(addDays(date, k), pos)?.rate || 0)) ? n : null;
}

/** Tag, an dessen Abend die laufende oder nächste Nacht beginnt: Vor Sonnenaufgang ist das noch der Vortag */
export function nightDate(ts, pos) {
  const d = iso(new Date(ts));
  return new Date(ts).getHours() < 12 && sunAlt(ts, pos) < DARK ? addDays(d, -1) : d;
}
