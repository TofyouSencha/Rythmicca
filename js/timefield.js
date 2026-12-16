// Uhrzeit-Eingabe, die sich nach der App-Einstellung (24 oder 12 Stunden) richtet.
// Das eingebaute <input type="time"> zeigt immer das Format des Geräts. Passt das zur
// Einstellung, wird es benutzt; sonst springt das eigene Feld <time-field> ein.
// Der Wert ist in beiden Fällen "HH:MM" im 24-Stunden-Format.

import { esc } from './ui.js';
import { getTimeFormat, pad } from './time.js';

function deviceIs12h() {
  return !!new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12;
}

/** HTML für ein Uhrzeitfeld. `attrs` = weitere Attribute wie data-act oder aria-label */
export function timeInput(name, value, attrs = '') {
  const native = deviceIs12h() === (getTimeFormat() === 'h12');
  const nm = name ? `name="${esc(name)}"` : '';
  return native
    ? `<input type="time" ${nm} value="${esc(value || '')}" ${attrs}>`
    : `<time-field ${nm} value="${esc(value || '')}" ${attrs}></time-field>`;
}

class TimeField extends HTMLElement {
  static formAssociated = true;

  constructor() {
    super();
    this.internals = this.attachInternals();
    this.val = '';
    this.pm = false;
  }

  connectedCallback() {
    if (this.h) return;
    this.h12 = getTimeFormat() === 'h12';
    this.innerHTML = `<input class="tf" type="text" inputmode="numeric" maxlength="5" autocomplete="off" aria-label="Stunde"><span aria-hidden="true">:</span>`
      + `<input class="tf" type="text" inputmode="numeric" maxlength="2" autocomplete="off" aria-label="Minute">`
      + (this.h12 ? '<button type="button" class="tf-ap"></button>' : '');
    [this.h, this.m] = this.querySelectorAll('input');
    this.ap = this.querySelector('.tf-ap');
    this.value = this.getAttribute('value') || '';
    this.committed = this.val;

    for (const i of [this.h, this.m]) {
      i.addEventListener('focus', () => i.select());
      i.addEventListener('input', () => {
        let d = i.value.replace(/\D/g, '');
        if (i === this.h) {
          // "730", "1930" oder "19:30" am Stück: letzte Ziffern sind die Minuten
          const cut = d.length > 2 ? d.length - 2 : Number(d) > 23 ? 1 : d.length;
          if (cut < d.length) { this.m.value = d.slice(cut); d = d.slice(0, cut); }
        }
        i.value = d.slice(0, 2);
        this.read();
        // Stunde fertig getippt? Weiter zu den Minuten
        if (i === this.h && (i.value.length === 2 || Number(i.value) > (this.h12 ? 1 : 2))) this.m.focus();
      });
      i.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') this.commit();
        else if (e.key === ':' && i === this.h) { e.preventDefault(); this.m.focus(); }
        else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          const [h, m] = (this.val || '00:00').split(':').map(Number);
          const t = (h * 60 + m + (e.key === 'ArrowUp' ? 1 : -1) * (i === this.h ? 60 : 1) + 1440) % 1440;
          this.value = `${pad(Math.floor(t / 60))}:${pad(t % 60)}`;
          i.select();
        }
      });
    }
    // Ereignisse der inneren Felder bleiben hier; nach außen geht ein einziges "change",
    // wenn die Eingabe fertig ist
    for (const t of ['input', 'change']) this.addEventListener(t, (e) => { if (e.target !== this) e.stopPropagation(); });
    this.addEventListener('focusout', (e) => { if (this.isConnected && !this.contains(e.relatedTarget)) this.commit(); });
    this.ap?.addEventListener('click', () => { this.pm = !this.pm; this.read(); this.commit(); });
  }

  read() {
    if (this.h.value === '') this.val = '';
    else {
      let h = Math.min(23, Number(this.h.value));
      // Wer im 12-Stunden-Format "17" tippt, meint 5 PM
      if (this.h12 && h > 12) this.pm = true;
      else if (this.h12) h = (h % 12) + (this.pm ? 12 : 0);
      this.val = `${pad(h)}:${pad(Math.min(59, Number(this.m.value || 0)))}`;
    }
    this.sync();
  }

  sync() {
    this.internals.setFormValue(this.val);
    if (this.hasAttribute('required') && !this.val) this.internals.setValidity({ valueMissing: true }, 'Bitte eine Uhrzeit eintragen.', this.h);
    else this.internals.setValidity({});
    if (this.ap) {
      this.ap.textContent = this.pm ? 'PM' : 'AM';
      this.ap.setAttribute('aria-label', this.pm ? 'PM (nachmittags), tippen für AM' : 'AM (vormittags), tippen für PM');
    }
  }

  commit() {
    this.value = this.val;
    if (this.val === this.committed) return;
    this.committed = this.val;
    this.dispatchEvent(new Event('change', { bubbles: true }));
  }

  get value() { return this.val; }
  set value(v) {
    const ok = /^(\d{1,2}):(\d{2})$/.exec(v || '');
    const h = ok ? Number(ok[1]) % 24 : 0;
    this.val = ok ? `${pad(h)}:${ok[2]}` : '';
    if (ok) this.pm = h >= 12;
    if (!this.h) return;
    this.h.value = ok ? (this.h12 ? String(h % 12 || 12) : pad(h)) : '';
    this.m.value = ok ? ok[2] : '';
    this.sync();
  }

  get name() { return this.getAttribute('name') || ''; }
  get form() { return this.internals.form; }
  focus() { this.h?.focus(); }
}

customElements.define('time-field', TimeField);
