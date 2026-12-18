// Läuft vor dem ersten Bild und vor allen anderen Dateien: zeigt sofort, was js/app.js beim letzten Verlassen der App
// auf Vorrat gezeichnet hat (heute oder morgen früh). Die App ersetzt es kurz darauf durch den aktuellen Stand.
(() => {
  try {
    if (self !== top || !/^(#\/(heute)?)?$/.test(location.hash) || location.search) return;
    const shot = JSON.parse(localStorage.getItem(`${document.documentElement.dataset.store}shot`) || 'null');
    if (!shot) return;
    for (const [id, html] of Object.entries(shot.frame)) document.getElementById(id).innerHTML = html;
    const d = new Date();
    if (d.getHours() < 4) d.setDate(d.getDate() - 1); // der Tag wechselt um 4 Uhr (js/time.js)
    const two = (n) => String(n).padStart(2, '0');
    const html = shot.days[`${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`];
    if (!html || shot.w !== innerWidth) return;
    const view = document.getElementById('view');
    view.innerHTML = html;
    view.dataset.view = 'heute';
    performance.mark('vorrat');
  } catch { /* dann zeichnet gleich die App */ }
})();
