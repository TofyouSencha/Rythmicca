// Rückblick: Woche / Monat. Ohne Druck – Wochenziele statt Streaks, freundliche Sprache.
import { esc, icon, segmented, cols } from '../ui.js';
import { feelBar, strengthRow, SHIFT_LABEL, ABSENT_EMOJI, isAbsent } from './common.js';
import { fmt, fmtAxis, fmtDay, fmtRange, isoWeek, weekdayIdx, weekStart, addDays, today, WEEKDAYS, MONTHS, parseIso, iso, toMin, diffDays, DAY } from '../time.js';
import { list, get, getState } from '../store.js';
import { getPlan, dayType, restOn, strengths, FEELINGS, MOODS } from '../logic.js';
import { spread, goalOf } from '../planner.js';

let mode = 'week';
let anchor = today();

function range() {
  if (mode === 'week') {
    const s = weekStart(anchor);
    return { start: s, end: addDays(s, 6), label: `KW ${isoWeek(s)} · ${fmtRange(s)}` };
  }
  const d = parseIso(anchor);
  const s = iso(new Date(d.getFullYear(), d.getMonth(), 1));
  const e = iso(new Date(d.getFullYear(), d.getMonth() + 1, 0));
  return { start: s, end: e, label: `${MONTHS[d.getMonth()]} ${d.getFullYear()}` };
}

function datesIn(r) {
  const out = [];
  for (let d = r.start; d <= r.end; d = addDays(d, 1)) out.push(d);
  return out;
}

function planBlocksIn(r) {
  const out = [];
  for (let w = weekStart(r.start); w <= r.end; w = addDays(w, 7)) {
    const p = getPlan(w);
    if (p) out.push(...p.blocks.filter((b) => b.date >= r.start && b.date <= r.end));
  }
  return out;
}

function nightsIn(r) {
  const out = {};
  for (let w = weekStart(addDays(r.start, -1)); w <= r.end; w = addDays(w, 7)) Object.assign(out, getPlan(w)?.nights || {});
  return out;
}

const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const fmtAvg = (v) => (v == null ? '–' : v.toFixed(1).replace('.', ','));

/** Bett-Zeit für Statistik: nach Mitternacht als > 24 h zählen */
const bedMin = (hhmm) => { let m = toMin(hhmm); if (m < 12 * 60) m += DAY; return m; };

function compute() {
  const r = range();
  const dates = datesIn(r);
  const upto = dates.filter((d) => d <= today());
  const days = Object.fromEntries(dates.map((d) => [d, get('days', d) || {}]));
  const blocks = planBlocksIn(r);
  const checks = list('checks').filter((c) => c.date >= r.start && c.date <= r.end);
  const nights = nightsIn(r);
  // Krank oder Urlaub: Was an Ruhetagen geplant war, zählt nicht als verpasst
  const away = { vacation: 0, sick: 0 };
  for (const d of dates) { const t = get('shifts', d)?.type; if (isAbsent(t)) away[t]++; }
  const resting = new Set(dates.filter((d) => restOn(d)?.routine));

  // Gewohnheiten
  const routines = Object.values(getState().routines);
  const rStats = routines.map((rt) => {
    const cs = checks.filter((c) => c.kind === 'routine' && c.refId === rt.id);
    const done = cs.filter((c) => c.done);
    const doneDays = new Set(done.map((c) => c.date));
    const planned = blocks.filter((b) => b.kind === 'routine' && b.refId === rt.id && (!resting.has(b.date) || doneDays.has(b.date)));
    const fe = { good: 0, ok: 0, bad: 0 };
    done.forEach((c) => c.feeling && fe[c.feeling]++);
    const byType = {};
    done.filter((c) => c.feeling).forEach((c) => {
      const t = dayType(c.date);
      (byType[t] ||= []).push(FEELINGS[c.feeling].val);
    });
    return {
      rt, planned: planned.length, done: done.length, skipped: cs.filter((c) => c.skipped && !resting.has(c.date)).length,
      fe, feN: fe.good + fe.ok + fe.bad, byType, doneDates: doneDays,
      plannedDates: new Set(planned.map((b) => b.date)), mini: done.filter((c) => c.mini).length,
    };
  }).filter((x) => x.planned || x.done || (!x.rt.deleted && x.rt.active));

  // Stimmung
  const moods = upto.map((d) => days[d].mood).filter(Boolean);
  const energies = upto.map((d) => days[d].energy).filter(Boolean);

  // Schlaf: geplant = nights[d].bed, tatsächlich = bedActual am Folgetag
  const sleepRows = dates.map((d) => ({
    d, planned: nights[d]?.bed ?? null,
    actual: get('days', addDays(d, 1))?.bedActual ? bedMin(get('days', addDays(d, 1)).bedActual) : null,
    quality: get('days', addDays(d, 1))?.sleep || null,
  }));
  const actualBeds = sleepRows.map((x) => x.actual).filter((x) => x != null);
  const plannedBeds = sleepRows.filter((x) => x.d <= today()).map((x) => x.planned).filter((x) => x != null);
  const consistency = actualBeds.length >= 3 ? { v: spread(actualBeds), src: 'tatsächlich' } : plannedBeds.length >= 2 ? { v: spread(plannedBeds), src: 'geplant' } : null;

  // Aufgaben
  const tasksDone = list('tasks').filter((t) => t.done && t.doneAt && today(t.doneAt) >= r.start && today(t.doneAt) <= r.end);

  // Stimmung nach Schichtart
  const moodByType = {};
  upto.forEach((d) => { if (days[d].mood && get('shifts', d)?.type !== 'sick') (moodByType[dayType(d)] ||= []).push(days[d].mood); });

  return { r, dates, upto, days, rStats, moods, energies, sleepRows, consistency, tasksDone, moodByType, nights, away, resting, strong: strengths(r.end < today() ? r.end : today()) };
}

// ---------- Diagramme ----------

/** Welche x-Positionen beschriftet werden (letzte nur, wenn sie nicht mit der vorigen kollidiert) */
function labelAt(i, n, step) {
  if (i % step === 0) return true;
  return i === n - 1 && (n - 1) % step >= Math.ceil(step * 0.7);
}

/** Diagrammbreite = echte Pixelbreite, damit Schrift auf dem Handy lesbar bleibt */
function chartW() {
  const v = document.getElementById('view');
  const cs = v && getComputedStyle(v);
  const inner = v ? v.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) : 680;
  const n = matchMedia('(min-width: 1560px)').matches ? 3 : matchMedia('(min-width: 1100px)').matches ? 2 : 1; // wie .cols in app.css
  return Math.round(Math.min(900, Math.max(280, (inner - (n - 1) * 18) / n - 38)));
}

function lineChart(dates, days) {
  const W = chartW(), H = 190, padL = 30, padR = 66, padT = 14, padB = 26;
  const x = (i) => padL + (dates.length === 1 ? 0 : (i * (W - padL - padR)) / (dates.length - 1));
  const y = (v) => padT + ((5 - v) * (H - padT - padB)) / 4;
  const series = [
    { key: 'mood', name: 'Stimmung', cls: 's-mood', shape: 'circle' },
    { key: 'energy', name: 'Energie', cls: 's-energy', shape: 'square' },
  ];
  const grid = [1, 2, 3, 4, 5].map((v) => `<line class="grid" x1="${padL}" x2="${W - padR}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${padL - 10}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('');
  const step = dates.length > 10 ? Math.ceil(dates.length / (W < 420 ? 5 : 8)) : 1;
  const xl = dates.map((d, i) => labelAt(i, dates.length, step)
    ? `<text class="axis" x="${x(i)}" y="${H - 6}" text-anchor="middle">${dates.length <= 7 ? WEEKDAYS[i] : parseIso(d).getDate() + '.'}</text>` : '').join('');
  const paths = series.map((s) => {
    let dstr = '', pen = false, last = null;
    const pts = [];
    dates.forEach((d, i) => {
      const v = days[d]?.[s.key];
      if (!v) { pen = false; return; }
      dstr += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true; last = { i, v };
      const lbl = `${parseIso(d).getDate()}. – ${s.name}: ${v} von 5`;
      pts.push(s.shape === 'circle'
        ? `<circle class="pt ${s.cls}" cx="${x(i)}" cy="${y(v)}" r="4.5"><title>${lbl}</title></circle>`
        : `<rect class="pt ${s.cls}" x="${x(i) - 4}" y="${y(v) - 4}" width="8" height="8" rx="1.5"><title>${lbl}</title></rect>`);
    });
    const end = last ? `<text class="dlabel" x="${x(last.i) + 10}" y="${y(last.v) + (s.key === 'mood' ? -4 : 12)}">${s.name}</text>` : '';
    return `<path class="ln ${s.cls}" d="${dstr}"/>${pts.join('')}${end}`;
  }).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Stimmung und Energie pro Tag, Skala 1 bis 5">${grid}${xl}${paths}</svg>`;
}

function heatmap(r, days) {
  const first = r.start;
  const offset = weekdayIdx(first);
  const n = diffDays(r.start, r.end) + 1;
  const cells = [];
  for (let i = 0; i < offset; i++) cells.push('<span class="hm-cell empty"></span>');
  for (let i = 0; i < n; i++) {
    const d = addDays(first, i);
    const m = days[d]?.mood;
    cells.push(`<span class="hm-cell ${m ? 'm' + m : ''} ${d === today() ? 'today' : ''}" title="${parseIso(d).getDate()}. ${m ? `Stimmung ${m} von 5 ${MOODS[m - 1]}` : 'kein Eintrag'}">${parseIso(d).getDate()}</span>`);
  }
  return `<div class="heatmap"><div class="hm-head">${WEEKDAYS.map((w) => `<span>${w}</span>`).join('')}</div><div class="hm-grid">${cells.join('')}</div>
    <div class="hm-legend"><span class="small muted">Stimmung</span>${[1, 2, 3, 4, 5].map((v) => `<span class="hm-cell m${v}">${MOODS[v - 1]}</span>`).join('')}</div></div>`;
}

function sleepChart(rows, target) {
  const vals = rows.flatMap((x) => [x.planned, x.actual]).filter((v) => v != null);
  if (!vals.length) return '<p class="muted small">Noch keine Schlafdaten.</p>';
  const lo = Math.floor((Math.min(...vals, target) - 30) / 60) * 60;
  const hi = Math.ceil((Math.max(...vals, target) + 30) / 60) * 60;
  const W = chartW(), H = 170, padL = 46, padR = 12, padT = 10, padB = 26;
  const x = (i) => padL + (rows.length === 1 ? 0 : (i * (W - padL - padR)) / (rows.length - 1));
  const y = (m) => padT + ((m - lo) * (H - padT - padB)) / (hi - lo);
  let g = '';
  for (let m = lo; m <= hi; m += 60) g += `<line class="grid" x1="${padL}" x2="${W - padR}" y1="${y(m)}" y2="${y(m)}"/><text class="axis" x="${padL - 8}" y="${y(m) + 4}" text-anchor="end">${fmtAxis(m)}</text>`;
  g += `<line class="target" x1="${padL}" x2="${W - padR}" y1="${y(target)}" y2="${y(target)}"><title>Ziel ${fmt(target)}</title></line>`;
  const step = rows.length > 10 ? Math.ceil(rows.length / (W < 420 ? 5 : 8)) : 1;
  rows.forEach((row, i) => {
    if (labelAt(i, rows.length, step)) g += `<text class="axis" x="${x(i)}" y="${H - 6}" text-anchor="middle">${rows.length <= 7 ? WEEKDAYS[i] : parseIso(row.d).getDate() + '.'}</text>`;
    if (row.planned != null) g += `<circle class="pt planned" cx="${x(i)}" cy="${y(row.planned)}" r="5"><title>${parseIso(row.d).getDate()}. – geplant ${fmt(row.planned)}</title></circle>`;
    if (row.actual != null) g += `<circle class="pt actual" cx="${x(i)}" cy="${y(row.actual)}" r="4.5"><title>${parseIso(row.d).getDate()}. – tatsächlich ${fmt(row.actual)}</title></circle>`;
  });
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Schlafenszeiten: geplant und tatsächlich">${g}</svg>
    <div class="legend"><span><i class="lg planned"></i>geplant</span><span><i class="lg actual"></i>tatsächlich</span><span><i class="lg target"></i>Ziel ${fmt(target)}</span></div>`;
}

// ---------- Erkenntnisse ----------

const TYPE_LABEL = { early: 'Frühschicht', late: 'Spätschicht', off: 'freien Tagen' };
const TYPE_PREP = { early: 'vor/an Frühschicht-Tagen', late: 'an Spätschicht-Tagen', off: 'an freien Tagen' };

function insights(S) {
  const good = [], hard = [], patterns = [];
  const totalPlanned = S.rStats.reduce((a, x) => a + x.planned, 0);
  const totalDone = S.rStats.reduce((a, x) => a + x.done, 0);
  if (totalDone) good.push(`Du hast ${totalDone} ${totalDone === 1 ? 'Gewohnheit' : 'Gewohnheiten'} umgesetzt${totalPlanned ? ` (geplant waren ${totalPlanned})` : ''}. Jede einzelne zählt.`);
  for (const x of S.rStats) {
    const n = x.rt.name;
    if (x.feN >= 2 && x.fe.good / x.feN >= 0.6) good.push(`${x.rt.emoji} ${n} hat sich meistens gut angefühlt (${x.fe.good} von ${x.feN}).`);
    if (x.mini) good.push(`${x.rt.emoji} ${x.mini}× die Mini-Version von ${n} gemacht – genau dafür ist sie da.`);
    if (x.feN >= 2 && x.fe.bad / x.feN >= 0.4) hard.push(`${x.rt.emoji} ${n} fühlte sich öfter nicht so gut an. Vielleicht hilft eine andere Tageszeit oder eine kürzere Version?`);
    if (x.skipped >= 2 && x.skipped >= x.done) hard.push(`${x.rt.emoji} ${n} ist ${x.skipped}× ausgefallen. Ist ${x.rt.perWeek}× pro Woche gerade realistisch? Weniger ist völlig in Ordnung.`);
    // Muster nach Schichtart
    const types = Object.entries(x.byType).filter(([, v]) => v.length >= 2).map(([t, v]) => [t, avg(v)]);
    if (types.length >= 2) {
      types.sort((a, b) => b[1] - a[1]);
      const [bt, bv] = types[0], [wt, wv] = types[types.length - 1];
      if (bv - wv >= 0.6) patterns.push(`${x.rt.emoji} ${n} fühlt sich ${TYPE_PREP[bt]} besser an als ${TYPE_PREP[wt]}. Der Planer berücksichtigt das künftig.`);
    }
    // Stimmung an Tagen mit / ohne
    const withM = S.upto.filter((d) => x.doneDates.has(d) && S.days[d].mood).map((d) => S.days[d].mood);
    const withoutM = S.upto.filter((d) => !x.doneDates.has(d) && S.days[d].mood).map((d) => S.days[d].mood);
    if (withM.length >= 2 && withoutM.length >= 2) {
      const diff = avg(withM) - avg(withoutM);
      if (diff >= 0.5) patterns.push(`An Tagen mit ${n} war deine Stimmung im Schnitt ${fmtAvg(diff)} Punkte besser.`);
    }
  }
  const mt = Object.entries(S.moodByType).filter(([, v]) => v.length >= 2).map(([t, v]) => [t, avg(v)]).sort((a, b) => b[1] - a[1]);
  if (mt.length >= 2 && mt[0][1] - mt[mt.length - 1][1] >= 0.6) {
    patterns.push(`Deine Stimmung war an ${TYPE_LABEL[mt[0][0]]} am besten (Ø ${fmtAvg(mt[0][1])}) und an ${TYPE_LABEL[mt[mt.length - 1][0]]} am niedrigsten (Ø ${fmtAvg(mt[mt.length - 1][1])}).`);
  }
  if (S.consistency && S.consistency.src === 'tatsächlich') {
    if (S.consistency.v <= 30) good.push(`Deine Schlafenszeit war sehr konstant (± ${S.consistency.v} Min). Dein Körper dankt es dir.`);
    else if (S.consistency.v >= 60) hard.push(`Deine Schlafenszeiten schwankten um ± ${S.consistency.v} Min – im Schichtdienst normal. Das Abschalten vorher hilft beim Ausgleichen.`);
  }
  const shortN = S.sleepRows.filter((x) => (S.nights[x.d]?.shortBy || 0) > 0).length;
  if (shortN) hard.push(`${shortN} ${shortN === 1 ? 'Nacht war' : 'Nächte waren'} durch Schichtwechsel kürzer als geplant – plan an den Tagen danach etwas Ruhe ein.`);
  if (S.away.sick) hard.push(`Du warst ${S.away.sick} ${S.away.sick === 1 ? 'Tag' : 'Tage'} krank. Diese Tage zählen nicht zu deinen Wochenzielen.`);
  if (S.away.vacation) good.push(`${S.away.vacation} ${S.away.vacation === 1 ? 'Urlaubstag' : 'Urlaubstage'} ${ABSENT_EMOJI.vacation} – hoffentlich mit viel Erholung.`);
  const imp = S.tasksDone.filter((t) => t.important).length;
  if (S.tasksDone.length) good.push(`${S.tasksDone.length} ${S.tasksDone.length === 1 ? 'Aufgabe' : 'Aufgaben'} erledigt${imp ? `, davon ${imp} wichtige` : ''}.`);
  const best = S.upto.filter((d) => S.days[d].mood >= 4);
  if (best.length && mode === 'week') good.push(`Gute Tage: ${best.map((d) => WEEKDAYS[weekdayIdx(d)]).join(', ')}.`);
  return { good, hard, patterns };
}

// ---------- Ansicht ----------

export function render() {
  const S = compute();
  const target = bedMin(getState().settings.bedtime);
  const I = insights(S);
  const moodAvg = avg(S.moods);
  const sport = S.rStats.find((x) => /sport/i.test(x.rt.name));
  const notes = S.dates.map((d) => ({ d, n: S.days[d].note })).filter((x) => x.n);
  const routineNotes = list('checks').filter((c) => c.note && c.date >= S.r.start && c.date <= S.r.end);

  return `
    <header class="page-head row between wrap">
      <div><p class="eyebrow">Rückblick</p><h1>${esc(S.r.label)}</h1></div>
      <div class="row gap-s">
        ${segmented('mode', { week: 'Woche', month: 'Monat' }, mode, 'mode')}
        <button class="icon-btn" data-act="prev" aria-label="Zurück">${icon('left')}</button>
        <button class="icon-btn" data-act="next" aria-label="Weiter">${icon('right')}</button>
      </div>
    </header>

    <section class="tiles">
      <div class="tile"><span class="t-lbl">Ø Stimmung</span><span class="t-val">${moodAvg ? MOODS[Math.round(moodAvg) - 1] + ' ' + fmtAvg(moodAvg) : '–'}</span><span class="t-sub">${S.moods.length} ${S.moods.length === 1 ? 'Eintrag' : 'Einträge'}</span></div>
      <div class="tile"><span class="t-lbl">${sport ? esc(sport.rt.emoji + ' ' + sport.rt.name) : 'Gewohnheiten'}</span><span class="t-val">${sport ? sport.done + '×' : S.rStats.reduce((a, x) => a + x.done, 0) + '×'}</span><span class="t-sub">${sport && sport.planned ? `von ${sport.planned} geplant` : 'umgesetzt'}</span></div>
      <div class="tile"><span class="t-lbl">Schlafenszeit</span><span class="t-val">${S.consistency ? '± ' + S.consistency.v + ' Min' : '–'}</span><span class="t-sub">${S.consistency ? `Schwankung (${S.consistency.src})` : 'noch zu wenig Daten'}</span></div>
      <div class="tile"><span class="t-lbl">Aufgaben</span><span class="t-val">${S.tasksDone.length}</span><span class="t-sub">erledigt</span></div>
    </section>

    ${cols('review', { a: `
    ${(I.good.length || I.hard.length || I.patterns.length) ? `
    <section class="card insights">
      ${I.good.length ? `<h2>🌿 Was gut lief</h2><ul>${I.good.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
      ${I.hard.length ? `<h2>🌧 Was sich schwer angefühlt hat</h2><ul>${I.hard.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
      ${I.patterns.length ? `<h2>🔍 Muster</h2><ul>${I.patterns.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
    </section>` : `
    <section class="card soft"><p class="muted">Sobald du ein paar Tage Feedback gegeben hast, findest du hier, was dir guttut. Kein Druck – ein Tipp pro Tag reicht.</p></section>`}

    <section class="card">
      <div class="card-head"><h2>Stimmung & Energie</h2><span class="muted small">Skala 1–5</span></div>
      ${mode === 'month' ? heatmap(S.r, S.days) : ''}
      ${S.moods.length || S.energies.length ? lineChart(S.dates, S.days) + `
        <div class="legend"><span><i class="lg s-mood round"></i>Stimmung</span><span><i class="lg s-energy"></i>Energie</span></div>
        <details class="table-view" data-keep="tabelle"><summary>Als Tabelle</summary>
          <table><thead><tr><th>Tag</th><th>Stimmung</th><th>Energie</th><th>Schlaf</th></tr></thead><tbody>
          ${S.dates.filter((d) => S.days[d].mood || S.days[d].energy).map((d) => `<tr><td>${fmtDay(d)}</td><td>${S.days[d].mood || '–'}</td><td>${S.days[d].energy || '–'}</td><td>${S.days[d].sleep || '–'}</td></tr>`).join('')}
          </tbody></table></details>` : '<p class="muted small">Noch keine Einträge. Den Abend-Check-in findest du unter „Heute“.</p>'}
    </section>`, b: `
    <section class="card">
      <div class="card-head"><h2>Gewohnheiten</h2><span class="muted small">umgesetzt / geplant</span></div>
      <div class="r-rows">
        ${S.rStats.map((x) => `
          <div class="r-row">
            <div class="r-name"><span>${esc(x.rt.emoji)}</span> ${esc(x.rt.name)}</div>
            <div class="r-count"><b>${x.done}×</b> ${x.planned ? `von ${x.planned}` : mode === 'week' ? `· Ziel ${goalOf(x.rt, S.resting.size)}×` : ''}</div>
            ${mode === 'week' ? `<div class="r-dots">${S.dates.map((d, i) => `<span class="rd ${x.doneDates.has(d) ? 'on c-' + x.rt.color : x.plannedDates.has(d) ? 'planned' : S.resting.has(d) ? 'rest' : ''}" title="${WEEKDAYS[i]}${x.doneDates.has(d) ? ': erledigt' : x.plannedDates.has(d) ? ': geplant' : S.resting.has(d) ? `: ${SHIFT_LABEL[get('shifts', d).type]}, ruht` : ''}">${WEEKDAYS[i][0]}</span>`).join('')}</div>` : ''}
            <div class="r-feel">${feelBar(x.fe) || '<span class="muted small">kein Feedback</span>'}</div>
          </div>`).join('')}
      </div>
      <div class="legend"><span><i class="lg fb-good"></i>😊 gut</span><span><i class="lg fb-ok"></i>😐 okay</span><span><i class="lg fb-bad"></i>😕 nicht so</span></div>
    </section>

    ${S.rStats.some((x) => S.strong[x.rt.id]) ? `
    <section class="card">
      <div class="card-head"><h2>Wie fest sie sitzen</h2><span class="muted small">Verlauf über 12 Wochen</span></div>
      <div class="s-rows">
        ${S.rStats.filter((x) => S.strong[x.rt.id]).sort((a, b) => S.strong[b.rt.id].value - S.strong[a.rt.id].value).map((x) => `
          <div class="s-row c-${x.rt.color}">
            <div class="r-name"><span>${esc(x.rt.emoji)}</span> ${esc(x.rt.name)}</div>
            ${strengthRow(S.strong[x.rt.id], { name: x.rt.name })}
          </div>`).join('')}
      </div>
      <p class="muted small">Die Stärke wächst und sinkt langsam. Einzelne verpasste Tage fallen kaum ins Gewicht, Krankheitstage gar nicht.</p>
    </section>` : ''}`, c: `
    <section class="card">
      <div class="card-head"><h2>Schlafenszeiten</h2></div>
      ${sleepChart(S.sleepRows, target)}
    </section>

    ${notes.length || routineNotes.length ? `
    <section class="card">
      <div class="card-head"><h2>Deine Notizen</h2></div>
      <ul class="notes">
        ${notes.map((x) => `<li><span class="muted small">${fmtDay(x.d)}</span> ${esc(x.n)}</li>`).join('')}
        ${routineNotes.map((c) => `<li><span class="muted small">${fmtDay(c.date)} · ${esc(c.title || '')}</span> ${esc(c.note)}</li>`).join('')}
      </ul>
    </section>` : ''}` })}`;
}

/** Wochen- bzw. monatsweise blättern */
function move(n) {
  const d = parseIso(anchor);
  anchor = mode === 'week' ? addDays(anchor, 7 * n) : iso(new Date(d.getFullYear(), d.getMonth() + n, 1));
}

export const handlers = {
  click: {
    mode: (el) => { mode = el.dataset.val; },
    prev: () => move(-1),
    next: () => move(1),
  },
};
