/* Kalender-Baustein, gemeinsam für alle Apps: legt Termine mit Erinnerung in den Handy-Kalender.
   Aufruf: kalenderTermine([{ titel, start: Date, minuten?, ganztags?, alarme?: [Minuten vorher], regel?: 'FREQ=DAILY', notiz?, uid? (gleiche uid = Termin wird beim nächsten Mal ersetzt) }], 'dateiname')
   iPhone: Teilen-Menü, sonst Download einer .ics-Datei. Es wird nichts an einen Server gesendet. */
(function () {
  const p = (n) => String(n).padStart(2, '0');
  const tag = (d) => `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
  const zeit = (d) => `${tag(d)}T${p(d.getHours())}${p(d.getMinutes())}00`;
  const text = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
  // Zeilen über 75 Bytes müssen laut Kalender-Standard umbrochen werden
  function falten(zeile) {
    const enc = new TextEncoder();
    let aus = '', breite = 0;
    for (const z of zeile) {
      const b = enc.encode(z).length;
      if (breite + b > 73) { aus += '\r\n '; breite = 1; }
      aus += z; breite += b;
    }
    return aus;
  }
  function ics(termine) {
    const stempel = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
    const z = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Wildner Visuals//Apps//DE', 'CALSCALE:GREGORIAN'];
    termine.forEach((t, i) => {
      z.push('BEGIN:VEVENT', `UID:${t.uid ? `${t.uid}@wildner-visuals` : `${Date.now().toString(36)}-${i}-${Math.random().toString(36).slice(2, 8)}@wildner-visuals`}`, `DTSTAMP:${stempel}`);
      if (t.ganztags) {
        const ende = new Date(t.start.getFullYear(), t.start.getMonth(), t.start.getDate() + 1);
        z.push(`DTSTART;VALUE=DATE:${tag(t.start)}`, `DTEND;VALUE=DATE:${tag(ende)}`);
      } else {
        z.push(`DTSTART:${zeit(t.start)}`, `DTEND:${zeit(new Date(t.start.getTime() + (t.minuten || 15) * 60000))}`);
      }
      z.push(`SUMMARY:${text(t.titel)}`);
      if (t.notiz) z.push(`DESCRIPTION:${text(t.notiz)}`);
      if (t.regel) z.push(`RRULE:${t.regel}`);
      (t.alarme || [0]).forEach((m) => z.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${text(t.titel)}`, `TRIGGER:${m >= 0 ? '-' : ''}PT${Math.abs(m)}M`, 'END:VALARM'));
      z.push('END:VEVENT');
    });
    z.push('END:VCALENDAR');
    return z.map(falten).join('\r\n') + '\r\n';
  }
  async function termine(liste, name) {
    const datei = new File([ics(liste)], `${name || 'Termin'}.ics`, { type: 'text/calendar' });
    if (navigator.canShare && navigator.canShare({ files: [datei] })) {
      try { await navigator.share({ files: [datei] }); return true; } catch (e) { if (e && e.name === 'AbortError') return false; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(datei);
    a.download = datei.name;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 800);
    return true;
  }
  window.kalenderTermine = termine;
  window.kalenderText = ics; // zum Prüfen
})();
