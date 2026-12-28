// Stand von Sonne und Mond, Auf- und Untergänge. Rechnet komplett auf dem Gerät, ohne Internet.
// Näherungsformeln des Astronomical Almanac: Sonne auf ca. 0,01°, Mond auf ca. 0,3° genau.
// Auf- und Untergang stimmen damit auf etwa eine (Sonne) bzw. wenige Minuten (Mond).

const RAD = Math.PI / 180;
const sin = (d) => Math.sin(d * RAD);
const cos = (d) => Math.cos(d * RAD);
const MIN = 60_000;
export const HOUR = 60 * MIN;

/** Höhe, bei der der obere Rand den Horizont berührt (inkl. Lichtbrechung) */
export const RISE_ALT = -0.833;

/** Tage seit dem 1.1.2000, 12 Uhr UT */
const j2000 = (ts) => ts / 86_400_000 - 10957.5;

/** Ekliptikale Länge/Breite -> Rektaszension/Deklination (Grad) */
function equatorial(lon, lat, n) {
  const e = 23.439 - 0.0000004 * n;
  const x = cos(lat) * cos(lon);
  const y = cos(e) * cos(lat) * sin(lon) - sin(e) * sin(lat);
  const z = sin(e) * cos(lat) * sin(lon) + cos(e) * sin(lat);
  return { ra: Math.atan2(y, x) / RAD, dec: Math.asin(z) / RAD };
}

/** Höhe über dem Horizont (Grad) */
function altitude({ ra, dec }, n, lat, lon) {
  const lst = (18.697374558 + 24.06570982441908 * n) * 15 + lon;
  return Math.asin(sin(lat) * sin(dec) + cos(lat) * cos(dec) * cos(lst - ra)) / RAD;
}

function sunLon(n) {
  const g = 357.528 + 0.9856003 * n;
  return 280.46 + 0.9856474 * n + 1.915 * sin(g) + 0.02 * sin(2 * g);
}

function moonEcl(n) {
  const T = n / 36525;
  return {
    lon: 218.32 + 481267.881 * T + 6.29 * sin(135.0 + 477198.87 * T) - 1.27 * sin(259.3 - 413335.36 * T)
      + 0.66 * sin(235.7 + 890534.22 * T) + 0.21 * sin(269.9 + 954397.74 * T)
      - 0.19 * sin(357.5 + 35999.05 * T) - 0.11 * sin(186.5 + 966404.03 * T),
    lat: 5.13 * sin(93.3 + 483202.02 * T) + 0.28 * sin(228.2 + 960400.89 * T)
      - 0.28 * sin(318.3 + 6003.15 * T) - 0.17 * sin(217.6 - 407332.21 * T),
  };
}

export function sunAlt(ts, pos) {
  const n = j2000(ts);
  return altitude(equatorial(sunLon(n), 0, n), n, pos.lat, pos.lon);
}

export function moonAlt(ts, pos) {
  const n = j2000(ts);
  const m = moonEcl(n);
  const geo = altitude(equatorial(m.lon, m.lat, n), n, pos.lat, pos.lon);
  return geo - 0.95 * cos(geo); // Parallaxe: Wir stehen auf der Erde, nicht in ihrem Mittelpunkt
}

/** Höhe eines festen Punkts am Sternenhimmel */
export const starAlt = (ts, pos, ra, dec) => { const n = j2000(ts); return altitude({ ra, dec }, n, pos.lat, pos.lon); };

/** Sonnenlänge bezogen auf das Jahr 2000: Damit sind die Höhepunkte der Sternschnuppenströme angegeben */
export const sunLon2000 = (ts) => { const n = j2000(ts); return (((sunLon(n) - 3.8246e-5 * n) % 360) + 360) % 360; };

/** Mondphase: p 0 = Neumond, 0.25 = zunehmender Halbmond, 0.5 = Vollmond; lit = beleuchteter Anteil */
export function moonPhase(ts) {
  const n = j2000(ts);
  const m = moonEcl(n);
  const d = (((m.lon - sunLon(n)) % 360) + 360) % 360;
  const p = d / 360;
  const name = p < 0.02 || p > 0.98 ? 'Neumond'
    : p < 0.235 ? 'Zunehmende Sichel'
      : p < 0.265 ? 'Zunehmender Halbmond'
        : p < 0.48 ? 'Zunehmender Mond'
          : p < 0.52 ? 'Vollmond'
            : p < 0.735 ? 'Abnehmender Mond'
              : p < 0.765 ? 'Abnehmender Halbmond' : 'Abnehmende Sichel';
  return { p, lit: (1 - cos(m.lat) * cos(d)) / 2, name };
}

/** Horizontdurchgänge zwischen zwei Zeitpunkten: [{ ts, up }] */
export function crossings(altFn, from, to, pos, alt = RISE_ALT) {
  const out = [];
  const step = 10 * MIN;
  const f = (t) => altFn(t, pos) - alt;
  let a = from, fa = f(a);
  while (a < to) {
    const b = Math.min(a + step, to), fb = f(b);
    if ((fa < 0) !== (fb < 0)) {
      let lo = a, hi = b;
      while (hi - lo > 1000) { const mid = (lo + hi) / 2; if ((f(mid) < 0) === (fa < 0)) lo = mid; else hi = mid; }
      out.push({ ts: Math.round((lo + hi) / 2), up: fa < 0 });
    }
    a = b; fa = fb;
  }
  return out;
}

/**
 * Alles, was die Himmelsanzeige braucht: ob Tag oder Nacht ist, von wann bis wann das Fenster geht
 * (Aufgang–Untergang bzw. Untergang–Aufgang) und wo Sonne oder Mond gerade stehen.
 */
export function skyAt(ts, pos) {
  const alt = sunAlt(ts, pos);
  const day = alt >= RISE_ALT;
  const before = crossings(sunAlt, ts - 26 * HOUR, ts, pos).filter((c) => c.up === day).pop();
  const after = crossings(sunAlt, ts, ts + 26 * HOUR, pos).find((c) => c.up !== day);
  // Polartag/Polarnacht: kein Auf- oder Untergang -> 24-Stunden-Fenster
  const polar = !before || !after;
  const start = polar ? ts - 12 * HOUR : before.ts;
  const end = polar ? ts + 12 * HOUR : after.ts;
  const body = day ? 'sun' : 'moon';
  const altFn = day ? sunAlt : moonAlt;
  const pts = [];
  for (let i = 0; i <= 48; i++) pts.push(altFn(start + ((end - start) * i) / 48, pos));
  const bodyAlt = altFn(ts, pos);
  const out = { ts, day, polar, start, end, t: (ts - start) / (end - start), body, sunAlt: alt, alt: bodyAlt, pts, phase: moonPhase(ts) };
  if (!day) {
    out.moonUp = bodyAlt >= RISE_ALT;
    const next = crossings(moonAlt, ts, ts + 26 * HOUR, pos).find((c) => c.up !== out.moonUp);
    out.moonNext = next ? next.ts : null;
  }
  return out;
}

// ---------- Standort ----------

/** Ungefähre Mitte je Zeitzone, solange kein Standort gewählt ist */
const ZONES = {
  'Europe/Berlin': { lat: 51.1, lon: 10.4, name: 'Mitte Deutschlands' },
  'Europe/Busingen': { lat: 47.7, lon: 8.7, name: 'Büsingen' },
  'Europe/Vienna': { lat: 47.6, lon: 14.1, name: 'Mitte Österreichs' },
  'Europe/Zurich': { lat: 46.8, lon: 8.2, name: 'Mitte der Schweiz' },
};

export const PLACES = {
  berlin: { name: 'Berlin', lat: 52.5, lon: 13.4 },
  bremen: { name: 'Bremen', lat: 53.1, lon: 8.8 },
  dresden: { name: 'Dresden', lat: 51.1, lon: 13.7 },
  erfurt: { name: 'Erfurt', lat: 51.0, lon: 11.0 },
  frankfurt: { name: 'Frankfurt am Main', lat: 50.1, lon: 8.7 },
  freiburg: { name: 'Freiburg', lat: 48.0, lon: 7.8 },
  hamburg: { name: 'Hamburg', lat: 53.6, lon: 10.0 },
  hannover: { name: 'Hannover', lat: 52.4, lon: 9.7 },
  kassel: { name: 'Kassel', lat: 51.3, lon: 9.5 },
  kiel: { name: 'Kiel', lat: 54.3, lon: 10.1 },
  koeln: { name: 'Köln', lat: 50.9, lon: 7.0 },
  leipzig: { name: 'Leipzig', lat: 51.3, lon: 12.4 },
  magdeburg: { name: 'Magdeburg', lat: 52.1, lon: 11.6 },
  muenchen: { name: 'München', lat: 48.1, lon: 11.6 },
  nuernberg: { name: 'Nürnberg', lat: 49.5, lon: 11.1 },
  rostock: { name: 'Rostock', lat: 54.1, lon: 12.1 },
  saarbruecken: { name: 'Saarbrücken', lat: 49.2, lon: 7.0 },
  stuttgart: { name: 'Stuttgart', lat: 48.8, lon: 9.2 },
  bern: { name: 'Bern', lat: 46.9, lon: 7.4 },
  zuerich: { name: 'Zürich', lat: 47.4, lon: 8.5 },
  graz: { name: 'Graz', lat: 47.1, lon: 15.4 },
  salzburg: { name: 'Salzburg', lat: 47.8, lon: 13.0 },
  wien: { name: 'Wien', lat: 48.2, lon: 16.4 },
};

/** Gespeicherter Ort oder eine Schätzung aus der Zeitzone */
export function position(place) {
  if (place && Number.isFinite(place.lat) && Number.isFinite(place.lon)) return place;
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (ZONES[tz]) return ZONES[tz];
  const jan = new Date(new Date().getFullYear(), 0, 1), jul = new Date(new Date().getFullYear(), 6, 1);
  const std = Math.max(jan.getTimezoneOffset(), jul.getTimezoneOffset()); // ohne Sommerzeit
  return { lat: 50, lon: Math.max(-180, Math.min(180, -std / 4)), name: 'Schätzung aus deiner Zeitzone' };
}
