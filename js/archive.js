// Alte Wochenpläne kompakt ablegen. Im Gerätespeicher ist nur begrenzt Platz, und Wochenpläne sind der größte
// Posten: Jeder Block nennt Titel, Symbol und Art aufs Neue. Hier steht jede solche Vorlage nur einmal.
// Das betrifft allein die Ablage auf diesem Gerät. In der App, beim Abgleich und in der Sicherungsdatei sind die
// Pläne unverändert. Ausgepackt kommt Zeichen für Zeichen dasselbe heraus; sonst bleibt die Woche, wie sie ist.

import { addDays, today, weekDates, weekStart } from './time.js';

const VARY = new Set(['id', 'date', 'start', 'end', 'parent', '_u']); // je Block verschieden, alles andere steht in der Vorlage
const LISTS = ['unplaced', 'warnings']; // Hinweise, die sich von Woche zu Woche wiederholen
const SETTINGS = /\{.*\}/; // Einstellungen mitten in der Prüfsumme, über viele Wochen gleich

/** Tabelle, in der jeder Wert nur einmal steht. Gibt die Nummer zurück. */
function table() {
  const items = [], at = new Map();
  return { items, add: (x) => { const k = JSON.stringify(x); if (!at.has(k)) { at.set(k, items.length); items.push(x); } return at.get(k); } };
}

function packPlan(p, ws, tpl, txt) {
  const day = new Map(weekDates(ws).map((d, i) => [d, i])), short = (d) => day.get(d) ?? d;
  const block = (b) => {
    const t = {}, v = [];
    for (const [k, x] of Object.entries(b)) if (x !== undefined) { if (VARY.has(k)) { t[k] = 0; v.push(k === 'date' ? short(x) : x); } else t[k] = x; }
    return [tpl.add(t), ...v];
  };
  const night = ([d, n]) => [short(d), txt.add(Object.keys(n)), ...Object.values(n)];
  const lists = LISTS.filter((k) => Array.isArray(p[k]) && p[k].length);
  const cut = typeof p.hash === 'string' && p.hash.match(SETTINGS);
  return [
    { ...p, blocks: 0, ...(p.nights ? { nights: 0 } : {}), ...(cut ? { hash: 0 } : {}), ...Object.fromEntries(lists.map((k) => [k, 0])) }, p.blocks.map(block),
    p.nights ? Object.entries(p.nights).map(night) : 0, cut ? [p.hash.slice(0, cut.index), txt.add(cut[0]), p.hash.slice(cut.index + cut[0].length)] : 0,
    ...(lists.length ? [Object.fromEntries(lists.map((k) => [k, p[k].map((x) => txt.add(x))]))] : []),
  ];
}

/** Aus der Kurzform wieder Wochenpläne: { [Montag]: Plan }. `failed` wird für jede unlesbare Woche gerufen. */
export function unpack(a, failed = () => {}) {
  const keys = a.tpl.map((t) => Object.keys(t).filter((k) => VARY.has(k))), out = {};
  for (const [ws, [head, blocks, nights, hash, lists = {}]] of Object.entries(a.weeks)) {
    try {
      const days = weekDates(ws), long = (d) => (typeof d === 'number' ? days[d] : d);
      out[ws] = {
        ...head,
        blocks: blocks.map(([t, ...v]) => { const b = { ...a.tpl[t] }; keys[t].forEach((k, i) => { b[k] = k === 'date' ? long(v[i]) : v[i]; }); return b; }),
        ...(nights ? { nights: Object.fromEntries(nights.map(([d, t, ...v]) => [long(d), Object.fromEntries(a.txt[t].map((k, i) => [k, v[i]]))])) } : {}),
        ...Object.fromEntries(Object.entries(lists).map(([k, l]) => [k, l.map((i) => a.txt[i])])),
        ...(hash ? { hash: hash[0] + a.txt[hash[1]] + hash[2] } : {}),
      };
    } catch (e) { delete out[ws]; failed(ws, e); }
  }
  return out;
}

/** Wochen packen und gleich zur Probe wieder auspacken. Gibt { json, plain } zurück; `plain` = Wochen, die so bleiben müssen. */
export function pack(plans) {
  const build = (list) => {
    const tpl = table(), txt = table(), weeks = {};
    for (const [ws, p] of list) weeks[ws] = packPlan(p, ws, tpl, txt);
    return JSON.stringify({ v: 1, tpl: tpl.items, txt: txt.items, weeks });
  };
  const plain = new Set(), fine = [];
  for (const [ws, p] of plans) { try { packPlan(p, ws, table(), table()); fine.push([ws, p]); } catch { plain.add(ws); } }
  let json = build(fine);
  const back = unpack(JSON.parse(json));
  for (const [ws, p] of fine) if (JSON.stringify(back[ws]) !== JSON.stringify(p)) plain.add(ws);
  if (plain.size) json = build(fine.filter(([ws]) => !plain.has(ws)));
  return { json, plain };
}

let last = null; // { plans: Map, json, plain } – alte Wochen ändern sich selten, gepackt wird nur dann neu

/** Alles, was gespeichert wird, als Text. Diese und letzte Woche bleiben ausführlich, ältere kommen in die Kurzform. */
export function encode(state) {
  const from = addDays(weekStart(today()), -7), old = [], plans = {};
  for (const [ws, p] of Object.entries(state.plans)) if (ws < from && p.weekStart === ws && Array.isArray(p.blocks)) old.push([ws, p]); else plans[ws] = p;
  if (!old.length) return JSON.stringify(state);
  if (!last || last.plans.size !== old.length || old.some(([ws, p]) => last.plans.get(ws) !== p)) last = { plans: new Map(old), ...pack(old) };
  for (const [ws, p] of old) if (last.plain.has(ws)) plans[ws] = p;
  return `${JSON.stringify({ ...state, plans }).slice(0, -1)},"archive":${last.json}}`;
}

/** Gegenstück zu encode. Versteht auch Daten ohne Kurzform (bis v1.44). */
export function decode(raw, failed) {
  const { archive, ...s } = JSON.parse(raw);
  if (!archive) return s;
  const old = unpack(archive, failed), plans = { ...old };
  // Steht eine Woche doppelt da (eine ältere App-Version hat dazwischen gespeichert), gilt der neuere Stand
  for (const [ws, p] of Object.entries(s.plans || {})) if (!old[ws] || (p._u || 0) >= (old[ws]._u || 0)) plans[ws] = p;
  const kept = Object.entries(old).filter(([ws, p]) => plans[ws] === p);
  if (!last && kept.length === Object.keys(archive.weeks).length) last = { plans: new Map(kept), json: JSON.stringify(archive), plain: new Set() };
  return { ...s, plans };
}
