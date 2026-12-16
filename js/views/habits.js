import { esc, icon, openSheet, pick, segmented, confirmSheet, toast, gcalSwatches } from '../ui.js';
import { APP_TO_GCAL, DEFAULT_SHOWER, GCAL_COLORS } from '../settings-defaults.js';
import { fmt, fmtDur, fmtRange, fmtDateShort, WEEKDAYS, MONTHS, uid, today, weekStart, addDays, parseIso, weekdayIdx } from '../time.js';
import { list, put, remove, get, twinOf } from '../store.js';
import { PLACEMENTS, FALLBACKS, EVERY, COLORS, FEELINGS, unplan, strengths, replanAll, joinHabits, habitToEvent } from '../logic.js';
import { fixedActive, fixedOn } from '../planner.js';
import { timeInput } from '../timefield.js';
import { feelBar, strengthRow } from './common.js';

/** Farbe, mit der die Gewohnheit im Google Kalender steht */
const calHex = (r) => GCAL_COLORS[r.gcalColor || APP_TO_GCAL[r.color] || '2']?.hex || '#33B679';

const REPEAT = { 0: 'Nur ausgewählte Tage', ...EVERY };

/** Nächster Termin einer festen Gewohnheit (ISO-Datum oder null) */
function nextDate(r) {
  const t = today();
  for (let i = 0; i < 200; i++) { const d = addDays(t, i); if (fixedOn(r, d)) return d; }
  return null;
}

/** In wie vielen Wochen ist eine feste Gewohnheit wieder dran? (0 = diese Woche) */
function nextActive(r) {
  const ws = weekStart(today());
  for (let k = 0; k < 8; k++) if (fixedActive(r, addDays(ws, 7 * k))) return k;
  return 0;
}

function daysText(days) {
  return !days?.length || days.length === 7 ? 'Täglich' : [...days].sort().map((i) => WEEKDAYS[i]).join(', ');
}

function summary(r) {
  if (r.placement === 'fixed') {
    const n = Number(r.every ?? 1);
    const nd = nextDate(r);
    const head = n >= 1 ? `${daysText(r.days)} um ${r.time ? fmt(r.time) : '–'} · ${fmtDur(r.minDur)} · ${EVERY[n] || `Alle ${n} Wochen`}`
      : `Ausgewählte Tage um ${r.time ? fmt(r.time) : '–'} · ${fmtDur(r.minDur)}`;
    return `${head} · ${nd ? `nächster: ${fmtDateShort(nd)}` : 'keine weiteren Termine'}`;
  }
  const dur = r.minDur === r.maxDur ? fmtDur(r.minDur) : `${fmtDur(r.minDur)}–${fmtDur(r.maxDur)}`;
  const freq = r.perWeek >= 7 ? 'täglich' : `${r.perWeek}× pro Woche`;
  const fb = r.fallback && r.fallback !== 'none' && r.fallback !== r.placement && !['flex', 'bedtime'].includes(r.placement)
    ? ` (sonst ${{ afterWork: 'direkt nach der Arbeit', evening: 'abends', lateEvening: 'spät abends' }[r.fallback] || ''})` : '';
  return `${freq} · ${dur} · ${PLACEMENTS[r.placement] || ''}${fb}`;
}

function feedback(id) {
  const n = { good: 0, ok: 0, bad: 0 };
  for (const c of list('checks')) if (c.kind === 'routine' && c.refId === id && c.feeling) n[c.feeling]++;
  const all = n.good + n.ok + n.bad;
  return all ? `${feelBar(n)}<span class="small muted">${FEELINGS.good.emoji} ${Math.round((n.good / all) * 100)} %</span>`
    : '<span class="muted small">Noch kein Feedback</span>';
}

/** Zwei Gewohnheiten mit demselben Namen: nachfragen, außer sie sind ausdrücklich so gewollt */
function twinCards(rs) {
  const seen = new Set();
  return rs.map((r) => {
    const o = !r.twin && !seen.has(r.id) && rs.find((x) => x.id !== r.id && !x.twin && twinOf(r.name, r.id)?.id === x.id);
    if (!o) return '';
    seen.add(r.id); seen.add(o.id);
    const [keep, gone] = [r, o].sort((a, b) => !!b.active - !!a.active || (b._u || 0) - (a._u || 0));
    return `<section class="card twin">
      <p><strong>„${esc(r.name)}“ steht zweimal in der Liste.</strong></p>
      <p class="muted small">Zusammengeführt gilt: ${esc(summary(keep))}. Haken und Feedback von beiden bleiben erhalten.</p>
      <div class="row gap wrap">
        <button class="btn primary small" data-act="join" data-id="${keep.id}" data-val="${gone.id}">Zusammenführen</button>
        <button class="btn ghost small" data-act="keepTwins" data-id="${keep.id}" data-val="${gone.id}">Beide behalten</button>
      </div>
    </section>`;
  }).join('');
}

export function render() {
  const rs = list('routines').sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const strong = strengths();
  return `
    <header class="page-head row between">
      <div><p class="eyebrow">Was dir guttut</p><h1>Gewohnheiten</h1></div>
      <button class="btn primary" data-act="new">${icon('plus', 16)} Neu</button>
    </header>
    <p class="muted intro">Wochenziele statt Streaks: Jede Gewohnheit wächst langsam wie eine Pflanze. Ein verpasster Tag macht ihr kaum etwas aus, und bei Krankheit ruht sie. Der Verlauf zeigt die letzten 12 Wochen.</p>
    ${twinCards(rs)}
    <div class="habit-list">
      ${rs.map((r) => `
        <button class="card habit c-${r.color} ${r.active ? '' : 'inactive'}" data-act="edit" data-id="${r.id}" style="--acc:${calHex(r)}">
          <span class="h-emoji">${esc(r.emoji)}</span>
          <span class="h-main">
            <span class="h-name">${esc(r.name)} ${r.active ? '' : '<span class="tag">pausiert</span>'}</span>
            <span class="h-sum">${esc(summary(r))}</span>
            <span class="h-feel">${feedback(r.id)}</span>
          </span>
          ${icon('right', 18)}
          ${strengthRow(strong[r.id], { name: r.name })}
        </button>`).join('') || '<p class="muted">Noch keine Gewohnheiten.</p>'}
    </div>`;
}

function editor(r) {
  const isNew = !r;
  r = r || { id: uid(), name: '', emoji: '✨', color: 'sage', minDur: 30, maxDur: 30, perWeek: 3, placement: 'flex', days: [], mini: null, active: true, order: list('routines').length };
  const st = { placement: r.placement, color: r.color, days: [...(r.days || [])], gcal: r.gcalColor || null, fallback: r.fallback || 'none',
    every: r.placement === 'fixed' ? Number(r.every ?? 1) : 0, offset: r.placement === 'fixed' && Number(r.every ?? 1) >= 1 ? nextActive(r) : 0,
    dates: [...(r.dates || [])], skip: [...(r.skip || [])] };
  const wasFixed = r.placement === 'fixed';
  const fbHidden = (pl) => pl === 'flex' || pl === 'bedtime' || pl === 'fixed';
  const isFixed = () => st.placement === 'fixed';
  const thisWeek = weekStart(today());
  const OFFSETS = ['Diese Woche', 'Nächste Woche', 'In 2 Wochen', 'In 3 Wochen'];
  st.month = ((wasFixed && nextDate(r)) || today()).slice(0, 8) + '01';
  const anchorOf = () => (st.every > 1 ? addDays(thisWeek, 7 * Math.min(st.offset, st.every - 1)) : null);
  const pattern = () => ({ every: st.every, days: st.days, anchor: anchorOf(), dates: [], skip: [] });
  const current = () => ({ ...pattern(), dates: st.dates, skip: st.skip });
  const calHtml = () => {
    const first = st.month;
    const m = parseIso(first);
    const nDays = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
    const t = today();
    const cur = current(), base = pattern();
    let count = 0;
    const cells = [];
    for (let i = 0; i < weekdayIdx(first); i++) cells.push('<span></span>');
    for (let i = 0; i < nDays; i++) {
      const d = addDays(first, i);
      const on = fixedOn(cur, d);
      if (on) count++;
      const skipped = !on && fixedOn(base, d);
      cells.push(`<button type="button" class="mday ${on ? 'on' : ''} ${skipped ? 'skip' : ''} ${d < t ? 'past' : ''} ${d === t ? 'today' : ''}"
        data-act="mday" data-d="${d}" aria-pressed="${on}" aria-label="${fmtDateShort(d)}${on ? ' – Termin' : skipped ? ' – ausgelassen' : ''}">${i + 1}</button>`);
    }
    const ex = st.dates.length + st.skip.length;
    return `<div class="mcal" style="--mc: var(--c-${st.color})">
      <div class="mcal-head">
        <button type="button" class="icon-btn" data-act="mnav" data-dir="-1" aria-label="Voriger Monat">${icon('left', 18)}</button>
        <b>${MONTHS[m.getMonth()]} ${m.getFullYear()}</b>
        <button type="button" class="icon-btn" data-act="mnav" data-dir="1" aria-label="Nächster Monat">${icon('right', 18)}</button>
      </div>
      <div class="mcal-grid">${WEEKDAYS.map((w) => `<span class="mcal-wd">${w}</span>`).join('')}${cells.join('')}</div>
      <p class="muted small">${count} ${count === 1 ? 'Termin' : 'Termine'} im ${MONTHS[m.getMonth()]}. Tippe Tage an, um einen Termin hinzuzufügen oder einen einzelnen auszulassen${st.every >= 1 ? ' (gestrichelt = ausgelassen)' : ''}.</p>
      ${ex ? `<button type="button" class="btn ghost small-btn" data-act="mreset">Einzeln angeklickte Tage zurücksetzen (${ex})</button>` : ''}
    </div>`;
  };
  const refreshCal = (dlg) => { const w = dlg.querySelector('.mcal-wrap'); if (w && isFixed()) w.innerHTML = calHtml(); };
  const daysHidden = () => isFixed() && st.every === 0;
  const anchorSeg = () => segmented('offset', Object.fromEntries(OFFSETS.slice(0, st.every).map((l, i) => [i, l])), String(Math.min(st.offset, st.every - 1)), 'off');
  const anchorHint = () => {
    const first = addDays(thisWeek, 7 * Math.min(st.offset, st.every - 1));
    return 'Dran: ' + [0, 1, 2].map((i) => fmtRange(addDays(first, 7 * st.every * i))).join(' · ') + ' …';
  };
  const daysLabel = () => (isFixed() ? 'An welchen Wochentagen? (keine Auswahl = jeden Tag)' : 'Wunschtage (optional)');
  const shower = { ...DEFAULT_SHOWER, ...(r.shower || {}) };
  const gcalVal = () => st.gcal || APP_TO_GCAL[st.color] || '2';
  const body = () => `
    <form data-act="save" class="stack">
      <div class="row gap">
        <label class="field emoji-field"><span>Symbol</span><input name="emoji" value="${esc(r.emoji)}" maxlength="4"></label>
        <label class="field grow"><span>Name</span><input name="name" value="${esc(r.name)}" required placeholder="z. B. Spazieren" data-act="name" ${isNew ? 'autofocus' : ''}></label>
      </div>
      <p class="hint warn twin-hint" role="status" hidden></p>
      <div class="row gap flex-only" ${isFixed() ? 'hidden' : ''}>
        <label class="field grow"><span>Wie oft pro Woche</span><input type="number" name="perWeek" min="1" max="7" value="${r.perWeek}"></label>
        <label class="field grow"><span>Dauer min. (Min)</span><input type="number" name="minDur" min="5" step="5" value="${r.minDur}"></label>
        <label class="field grow"><span>Dauer max. (Min)</span><input type="number" name="maxDur" min="5" step="5" value="${r.maxDur}"></label>
      </div>
      <div class="field"><span>Wann am liebsten?</span>${segmented('placement', PLACEMENTS, st.placement, 'pl')}</div>
      <div class="stack fixed-only" ${isFixed() ? '' : 'hidden'}>
        <div class="row gap">
          <label class="field grow"><span>Uhrzeit</span>${timeInput('time', r.time || '17:00')}</label>
          <label class="field grow"><span>Dauer (Min)</span><input type="number" name="fixedDur" min="5" step="5" value="${r.minDur}"></label>
        </div>
        <div class="field"><span>Wiederholen</span>${segmented('every', REPEAT, String(st.every), 'ev')}</div>
        <div class="field anchor-field" ${st.every > 1 ? '' : 'hidden'}><span>Ab welcher Woche?</span>
          <div class="anchor-wrap">${anchorSeg()}</div>
          <span class="muted small anchor-hint">${anchorHint()}</span>
        </div>
      </div>
      <div class="field fb-field" ${fbHidden(st.placement) ? 'hidden' : ''}><span>Passt es da nicht, dann lieber …</span>${segmented('fallback', FALLBACKS, st.fallback, 'fb')}
        <span class="muted small">Ist an einem Tag zur Wunschzeit kein Platz, plant die App die Gewohnheit zu dieser Zeit ein – bevor sie auf die Mini-Version ausweicht.</span>
      </div>
      <div class="field days-field" ${daysHidden() ? 'hidden' : ''}><span class="days-label">${daysLabel()}</span>
        <div class="days">${WEEKDAYS.map((w, i) => `<button type="button" class="day ${st.days.includes(i) ? 'on' : ''}" data-act="day" data-i="${i}">${w}</button>`).join('')}</div>
      </div>
      <div class="field fixed-only" ${isFixed() ? '' : 'hidden'}><span>Termine</span>
        <div class="mcal-wrap">${isFixed() ? calHtml() : ''}</div>
        <span class="muted small">Steht fest im Plan. An Tagen, an denen du zu der Zeit arbeitest oder schläfst, fällt der Termin aus – das steht dann im Wochenplan.</span>
      </div>
      ${isNew ? '' : `<div class="field fixed-only" ${isFixed() ? '' : 'hidden'}>
        <button type="button" class="btn soft" data-act="toEvent">${icon('calendar', 16)} Als Termin führen</button>
        <span class="muted small">Für Dinge, die einfach feststehen und kein Abhaken brauchen, zum Beispiel Essen. Der Eintrag wandert von den Gewohnheiten zu den Terminen.</span>
      </div>`}
      <div class="field"><span>Farbe</span>
        <div class="colors">${COLORS.map((c) => `<button type="button" class="sw c-${c} ${c === st.color ? 'on' : ''}" data-act="color" data-c="${c}" aria-label="${c}"></button>`).join('')}</div>
      </div>
      <div class="field"><span>Farbe im Google Kalender</span>
        <div class="gcal-wrap">${gcalSwatches('gcal', gcalVal(), { withDefault: false })}</div>
      </div>
      <fieldset class="mini flex-only" ${isFixed() ? 'hidden' : ''}>
        <legend>Mini-Version <span class="muted small">für Tage, an denen es eng wird</span></legend>
        <div class="row gap">
          <label class="field grow"><span>Was</span><input name="miniName" value="${esc(r.mini?.name || '')}" placeholder="z. B. 10 Min Dehnen"></label>
          <label class="field"><span>Min</span><input type="number" name="miniDur" min="5" step="5" value="${r.mini?.dur || 10}"></label>
        </div>
      </fieldset>
      <fieldset class="mini">
        <legend>🚿 Duschen danach <span class="muted small">wird direkt hinter der Einheit eingeplant</span></legend>
        <label class="switch"><input type="checkbox" name="showerFull" ${shower.full ? 'checked' : ''}><span>Nach der vollen Einheit</span></label>
        <label class="switch"><input type="checkbox" name="showerMini" ${shower.mini ? 'checked' : ''}><span>Nach der Mini-Version</span></label>
        <label class="field set-row"><span>Dauer</span><span class="with-unit"><input type="number" name="showerDur" min="5" step="5" value="${shower.dur}"><em>Min</em></span></label>
      </fieldset>
      <label class="switch"><input type="checkbox" name="active" ${r.active ? 'checked' : ''}><span>Aktiv (pausierte werden nicht eingeplant)</span></label>
      <div class="row between gap">
        ${isNew ? '<span></span>' : `<button type="button" class="btn ghost danger-text" data-act="del">${icon('trash', 16)} Löschen</button>`}
        <button class="btn primary save-btn">Speichern</button>
      </div>
    </form>`;
  /** Alles, was im Fenster eingestellt ist, als Datensatz */
  const collect = (form) => {
    const f = new FormData(form);
    let minDur = Math.max(5, Number(f.get('minDur')) || 30);
    let maxDur = Math.max(minDur, Number(f.get('maxDur')) || minDur);
    const miniName = String(f.get('miniName') || '').trim();
    const fixed = isFixed();
    const fixedPart = fixed ? (() => {
      const dur = Math.max(5, Number(f.get('fixedDur')) || 30);
      minDur = dur; maxDur = dur;
      // Einzeln angeklickte Tage aufräumen: nur, was vom Muster abweicht, und nicht weit zurück
      const keepFrom = addDays(today(), -60);
      const base = pattern();
      return {
        time: String(f.get('time') || '17:00'),
        every: st.every,
        anchor: anchorOf(),
        dates: st.dates.filter((d) => d >= keepFrom && !fixedOn(base, d)).sort(),
        skip: st.skip.filter((d) => d >= keepFrom && fixedOn(base, d)).sort(),
      };
    })() : {};
    return {
      ...r,
      name: String(f.get('name')).trim(),
      emoji: String(f.get('emoji') || '✨').trim() || '✨',
      perWeek: fixed ? (st.every >= 1 ? (st.days.length || 7) : 1) : Math.min(7, Math.max(1, Number(f.get('perWeek')) || 1)),
      ...fixedPart,
      minDur, maxDur,
      placement: st.placement, color: st.color, days: st.days, fallback: st.fallback,
      mini: miniName ? { name: miniName, dur: Math.max(5, Number(f.get('miniDur')) || 10) } : null,
      active: f.get('active') === 'on',
      gcalColor: st.gcal,
      shower: { full: f.get('showerFull') === 'on', mini: f.get('showerMini') === 'on', dur: Math.max(5, Number(f.get('showerDur')) || 20) },
      deleted: false,
    };
  };
  // Gibt es den Namen schon, einmal nachfragen, bevor dieselbe Gewohnheit doppelt entsteht
  let askedAt = 0;
  const checkTwin = (form) => {
    const o = twinOf(form.elements.name.value, r.id);
    const el = form.querySelector('.twin-hint');
    const ask = !!o && !r.twin && (isNew || twinOf(r.name, r.id)?.id !== o.id);
    el.hidden = !ask;
    askedAt = ask ? askedAt || Date.now() : 0;
    if (ask) el.textContent = `„${o.name}“ gibt es schon: ${summary(o)}. Willst du sie ändern, schließe dieses Fenster und tippe sie in der Liste an.`;
    form.querySelector('.save-btn').textContent = ask ? 'Trotzdem zweimal anlegen' : 'Speichern';
    return ask;
  };
  openSheet({
    title: isNew ? 'Neue Gewohnheit' : r.name,
    body: body(),
    draft: {
      key: `habit:${isNew ? 'new' : r.id}`,
      get: () => { const { month: _m, ...rest } = st; return rest; }, // Blättern im Kalender ist keine Eingabe
      set: (d) => Object.assign(st, d),
      html: body,
      after: (dlg) => checkTwin(dlg.querySelector('form')),
    },
    handlers: {
      change: { name: (el) => checkTwin(el.form) },
      click: {
        toEvent: async (el, _, { close }) => {
          const form = el.closest('form');
          if (!form.reportValidity()) return;
          const now = collect(form);
          close();
          const extra = now.shower.full ? ' Die Duschzeit danach entfällt.' : '';
          if (!(await confirmSheet('Als Termin führen?', `„${now.name}“ verschwindet aus den Gewohnheiten und steht als Termin im Plan, mit denselben Tagen und Zeiten. Du findest es unter Woche → Termine.${extra} Dein bisheriges Feedback bleibt im Rückblick.`, 'Als Termin führen'))) return;
          const n = habitToEvent(now);
          toast(n ? `${now.name} ist jetzt ein Termin.` : `${now.name} ist aus den Gewohnheiten entfernt. Kommende Tage waren nicht ausgewählt.`);
        },
        pl: (el, _, { dlg }) => {
          st.placement = el.dataset.val;
          pick(el);
          dlg.querySelector('.fb-field').hidden = fbHidden(st.placement);
          dlg.querySelectorAll('.flex-only').forEach((x) => { x.hidden = isFixed(); });
          dlg.querySelectorAll('.fixed-only').forEach((x) => { x.hidden = !isFixed(); });
          dlg.querySelector('.days-label').textContent = daysLabel();
          dlg.querySelector('.days-field').hidden = daysHidden();
          refreshCal(dlg);
        },
        mday: (el, _, { dlg }) => {
          const d = el.dataset.d;
          const tog = (arr) => (arr.includes(d) ? arr.filter((x) => x !== d) : [...arr, d]);
          if (fixedOn(pattern(), d)) st.skip = tog(st.skip); else st.dates = tog(st.dates);
          refreshCal(dlg);
        },
        mnav: (el, _, { dlg }) => {
          const m = parseIso(st.month);
          const n = new Date(m.getFullYear(), m.getMonth() + Number(el.dataset.dir), 1);
          st.month = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-01`;
          refreshCal(dlg);
        },
        mreset: (_, __, { dlg }) => { st.dates = []; st.skip = []; refreshCal(dlg); },
        ev: (el, _, { dlg }) => {
          const next = Number(el.dataset.val);
          if (next === 0 && st.every >= 1) {
            // Wechsel zu "Nur ausgewählte Tage": die kommenden Termine (3 Monate) als angeklickte Tage übernehmen
            const cur = current(), t = today();
            const keep = [];
            for (let i = 0; i < 92; i++) { const d = addDays(t, i); if (fixedOn(cur, d)) keep.push(d); }
            st.dates = keep; st.skip = [];
          }
          st.every = next;
          pick(el);
          st.offset = Math.max(0, Math.min(st.offset, st.every - 1));
          dlg.querySelector('.anchor-field').hidden = st.every < 2;
          if (st.every >= 2) {
            dlg.querySelector('.anchor-wrap').innerHTML = anchorSeg();
            dlg.querySelector('.anchor-hint').textContent = anchorHint();
          }
          dlg.querySelector('.days-field').hidden = daysHidden();
          refreshCal(dlg);
        },
        off: (el, _, { dlg }) => {
          st.offset = Number(el.dataset.val);
          pick(el);
          dlg.querySelector('.anchor-hint').textContent = anchorHint();
          refreshCal(dlg);
        },
        fb: (el) => { st.fallback = el.dataset.val; pick(el); },
        day: (el, _, { dlg }) => {
          const i = Number(el.dataset.i);
          st.days = st.days.includes(i) ? st.days.filter((x) => x !== i) : [...st.days, i];
          el.classList.toggle('on');
          refreshCal(dlg);
        },
        color: (el, _, { dlg }) => {
          st.color = el.dataset.c;
          pick(el);
          // Google-Farbe folgt der App-Farbe, solange keine eigene gewählt wurde
          if (!st.gcal) dlg.querySelector('.gcal-wrap').innerHTML = gcalSwatches('gcal', gcalVal(), { withDefault: false });
          refreshCal(dlg);
        },
        gcal: (el) => { st.gcal = el.dataset.val; pick(el); },
        del: async (_, __, { close }) => {
          close();
          if (await confirmSheet('Gewohnheit löschen?', `„${r.name}“ wird nicht mehr eingeplant. Dein bisheriges Feedback bleibt im Rückblick erhalten.`, 'Löschen', true)) {
            remove('routines', r.id);
            unplan(r.id);
            toast('Gelöscht');
          }
        },
      },
      submit: {
        save: (form, _, { close }) => {
          const twin = checkTwin(form);
          if (twin && Date.now() - askedAt < 800) return; // der Hinweis ist gerade erst erschienen
          put('routines', r.id, { ...collect(form), ...(twin ? { twin: true } : {}) });
          close();
          if (isFixed() || wasFixed) {
            // Feste Zeiten gleich in die vorhandenen Wochenpläne ab dieser Woche eintragen
            const n = replanAll();
            toast(n ? `Gespeichert – ${n === 1 ? 'in den Wochenplan' : `in ${n} Wochenplänen`} eingetragen.` : 'Gespeichert – erscheint im nächsten Wochenplan.');
          } else {
            toast('Gespeichert – wirkt beim nächsten Planvorschlag.');
          }
        },
      },
    },
  });
}

export const handlers = {
  click: {
    new: () => editor(null),
    edit: (el) => editor(get('routines', el.dataset.id)),
    join: (el) => { joinHabits(el.dataset.id, el.dataset.val); toast('Zusammengeführt'); },
    keepTwins: (el) => { for (const id of [el.dataset.id, el.dataset.val]) put('routines', id, { twin: true }); },
  },
};
