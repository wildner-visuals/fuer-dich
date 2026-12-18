/* Gruppenschutz für alle Apps. Der Gruppencode ist das Geheimnis einer Gruppe.
   Einbau in index.html direkt nach zoomsperre.js, VOR app.js, nicht defer:
   <script src="gruppe.js" data-app="habit" data-key="habit.v1" data-name="Habit-Tracker"></script>
   data-app = Name der App in der Datenbank (gruppen_apps), data-key = Speicher-Schlüssel der App.
   Der Abgleich beim Start läuft vor der App, damit die App nie mit veralteten Standardwerten überschreibt. */
(function () {
  const s = document.currentScript;
  const APP = s.dataset.app, KEY = s.dataset.key, NAME = s.dataset.name || APP;
  const URL = 'https://xgutbeabqmyvmvlgqlwu.supabase.co';
  const ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhndXRiZWFicW15dm12bGdxbHd1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU0NTU4NzQsImV4cCI6MjExMTAzMTg3NH0.7xUAuYSlz3t0sr4G76weo1ACmIJxr2Y1sZAoR5Ya9-E';
  const GRUPPE = 'gruppe.' + APP, OFFEN = 'gruppe.' + APP + '.offen';
  const eingang = Storage.prototype.setItem;
  let bereit = false, fertig = false, timer = null;

  const gruppe = () => { try { return JSON.parse(localStorage.getItem(GRUPPE) || 'null'); } catch (e) { return null; } };
  // Synchron, damit der Abgleich vor dem Start der App abgeschlossen ist.
  const rpc = (fn, body) => {
    const x = new XMLHttpRequest();
    x.open('POST', URL + '/rest/v1/rpc/' + fn, false);
    x.setRequestHeader('apikey', ANON);
    x.setRequestHeader('Authorization', 'Bearer ' + ANON);
    x.setRequestHeader('Content-Type', 'application/json');
    x.send(JSON.stringify(body));
    if (x.status < 200 || x.status >= 300) {
      let m = ''; try { m = JSON.parse(x.responseText).message || ''; } catch (e) {}
      throw new Error(m || 'fehler');
    }
    return x.responseText ? JSON.parse(x.responseText) : null;
  };
  const hochladen = (code) => {
    const roh = localStorage.getItem(KEY);
    if (roh == null) return;
    rpc('grp_speichern', { p_code: code, p_app: APP, p_data: { roh: roh } });
    eingang.call(localStorage, OFFEN, '0');
  };
  const herunterladen = (code) => {
    const z = rpc('grp_lesen', { p_code: code, p_app: APP });
    const zeile = z && z[0];
    if (!zeile || !zeile.data || typeof zeile.data.roh !== 'string') return 'leer';
    if (localStorage.getItem(KEY) === zeile.data.roh) return 'gleich';
    eingang.call(localStorage, KEY, zeile.data.roh);
    return 'neu';
  };

  // Jede Änderung am Speicher der App geht in die Gruppe (kurz verzögert).
  // Schreibvorgänge der App beim Laden (vor DOMContentLoaded) zählen nicht als Änderung.
  Storage.prototype.setItem = function (k, v) {
    eingang.call(this, k, v);
    if (this === localStorage && k === KEY && gruppe() && bereit && fertig) {
      eingang.call(localStorage, OFFEN, '1');
      clearTimeout(timer);
      timer = setTimeout(() => { try { hochladen(gruppe().code); } catch (e) {} }, 1200);
    }
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && timer) { clearTimeout(timer); timer = null; try { hochladen(gruppe().code); } catch (e) {} }
  });
  document.addEventListener('DOMContentLoaded', () => { fertig = true; if (!gruppe()) gate(); else knopf(); });

  // Start vor der App: offene Änderungen hochladen, sonst den Stand der Gruppe holen.
  const g0 = gruppe();
  if (g0) {
    try {
      if (localStorage.getItem(OFFEN) === '1') hochladen(g0.code);
      else if (herunterladen(g0.code) === 'leer') hochladen(g0.code);
    } catch (e) { /* offline: die App läuft mit dem Stand auf dem Gerät weiter */ }
    bereit = true;
  }

  const stil = document.createElement('style');
  stil.textContent = '#gruppe-tor{position:fixed;inset:0;z-index:99999;background:#111;color:#f5f5f5;font:16px -apple-system,system-ui,sans-serif;display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box}' +
    '#gruppe-tor .karte{width:100%;max-width:360px;display:grid;gap:14px;background:#1c1f2e;padding:22px;border-radius:16px}' +
    '#gruppe-tor h2{margin:0;font-size:22px}' +
    '#gruppe-tor p{margin:0;opacity:.8;font-size:14px;line-height:1.4}' +
    '#gruppe-tor input{font:inherit;padding:12px;border-radius:10px;border:1px solid #444;background:#111;color:inherit;width:100%;box-sizing:border-box}' +
    '#gruppe-tor input#g-code{text-transform:uppercase}' +
    '#gruppe-tor button{font:inherit;padding:12px;border-radius:10px;border:0;background:#f5f5f5;color:#111;font-weight:600;width:100%}' +
    '#gruppe-tor .code{font-size:28px;letter-spacing:2px;text-align:center;font-weight:700;padding:14px;border:1px dashed #888;border-radius:10px}' +
    '#gruppe-tor .fehler{color:#ff8a8a;font-size:14px;min-height:1em}';
  document.head.appendChild(stil);

  const tor = (inhalt) => {
    let el = document.getElementById('gruppe-tor');
    if (!el) { el = document.createElement('div'); el.id = 'gruppe-tor'; document.body.appendChild(el); }
    el.innerHTML = '<div class="karte">' + inhalt + '</div>';
    return el;
  };

  const gate = () => {
    const el = tor('<h2>' + NAME + '</h2>' +
      '<p>Diese App gehört zu einer Gruppe. Lege eine neue Gruppe an oder tritt mit einem Gruppencode bei.</p>' +
      '<input id="g-name" placeholder="Name der Gruppe" maxlength="40" autocomplete="off">' +
      '<button id="g-neu">Neue Gruppe anlegen</button>' +
      '<p>oder</p>' +
      '<input id="g-code" placeholder="ABCD-EFGH" autocomplete="off" spellcheck="false">' +
      '<button id="g-beitritt">Gruppe beitreten</button>' +
      '<div class="fehler" id="g-fehler"></div>');
    const fehler = (t) => { el.querySelector('#g-fehler').textContent = t; };
    el.querySelector('#g-neu').onclick = () => {
      const name = el.querySelector('#g-name').value.trim();
      if (!name) return fehler('Bitte einen Namen eingeben.');
      try {
        const zeile = rpc('grp_create', { p_name: name })[0];
        eingang.call(localStorage, GRUPPE, JSON.stringify({ code: zeile.code, name: zeile.name }));
        bereit = true;
        hochladen(zeile.code);
        el.querySelector('.karte').innerHTML = '<h2>Gruppe angelegt</h2><p>Notiere dir diesen Code. Damit treten andere Geräte bei.</p>' +
          '<div class="code">' + zeile.code + '</div><button id="g-weiter">Weiter</button>';
        el.querySelector('#g-weiter').onclick = () => location.reload();
      } catch (e) { fehler('Die Gruppe konnte nicht angelegt werden. Ist das Netz da?'); }
    };
    el.querySelector('#g-beitritt').onclick = () => {
      const code = el.querySelector('#g-code').value.trim().toUpperCase();
      if (!code) return fehler('Bitte den Gruppencode eingeben.');
      try {
        const zeile = rpc('grp_beitreten', { p_code: code })[0];
        if (!zeile) return fehler('Der Gruppencode stimmt nicht.');
        eingang.call(localStorage, GRUPPE, JSON.stringify({ code: code, name: zeile.name }));
        eingang.call(localStorage, OFFEN, '0');
        if (herunterladen(code) === 'leer') hochladen(code);
        location.reload();
      } catch (e) { fehler('Der Gruppencode stimmt nicht oder das Netz fehlt.'); }
    };
  };

  // Knopf „Code“: zeigt den Gruppencode der App an, damit weitere Geräte beitreten können.
  const knopf = () => {
    const g = gruppe(); if (!g) return;
    const b = document.createElement('button');
    b.id = 'gruppe-code-knopf';
    b.textContent = '🔑 Code';
    b.setAttribute('aria-label', 'Gruppencode anzeigen');
    b.style.cssText = 'position:fixed;top:calc(env(safe-area-inset-top,0px) + 8px);right:8px;z-index:9000;font:600 13px -apple-system,system-ui,sans-serif;padding:6px 10px;border-radius:999px;border:1px solid rgba(128,128,128,.5);background:rgba(20,20,20,.75);color:#f5f5f5;opacity:.85';
    b.onclick = () => {
      const m = document.createElement('div');
      m.id = 'gruppe-code-fenster';
      m.style.cssText = 'position:fixed;inset:0;z-index:99998;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box';
      m.innerHTML = '<div style="width:100%;max-width:340px;background:#1c1f2e;color:#f5f5f5;border-radius:16px;padding:22px;display:grid;gap:14px;font:16px -apple-system,system-ui,sans-serif">' +
        '<h2 style="margin:0;font-size:20px">Gruppencode</h2>' +
        '<p style="margin:0;opacity:.8;font-size:14px;line-height:1.4">Gruppe „' + g.name.replace(/</g, '&lt;') + '“. Mit diesem Code treten andere Geräte bei.</p>' +
        '<div style="font-size:28px;letter-spacing:2px;text-align:center;font-weight:700;padding:14px;border:1px dashed #888;border-radius:10px;user-select:all">' + g.code + '</div>' +
        '<button id="gruppe-code-zu" style="font:inherit;padding:12px;border-radius:10px;border:0;background:#f5f5f5;color:#111;font-weight:600">Schließen</button></div>';
      m.onclick = (e) => { if (e.target === m) m.remove(); };
      document.body.appendChild(m);
      m.querySelector('#gruppe-code-zu').onclick = () => m.remove();
    };
    document.body.appendChild(b);
  };

  window.gruppeVergessen = () => { localStorage.removeItem(GRUPPE); localStorage.removeItem(OFFEN); location.reload(); };
})();
