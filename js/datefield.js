// Datumseingabe in deutscher Schreibweise: 24.12.2026.
// Das eingebaute <input type="date"> zeigt immer das Format des Browsers, auf manchen Geräten also
// Monat/Tag/Jahr. Deshalb gibt es hier ein eigenes Textfeld; nur der Kalender zum Antippen ist der eingebaute.
// Der Wert ist immer "JJJJ-MM-TT", wie beim eingebauten Feld.

import { esc, icon } from './ui.js';
import { addDays, fmtDateNum, parseDate, today } from './time.js';

/** HTML für ein Datumsfeld. `attrs` = weitere Attribute wie data-act, required, min, max oder aria-label */
export function dateInput(name, value, attrs = '') {
  return `<date-field name="${esc(name)}" value="${esc(value || '')}" ${attrs}></date-field>`;
}

class DateField extends HTMLElement {
  static formAssociated = true;

  constructor() {
    super();
    this.internals = this.attachInternals();
    this.val = '';
  }

  connectedCallback() {
    if (this.txt) return;
    this.innerHTML = `<input class="df" type="text" inputmode="numeric" maxlength="10" autocomplete="off" placeholder="TT.MM.JJJJ" aria-label="${esc(this.getAttribute('aria-label') || 'Datum, Tag Monat Jahr')}">`
      + `<button type="button" class="df-cal" aria-label="Kalender öffnen">${icon('calendar', 18)}</button>`
      + '<input class="df-pick" type="date" tabindex="-1" aria-hidden="true">';
    [this.txt, this.pick] = this.querySelectorAll('input');
    this.value = this.getAttribute('value') || '';
    this.committed = this.val;

    this.txt.addEventListener('input', (e) => {
      if (this.txt.value.includes('..')) this.txt.value = this.txt.value.replace(/\.{2,}/g, '.');
      // Punkte setzen sich beim Tippen von selbst: 2412 -> 24.12.
      if (e.inputType !== 'deleteContentBackward' && /^(\d{2}|\d{1,2}\.\d{2})$/.test(this.txt.value)) this.txt.value += '.';
      this.read();
    });
    this.txt.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.commit();
      else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        this.value = this.val ? addDays(this.val, e.key === 'ArrowUp' ? 1 : -1) : today();
      }
    });
    // Am Handy öffnet ein Tipp gleich den Kalender, statt der Tastatur
    if (matchMedia('(pointer: coarse)').matches) {
      this.txt.readOnly = true;
      this.txt.addEventListener('click', () => { if (this.txt.readOnly) this.open(); });
    }
    this.querySelector('.df-cal').addEventListener('click', () => this.open());
    this.pick.addEventListener('change', () => { this.value = this.pick.value; this.commit(); });
    // Ereignisse der inneren Felder bleiben hier; nach außen geht ein einziges "change"
    for (const t of ['input', 'change']) this.addEventListener(t, (e) => { if (e.target !== this) e.stopPropagation(); });
    this.addEventListener('focusout', (e) => { if (this.isConnected && !this.contains(e.relatedTarget)) this.commit(); });
  }

  open() {
    for (const a of ['min', 'max']) this.pick[a] = this.getAttribute(a) || '';
    this.pick.value = this.val && !this.range() ? this.val : '';
    try { this.pick.showPicker(); } catch { this.txt.readOnly = false; this.txt.focus(); }
  }

  /** Hinweis, wenn das Datum außerhalb von min und max liegt */
  range() {
    const min = this.getAttribute('min'), max = this.getAttribute('max');
    return min && this.val < min ? `Frühestens am ${fmtDateNum(min)}.` : max && this.val > max ? `Spätestens am ${fmtDateNum(max)}.` : '';
  }

  read() { this.val = parseDate(this.txt.value) || ''; this.sync(); }

  sync() {
    this.internals.setFormValue(this.val);
    const text = this.txt.value.trim();
    if (text && !this.val) this.internals.setValidity({ badInput: true }, 'Bitte als Tag.Monat.Jahr eintragen, z. B. 24.12.2026.', this.txt);
    else if (!this.val && this.hasAttribute('required')) this.internals.setValidity({ valueMissing: true }, 'Bitte ein Datum eintragen.', this.txt);
    else if (this.val && this.range()) this.internals.setValidity({ customError: true }, this.range(), this.txt);
    else this.internals.setValidity({});
  }

  commit() {
    if (this.val || !this.txt.value.trim()) this.value = this.val; // Unlesbares bleibt stehen, damit man es ausbessern kann
    if (this.val === this.committed) return;
    this.committed = this.val;
    this.dispatchEvent(new Event('change', { bubbles: true }));
  }

  get value() { return this.val; }
  set value(v) {
    this.val = /^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : '';
    if (!this.txt) return;
    this.txt.value = this.val ? fmtDateNum(this.val) : '';
    this.sync();
  }

  get name() { return this.getAttribute('name') || ''; }
  get form() { return this.internals.form; }
  focus() { this.txt?.focus(); }
}

customElements.define('date-field', DateField);
