import { esc, icon, openSheet, segmented, confirmSheet, toast, gcalSwatches } from '../ui.js';
import { APP_TO_GCAL, DEFAULT_SHOWER } from '../settings-defaults.js';
import { fmtDur, fmtRange, WEEKDAYS, uid, today, weekStart, addDays } from '../time.js';
import { list, put, remove, get } from '../store.js';
import { PLACEMENTS, FALLBACKS, EVERY, COLORS, FEELINGS, feelStats, generatePlan } from '../logic.js';
import { fixedActive } from '../planner.js';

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
    const n = Math.max(1, Number(r.every) || 1);
    const k = nextActive(r);
    const when = n > 1 ? ` (${k === 0 ? 'diese Woche dran' : k === 1 ? 'nächste Woche dran' : `in ${k} Wochen dran`})` : '';
    return `${daysText(r.days)} um ${r.time || '–'} · ${fmtDur(r.minDur)} · ${EVERY[n] || `Alle ${n} Wochen`}${when}`;
  }
  const dur = r.minDur === r.maxDur ? fmtDur(r.minDur) : `${fmtDur(r.minDur)}–${fmtDur(r.maxDur)}`;
  const freq = r.perWeek >= 7 ? 'täglich' : `${r.perWeek}× pro Woche`;
  const fb = r.fallback && r.fallback !== 'none' && r.fallback !== r.placement && !['flex', 'bedtime'].includes(r.placement)
    ? ` (sonst ${{ afterWork: 'direkt nach der Arbeit', evening: 'abends', lateEvening: 'spät abends' }[r.fallback] || ''})` : '';
  return `${freq} · ${dur} · ${PLACEMENTS[r.placement] || ''}${fb}`;
}

function feelBar(id) {
  const all = list('checks').filter((c) => c.kind === 'routine' && c.refId === id && c.feeling);
  if (!all.length) return '<span class="muted small">Noch kein Feedback</span>';
  const n = { good: 0, ok: 0, bad: 0 };
  all.forEach((c) => n[c.feeling]++);
  const pct = (k) => (n[k] / all.length) * 100;
  return `<div class="feelbar" title="${n.good}× gut, ${n.ok}× okay, ${n.bad}× nicht so">
      <span class="fb good" style="width:${pct('good')}%"></span><span class="fb ok" style="width:${pct('ok')}%"></span><span class="fb bad" style="width:${pct('bad')}%"></span>
    </div><span class="small muted">${FEELINGS.good.emoji} ${Math.round(pct('good'))} %</span>`;
}

export function render() {
  const rs = list('routines').sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  return `
    <header class="page-head row between">
      <div><p class="eyebrow">Was dir guttut</p><h1>Gewohnheiten</h1></div>
      <button class="btn primary" data-act="new">${icon('plus', 16)} Neu</button>
    </header>
    <p class="muted intro">Wochenziele statt Streaks: Wenn es mal nicht klappt, ist das kein Rückschlag. Die App lernt aus deinem Feedback, wann sich etwas gut anfühlt.</p>
    <div class="habit-list">
      ${rs.map((r) => `
        <button class="card habit c-${r.color} ${r.active ? '' : 'inactive'}" data-act="edit" data-id="${r.id}">
          <span class="h-emoji">${esc(r.emoji)}</span>
          <span class="h-main">
            <span class="h-name">${esc(r.name)} ${r.active ? '' : '<span class="tag">pausiert</span>'}</span>
            <span class="h-sum">${esc(summary(r))}</span>
            <span class="h-feel">${feelBar(r.id)}</span>
          </span>
          ${icon('right', 18)}
        </button>`).join('') || '<p class="muted">Noch keine Gewohnheiten.</p>'}
    </div>`;
}

function editor(r) {
  const isNew = !r;
  r = r || { id: uid(), name: '', emoji: '✨', color: 'sage', minDur: 30, maxDur: 30, perWeek: 3, placement: 'flex', days: [], mini: null, active: true, order: list('routines').length };
  let st = { placement: r.placement, color: r.color, days: [...(r.days || [])], gcal: r.gcalColor || null, fallback: r.fallback || 'none',
    every: Math.max(1, Number(r.every) || 1), offset: r.placement === 'fixed' ? nextActive(r) : 0 };
  const wasFixed = r.placement === 'fixed';
  const fbHidden = (pl) => pl === 'flex' || pl === 'bedtime' || pl === 'fixed';
  const isFixed = () => st.placement === 'fixed';
  const thisWeek = weekStart(today());
  const OFFSETS = ['Diese Woche', 'Nächste Woche', 'In 2 Wochen', 'In 3 Wochen'];
  const anchorSeg = () => segmented('offset', Object.fromEntries(OFFSETS.slice(0, st.every).map((l, i) => [i, l])), String(Math.min(st.offset, st.every - 1)), 'off');
  const anchorHint = () => {
    const first = addDays(thisWeek, 7 * Math.min(st.offset, st.every - 1));
    return 'Dran: ' + [0, 1, 2].map((i) => fmtRange(addDays(first, 7 * st.every * i))).join(' · ') + ' …';
  };
  const daysLabel = () => (isFixed() ? 'An welchen Tagen? (keine Auswahl = jeden Tag)' : 'Wunschtage (optional)');
  const shower = { ...DEFAULT_SHOWER, ...(r.shower || {}) };
  const gcalVal = () => st.gcal || APP_TO_GCAL[st.color] || '2';
  const body = `
    <form data-act="save" class="stack">
      <div class="row gap">
        <label class="field emoji-field"><span>Symbol</span><input name="emoji" value="${esc(r.emoji)}" maxlength="4"></label>
        <label class="field grow"><span>Name</span><input name="name" value="${esc(r.name)}" required placeholder="z. B. Spazieren" ${isNew ? 'autofocus' : ''}></label>
      </div>
      <div class="row gap flex-only" ${isFixed() ? 'hidden' : ''}>
        <label class="field grow"><span>Wie oft pro Woche</span><input type="number" name="perWeek" min="1" max="7" value="${r.perWeek}"></label>
        <label class="field grow"><span>Dauer min. (Min)</span><input type="number" name="minDur" min="5" step="5" value="${r.minDur}"></label>
        <label class="field grow"><span>Dauer max. (Min)</span><input type="number" name="maxDur" min="5" step="5" value="${r.maxDur}"></label>
      </div>
      <div class="field"><span>Wann am liebsten?</span>${segmented('placement', PLACEMENTS, st.placement, 'pl')}</div>
      <div class="stack fixed-only" ${isFixed() ? '' : 'hidden'}>
        <div class="row gap">
          <label class="field grow"><span>Uhrzeit</span><input type="time" name="time" value="${esc(r.time || '17:00')}"></label>
          <label class="field grow"><span>Dauer (Min)</span><input type="number" name="fixedDur" min="5" step="5" value="${r.minDur}"></label>
        </div>
        <div class="field"><span>Wie oft?</span>${segmented('every', EVERY, String(st.every), 'ev')}</div>
        <div class="field anchor-field" ${st.every > 1 ? '' : 'hidden'}><span>Ab welcher Woche?</span>
          <div class="anchor-wrap">${anchorSeg()}</div>
          <span class="muted small anchor-hint">${anchorHint()}</span>
        </div>
        <span class="muted small">Steht fest im Plan. An Tagen, an denen du zu der Zeit arbeitest oder schläfst, fällt der Termin aus – das steht dann im Wochenplan.</span>
      </div>
      <div class="field fb-field" ${fbHidden(st.placement) ? 'hidden' : ''}><span>Passt es da nicht, dann lieber …</span>${segmented('fallback', FALLBACKS, st.fallback, 'fb')}
        <span class="muted small">Ist an einem Tag zur Wunschzeit kein Platz, plant die App die Gewohnheit zu dieser Zeit ein – bevor sie auf die Mini-Version ausweicht.</span>
      </div>
      <div class="field"><span class="days-label">${daysLabel()}</span>
        <div class="days">${WEEKDAYS.map((w, i) => `<button type="button" class="day ${st.days.includes(i) ? 'on' : ''}" data-act="day" data-i="${i}">${w}</button>`).join('')}</div>
      </div>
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
        <button class="btn primary">Speichern</button>
      </div>
    </form>`;
  openSheet({
    title: isNew ? 'Neue Gewohnheit' : r.name,
    body,
    handlers: {
      click: {
        pl: (el, _, { dlg }) => {
          st.placement = el.dataset.val;
          dlg.querySelectorAll('[data-act=pl]').forEach((x) => { x.classList.toggle('on', x === el); x.setAttribute('aria-checked', x === el); });
          dlg.querySelector('.fb-field').hidden = fbHidden(st.placement);
          dlg.querySelectorAll('.flex-only').forEach((x) => { x.hidden = isFixed(); });
          dlg.querySelector('.fixed-only').hidden = !isFixed();
          dlg.querySelector('.days-label').textContent = daysLabel();
        },
        ev: (el, _, { dlg }) => {
          st.every = Number(el.dataset.val);
          dlg.querySelectorAll('[data-act=ev]').forEach((x) => { x.classList.toggle('on', x === el); x.setAttribute('aria-checked', x === el); });
          st.offset = Math.min(st.offset, st.every - 1);
          dlg.querySelector('.anchor-field').hidden = st.every === 1;
          dlg.querySelector('.anchor-wrap').innerHTML = anchorSeg();
          dlg.querySelector('.anchor-hint').textContent = anchorHint();
        },
        off: (el, _, { dlg }) => {
          st.offset = Number(el.dataset.val);
          dlg.querySelectorAll('[data-act=off]').forEach((x) => { x.classList.toggle('on', x === el); x.setAttribute('aria-checked', x === el); });
          dlg.querySelector('.anchor-hint').textContent = anchorHint();
        },
        fb: (el, _, { dlg }) => {
          st.fallback = el.dataset.val;
          dlg.querySelectorAll('[data-act=fb]').forEach((x) => { x.classList.toggle('on', x === el); x.setAttribute('aria-checked', x === el); });
        },
        day: (el) => {
          const i = Number(el.dataset.i);
          st.days = st.days.includes(i) ? st.days.filter((x) => x !== i) : [...st.days, i];
          el.classList.toggle('on');
        },
        color: (el, _, { dlg }) => {
          st.color = el.dataset.c;
          dlg.querySelectorAll('.sw').forEach((x) => x.classList.toggle('on', x === el));
          // Google-Farbe folgt der App-Farbe, solange keine eigene gewählt wurde
          if (!st.gcal) dlg.querySelector('.gcal-wrap').innerHTML = gcalSwatches('gcal', gcalVal(), { withDefault: false });
        },
        gcal: (el, _, { dlg }) => {
          st.gcal = el.dataset.val;
          dlg.querySelectorAll('.gsw').forEach((x) => { x.classList.toggle('on', x === el); x.setAttribute('aria-checked', x === el); });
        },
        del: async (_, __, { close }) => {
          close();
          if (await confirmSheet('Gewohnheit löschen?', `„${r.name}“ wird nicht mehr eingeplant. Dein bisheriges Feedback bleibt im Rückblick erhalten.`, 'Löschen', true)) {
            remove('routines', r.id);
            toast('Gelöscht');
          }
        },
      },
      submit: {
        save: (form, _, { close }) => {
          const f = new FormData(form);
          let minDur = Math.max(5, Number(f.get('minDur')) || 30);
          let maxDur = Math.max(minDur, Number(f.get('maxDur')) || minDur);
          const miniName = String(f.get('miniName') || '').trim();
          const fixed = isFixed();
          const fixedPart = fixed ? (() => {
            const dur = Math.max(5, Number(f.get('fixedDur')) || 30);
            minDur = dur; maxDur = dur;
            return {
              time: String(f.get('time') || '17:00'),
              every: st.every,
              anchor: st.every > 1 ? addDays(thisWeek, 7 * Math.min(st.offset, st.every - 1)) : null,
            };
          })() : {};
          put('routines', r.id, {
            ...r,
            name: String(f.get('name')).trim(),
            emoji: String(f.get('emoji') || '✨').trim() || '✨',
            perWeek: fixed ? (st.days.length || 7) : Math.min(7, Math.max(1, Number(f.get('perWeek')) || 1)),
            ...fixedPart,
            minDur, maxDur,
            placement: st.placement, color: st.color, days: st.days, fallback: st.fallback,
            mini: miniName ? { name: miniName, dur: Math.max(5, Number(f.get('miniDur')) || 10) } : null,
            active: f.get('active') === 'on',
            gcalColor: st.gcal,
            shower: { full: f.get('showerFull') === 'on', mini: f.get('showerMini') === 'on', dur: Math.max(5, Number(f.get('showerDur')) || 20) },
            deleted: false,
          });
          close();
          if (fixed || wasFixed) {
            // Feste Zeiten gleich in die vorhandenen Wochenpläne ab dieser Woche eintragen
            const weeks = list('plans').map((pl) => pl.weekStart).filter((w) => w && w >= thisWeek).sort();
            for (const w of weeks) generatePlan(w);
            toast(weeks.length ? `Gespeichert – ${weeks.length === 1 ? 'in den Wochenplan' : `in ${weeks.length} Wochenplänen`} eingetragen.` : 'Gespeichert – erscheint im nächsten Wochenplan.');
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
  },
};
