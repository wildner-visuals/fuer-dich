/* Gruppenschutz für alle Apps. Der Gruppencode ist das Geheimnis einer Gruppe.
   Einbau in index.html direkt nach zoomsperre.js, VOR app.js, nicht defer:
   <script src="gruppe.js" data-app="habit" data-key="habit.v1" data-name="Habit-Tracker"></script>
   data-app = Name der App in der Datenbank (gruppen_apps), data-key = Speicher-Schlüssel der App.
   Auf dem Gerät gibt es mehrere Gruppen; die aktive Gruppe steht im Speicher-Schlüssel der App.
   Der Abgleich beim Start läuft vor der App, damit die App nie mit veralteten Standardwerten überschreibt.
   Vor jedem Hochladen wird der Stand der Gruppe geholt und zusammengeführt. Warum: sonst überschreibt das zuletzt speichernde Gerät die anderen. */
(function () {
  const s = document.currentScript;
  const APP = s.dataset.app, KEY = s.dataset.key, NAME = s.dataset.name || APP;
  const URL = 'https://xgutbeabqmyvmvlgqlwu.supabase.co';
  const ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhndXRiZWFicW15dm12bGdxbHd1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU0NTU4NzQsImV4cCI6MjExMTAzMTg3NH0.7xUAuYSlz3t0sr4G76weo1ACmIJxr2Y1sZAoR5Ya9-E';
  const LISTE_K = 'gruppe.' + APP + '.liste', AKTIV_K = 'gruppe.' + APP + '.aktiv', OFFEN_K = 'gruppe.' + APP + '.offen', ALT_K = 'gruppe.' + APP, BASIS_K = 'gruppe.' + APP + '.basis', SENDUNG_K = 'gruppe.' + APP + '.sendung';
  const eingang = Storage.prototype.setItem;
  let bereit = false, fertig = false, timer = null;
  let seite = null;      // was die laufende App im Kopf hat; der Speicher kann schon mehr enthalten (andere Geräte, Jarvis)
  let fernStand = null;  // zuletzt gesehener Stand der Gruppe
  let spur = [];         // Kennungen der letzten Speicherungen in der Gruppe, vom letzten holen()

  const lesen = (k, vorgabe) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? vorgabe : v; } catch (e) { return vorgabe; } };
  const liste = () => lesen(LISTE_K, []);
  const aktivCode = () => localStorage.getItem(AKTIV_K);
  const aktiv = () => liste().find((g) => g.code === aktivCode()) || null;
  const merken = (l, code) => {
    eingang.call(localStorage, LISTE_K, JSON.stringify(l));
    if (code) eingang.call(localStorage, AKTIV_K, code); else localStorage.removeItem(AKTIV_K);
  };
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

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
  // Heute-Einträge für die Gruppe (Cockpit „Heute“): die nächsten drei Tage und Geschenke
  const feedVon = (roh) => {
    try {
      const d = JSON.parse(roh), pad = n => String(n).padStart(2, '0'), n = new Date(), F = 'Nächste Tage und Geschenke';
      const tag = n.getFullYear() + '-' + pad(n.getMonth() + 1) + '-' + pad(n.getDate());
      const bis = k => Math.round((new Date(k + 'T12:00:00') - new Date(tag + 'T12:00:00')) / 86400000);
      const naechstes = x => { let t = x.date; if (x.yearly && t < tag) { t = n.getFullYear() + t.slice(4); if (t < tag) t = (n.getFullYear() + 1) + t.slice(4); } return { name: x.name, t }; };
      const liste = [...(d.days || []), ...(d.gifts || [])].filter(x => x.date).map(naechstes).filter(x => x.t >= tag).sort((a, b) => a.t.localeCompare(b.t)).slice(0, 3);
      return { funktionen: [F], heute: liste.map(x => ({ funktion: F, titel: x.name, zeit: x.t + 'T08:00:00', details: bis(x.t) === 0 ? 'heute' : 'in ' + bis(x.t) + ' Tagen' })) };
    } catch (e) { return {}; }
  };
  // ---- Zusammenführen: Anfang (gleicher Block in gruppe.js aller Gruppen-Apps und in Jarvis/heute-apps.js, nur gemeinsam ändern) ----
  // Drei Stände: basis = zuletzt gemeinsamer Stand, lokal = dieses Gerät, fern = Gruppe. Jede Seite behält ihre Änderungen, auch Löschungen.
  // Haben beide dasselbe Feld geändert, gilt dieses Gerät; gelöscht gegen geändert: das Geänderte bleibt.
  // Lange Texte (Fotos) werden beim Vergleich durch einen Prüfwert ersetzt, damit die gemerkte Basis klein bleibt.
  const pruefwert = (t) => {
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    return '\u0001' + t.length + '.' + (a >>> 0).toString(36) + '.' + (b >>> 0).toString(36);
  };
  const zerlegen = (roh, lang) => {
    if (roh == null) return undefined;
    try { return JSON.parse(roh, (k, v) => { if (typeof v !== 'string' || v.length <= 300) return v; const p = pruefwert(v); lang.set(p, v); return p; }); } catch (e) { return undefined; }
  };
  const mischen = (basis, lokal, fern) => {
    if (lokal === fern) return lokal;
    const lang = new Map(), texte = new WeakMap();
    const obj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
    const S = (v) => { // Text zum Vergleichen, unabhängig von der Reihenfolge der Felder
      if (v === undefined) return '';
      if (v === null || typeof v !== 'object') return JSON.stringify(v);
      let t = texte.get(v);
      if (!t) { t = Array.isArray(v) ? '[' + v.map(S).join() + ']' : '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + S(v[k])).join() + '}'; texte.set(v, t); }
      return t;
    };
    const eins = (b, l, f) => {
      const sb = S(b), sl = S(l), sf = S(f);
      if (sl === sf || sf === sb) return l;
      if (sl === sb) return f;
      if (l === undefined) return f;
      if (f === undefined) return l;
      if (Array.isArray(l) && Array.isArray(f)) return listen(Array.isArray(b) ? b : [], l, f);
      if (obj(l) && obj(f)) {
        const alt = obj(b) ? b : {}, neu = {};
        new Set([...Object.keys(f), ...Object.keys(l)]).forEach((k) => { const v = eins(alt[k], l[k], f[k]); if (v !== undefined) neu[k] = v; });
        return neu;
      }
      if (b === undefined && typeof l === 'boolean' && typeof f === 'boolean') return l || f; // auf beiden neu: Haken bleibt
      return l;
    };
    const listen = (b, l, f) => {
      // Einträge erkennen: am ersten Feld, das in allen drei Listen eindeutig ist, sonst am ganzen Inhalt
      const alle = [b, l, f];
      const feld = alle.every((a) => a.every(obj)) && ['id', 't', 'verfall', 'name'].find((n) => alle.every((a) => a.every((x) => x[n] != null) && new Set(a.map((x) => String(x[n]))).size === a.length));
      const karte = (a) => {
        const zahl = {}, m = new Map();
        a.forEach((x) => { const s = feld ? String(x[feld]) : S(x); if (!feld) zahl[s] = (zahl[s] || 0) + 1; m.set(feld ? s : s + '#' + zahl[s], x); });
        return m;
      };
      const mb = karte(b), ml = karte(l), mf = karte(f);
      const kl = [...ml.keys()], kf = [...mf.keys()], kb = [...mb.keys()];
      // Reihenfolge: die eigene, wenn hier umsortiert wurde, sonst die der Gruppe; Neues der anderen Seite hinter seinen Vorgänger
      const umsortiert = kl.filter((k) => mb.has(k)).join('\n') !== kb.filter((k) => ml.has(k)).join('\n');
      const [haupt, neben] = umsortiert ? [kl, kf] : [kf, kl];
      const folge = haupt.slice(), drin = new Set(haupt);
      neben.forEach((k, i) => { if (!drin.has(k)) { folge.splice(i ? folge.indexOf(neben[i - 1]) + 1 : 0, 0, k); drin.add(k); } });
      return folge.map((k) => eins(mb.get(k), ml.get(k), mf.get(k))).filter((x) => x !== undefined);
    };
    const b = zerlegen(basis, lang), l = zerlegen(lokal, lang), f = zerlegen(fern, lang);
    if (l === undefined) return fern;
    if (f === undefined) return lokal;
    const sb = S(b), sl = S(l), sf = S(f);
    if (sl === sf || sf === sb) return lokal;
    if (sl === sb) return fern;
    return JSON.stringify(eins(b, l, f), (k, v) => (typeof v === 'string' && lang.has(v) ? lang.get(v) : v));
  };
  const klein = (roh) => { const v = zerlegen(roh, new Map()); return v === undefined ? roh : JSON.stringify(v); };
  // ---- Zusammenführen: Ende ----

  // Ist der Speicher voll, geben die gemerkten Basis-Stände Platz frei: die Daten selbst gehen vor.
  const ablegen = (k, v) => {
    try { eingang.call(localStorage, k, v); }
    catch (e) {
      Object.keys(localStorage).filter((x) => /^gruppe\..+\.(basis|sendung)$/.test(x)).forEach((x) => localStorage.removeItem(x));
      eingang.call(localStorage, k, v);
    }
  };
  // Basis = letzter mit der Gruppe gemeinsamer Stand, mit dem Code davor, damit nie die Basis einer anderen Gruppe gilt.
  // Sendung = Kennung des letzten eigenen Speicherns und der Gruppenstand davor. Die Gruppe führt die Kennungen als „spur“ mit.
  // Fehlt die eigene dort, kam sie nicht an oder ein anderes Gerät hat im selben Augenblick gespeichert: dann gilt der Stand davor.
  const basisVon = (code) => { const v = localStorage.getItem(BASIS_K); return v && v.startsWith(code + '|') ? v.slice(code.length + 1) : null; };
  const basisSetzen = (code, roh, sendung) => {
    fernStand = klein(roh);
    try {
      if (sendung) eingang.call(localStorage, SENDUNG_K, JSON.stringify(sendung)); else localStorage.removeItem(SENDUNG_K);
      eingang.call(localStorage, BASIS_K, code + '|' + fernStand);
    } catch (e) { localStorage.removeItem(BASIS_K); localStorage.removeItem(SENDUNG_K); }
  };
  const ueberholt = (code) => { const x = lesen(SENDUNG_K, null); return x && x.code === code && !spur.includes(x.id) ? x : null; }; // erst nach holen()
  const hochladen = (code) => {
    const lokal = localStorage.getItem(KEY);
    if (lokal == null || !code) return;
    const fern = holen(code), alt = ueberholt(code);
    const roh = fern == null ? lokal : mischen(alt ? alt.vor : basisVon(code), lokal, fern);
    if (roh !== lokal) ablegen(KEY, roh);
    const id = Math.random().toString(36).slice(2, 10);
    basisSetzen(code, roh, { code: code, id: id, vor: fern == null ? null : klein(fern) });
    rpc('grp_speichern', { p_code: code, p_app: APP, p_data: Object.assign({ roh: roh, spur: spur.concat(id).slice(-200) }, feedVon(roh)) });
    eingang.call(localStorage, OFFEN_K, '0');
  };
  const offeneUebertragen = () => { if (aktivCode() && localStorage.getItem(OFFEN_K) === '1') hochladen(aktivCode()); };
  // Stand einer Gruppe holen, ohne etwas zu ändern (null = Gruppe hat noch keinen Stand).
  const holen = (code) => {
    const z = rpc('grp_lesen', { p_code: code, p_app: APP });
    const zeile = z && z[0];
    spur = zeile && zeile.data && Array.isArray(zeile.data.spur) ? zeile.data.spur : [];
    return zeile && zeile.data && typeof zeile.data.roh === 'string' ? zeile.data.roh : null;
  };
  const anwenden = (roh, code) => {
    if (roh == null) { localStorage.removeItem(KEY); localStorage.removeItem(BASIS_K); localStorage.removeItem(SENDUNG_K); return; }
    if (localStorage.getItem(KEY) !== roh) ablegen(KEY, roh);
    basisSetzen(code, roh);
  };

  // Jede Änderung am Speicher der App geht in die aktive Gruppe (kurz verzögert).
  // Schreibvorgänge der App beim Laden (vor DOMContentLoaded) zählen nicht als Änderung.
  Storage.prototype.setItem = function (k, v) {
    if (this !== localStorage || k !== KEY) return eingang.call(this, k, v);
    // Steht im Speicher mehr, als die App kennt (gerade zusammengeführt oder in Jarvis abgehakt), nur ihre Änderung übernehmen.
    const da = localStorage.getItem(KEY), wert = String(v);
    ablegen(KEY, da === null || da === seite ? wert : mischen(seite, wert, da));
    seite = wert;
    if (aktiv() && bereit && fertig) {
      eingang.call(localStorage, OFFEN_K, '1');
      clearTimeout(timer);
      timer = setTimeout(() => { try { hochladen(aktivCode()); } catch (e) {} }, 1200);
    }
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && timer) { clearTimeout(timer); timer = null; try { offeneUebertragen(); } catch (e) {} }
    if (!document.hidden) nachsehen();
  });
  window.addEventListener('pageshow', (e) => { if (e.persisted) nachsehen(); });

  // Zurück in der App: Offenes senden, sonst nachsehen, ob die Gruppe weiter ist. Gibt es Neues, einmal neu laden,
  // aber nie mitten in einer Eingabe oder einem offenen Fenster (dann beim nächsten Mal; verloren geht nichts).
  // Eine App kann mit window.gruppeBeschaeftigt = () => true selbst sagen, dass gerade nicht neu geladen werden soll.
  const getippt = new Set();
  document.addEventListener('input', (e) => getippt.add(e.target), true);
  const beschaeftigt = () => {
    const a = document.activeElement;
    if (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return true;
    if (window.gruppeBeschaeftigt && window.gruppeBeschaeftigt()) return true;
    const flaeche = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 ? r : null; };
    if ([...getippt].some((el) => el.isConnected && /^(INPUT|TEXTAREA)$/.test(el.tagName) && !/^(checkbox|radio|range|file)$/.test(el.type) && el.value && flaeche(el))) return true;
    return [...document.querySelectorAll('dialog[open],[role="dialog"],.sheet,.overlay,.hh-back,#gruppe-fenster')]
      .some((el) => { const r = flaeche(el); return r && r.bottom > 0 && r.top < window.innerHeight; });
  };
  let siehtNach = false;
  const nachsehen = async () => {
    const code = aktivCode();
    if (siehtNach || !aktiv() || !bereit || !fertig) return;
    siehtNach = true;
    try {
      if (localStorage.getItem(OFFEN_K) === '1') hochladen(code);
      else {
        const r = await fetch(URL + '/rest/v1/rpc/grp_lesen', { method: 'POST', cache: 'no-store', body: JSON.stringify({ p_code: code, p_app: APP }),
          headers: { apikey: ANON, Authorization: 'Bearer ' + ANON, 'Content-Type': 'application/json' } });
        if (!r.ok) return;
        const z = await r.json(), roh = z && z[0] && z[0].data && z[0].data.roh;
        // Inzwischen etwas eingetragen oder gewechselt: das normale Speichern führt zusammen
        if (typeof roh !== 'string' || aktivCode() !== code || localStorage.getItem(OFFEN_K) === '1') return;
        if (klein(roh) !== fernStand && !document.hidden && !beschaeftigt()) return location.reload(); // der Start holt den neuen Stand
      }
      if (localStorage.getItem(KEY) !== seite && !document.hidden && !beschaeftigt()) location.reload();
    } catch (e) { /* offline: beim nächsten Mal */ }
    finally { siehtNach = false; }
  };

  // Alte Speicherform (eine Gruppe je App) übernehmen.
  const alt = lesen(ALT_K, null);
  if (alt && alt.code && liste().length === 0) merken([alt], alt.code);
  localStorage.removeItem(ALT_K);
  if (!aktiv() && liste().length) merken(liste(), liste()[0].code);

  // Start vor der App: offene Änderungen hochladen, sonst den Stand der aktiven Gruppe holen.
  if (aktiv()) {
    try {
      if (localStorage.getItem(OFFEN_K) === '1') hochladen(aktivCode());
      else { const roh = holen(aktivCode()); if (roh == null || ueberholt(aktivCode())) hochladen(aktivCode()); else anwenden(roh, aktivCode()); }
    } catch (e) { /* offline: die App läuft mit dem Stand auf dem Gerät weiter */ }
    bereit = true;
  }
  seite = localStorage.getItem(KEY);

  // ---- Aktionen (am Ende jeweils Neuladen, damit die App den Stand neu liest) ----
  const erstGruppe = () => liste().length === 0;
  const anlegen = (name) => {
    offeneUebertragen();
    const erste = erstGruppe();
    const z = rpc('grp_create', { p_name: name })[0];
    merken([...liste(), { code: z.code, name: z.name }], z.code);
    bereit = true;
    if (erste) hochladen(z.code); // erste Gruppe: der Stand auf diesem Gerät kommt hinein
    else { anwenden(null); eingang.call(localStorage, OFFEN_K, '0'); } // weitere Gruppe startet leer
    return z.code;
  };
  const beitreten = (code) => {
    offeneUebertragen();
    const erste = erstGruppe();
    const z = rpc('grp_beitreten', { p_code: code })[0];
    if (!z) throw new Error('Der Gruppencode stimmt nicht.');
    const roh = holen(code);
    merken([...liste().filter((g) => g.code !== code), { code: code, name: z.name }], code);
    bereit = true;
    if (roh != null) anwenden(roh, code);
    else if (erste) hochladen(code);
    else anwenden(null);
    eingang.call(localStorage, OFFEN_K, '0');
    return code;
  };
  const wechseln = (code) => {
    offeneUebertragen();
    const roh = holen(code); // erst holen: scheitert das, bleibt alles wie vorher
    merken(liste(), code);
    anwenden(roh, code);
    eingang.call(localStorage, OFFEN_K, '0');
  };
  const austreten = (code) => {
    try { if (code === aktivCode()) offeneUebertragen(); } catch (e) {}
    const rest = liste().filter((g) => g.code !== code);
    if (code !== aktivCode()) { merken(rest, aktivCode()); return; }
    if (!rest.length) { merken([], null); anwenden(null); eingang.call(localStorage, OFFEN_K, '0'); return; }
    const roh = holen(rest[0].code);
    merken(rest, rest[0].code);
    anwenden(roh, rest[0].code);
    eingang.call(localStorage, OFFEN_K, '0');
  };

  // ---- Oberfläche ----
  // data-modus="konto": Einzel-App (man arbeitet meist allein), Wortlaut „Account“. Sonst Gruppen-App (Zusammenarbeit), Wortlaut „Gruppe“.
  // Technisch ist beides dasselbe: ein Code, unter dem der Stand in der Datenbank liegt und auf jedem Gerät geholt werden kann.
  const KONTO = s.dataset.modus === 'konto';
  const W = KONTO ? {
    knopf: '🔑 Account', aria: 'Account und Account-Code',
    aktiv: 'Aktiver Account', liste: 'Deine Accounts auf diesem Gerät', neu: 'Neuen Account erstellen',
    neuNeu: 'Neuer Account erstellen', platz: 'Name, z. B. dein Vorname', leer: 'Noch kein Account auf diesem Gerät.',
    startLeer: 'Der neue Account startet leer.', uebernehmen: 'Der Stand auf diesem Gerät wird in den neuen Account übernommen.',
    anlegen: 'Account erstellen', beitreten: 'Mit Account-Code anmelden', beitrittTitel: 'Mit Account-Code anmelden', austreten: 'Abmelden',
    bestaetigung: (n) => 'Account „' + n + '“ von diesem Gerät abmelden? Der Account bleibt gespeichert, du kommst mit dem Account-Code wieder hinein.',
    namePflicht: 'Bitte einen Namen eingeben.', codePflicht: 'Bitte den Account-Code eingeben.', codeFalsch: 'Der Account-Code stimmt nicht.',
    torText: 'Diese App speichert deine Sachen in deinem eigenen Account. Erstelle einen Account oder melde dich mit deinem Account-Code an, um auf jedem Gerät weiterzumachen.',
    torName: 'Name deines Accounts', angelegt: 'Account erstellt', angelegtText: 'Notiere dir diesen Account-Code. Damit meldest du dich auf anderen Geräten an.',
    anlegenFehler: 'Der Account konnte nicht erstellt werden. Ist das Netz da?', beitrittFehler: 'Der Account-Code stimmt nicht oder das Netz fehlt.'
  } : {
    knopf: '🔑 Code', aria: 'Gruppen und Gruppencode',
    aktiv: 'Aktive Gruppe', liste: 'Deine Gruppen auf diesem Gerät', neu: 'Neue Gruppe anlegen',
    platz: 'Name, z. B. Urlaub Juli', leer: 'Noch keine Gruppe auf diesem Gerät.',
    startLeer: 'Die neue Gruppe startet leer.', uebernehmen: 'Der Stand auf diesem Gerät wird in die neue Gruppe übernommen.',
    anlegen: 'Neue Gruppe anlegen', beitreten: 'Gruppe beitreten', beitrittTitel: 'Gruppe beitreten', austreten: 'Austreten',
    bestaetigung: (n) => 'Gruppe „' + n + '“ von diesem Gerät entfernen? Die Gruppe bleibt für die anderen bestehen.',
    namePflicht: 'Bitte einen Namen eingeben.', codePflicht: 'Bitte den Gruppencode eingeben.', codeFalsch: 'Der Gruppencode stimmt nicht.',
    torText: 'Diese App gehört zu einer Gruppe. Lege eine neue Gruppe an oder tritt mit einem Gruppencode bei.',
    torName: 'Name der Gruppe', angelegt: 'Gruppe angelegt', angelegtText: 'Notiere dir diesen Code. Damit treten andere Geräte bei.',
    anlegenFehler: 'Die Gruppe konnte nicht angelegt werden. Ist das Netz da?', beitrittFehler: 'Der Gruppencode stimmt nicht oder das Netz fehlt.'
  };
  const stil = document.createElement('style');
  // Jede App bekommt am Tor ihre eigene Farbe (theme-color der Seite)
  const FARBE = (document.querySelector('meta[name="theme-color"]') || {}).content || '#3b4a6b';
  stil.textContent = ':root{--tor:' + FARBE + '}' +
    '#gruppe-tor{position:fixed;inset:0;z-index:99999;background:radial-gradient(120% 70% at 50% 0%,color-mix(in srgb,var(--tor) 62%,#10131c),transparent 70%),#0c0e14;color:#f5f5f5;font:16px -apple-system,system-ui,sans-serif;display:flex;padding:calc(env(safe-area-inset-top,0px) + 20px) 20px calc(env(safe-area-inset-bottom,0px) + 20px);overflow:auto;box-sizing:border-box}' +
    '#gruppe-tor .gruppe-karte{margin:auto;max-height:none;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.1);border-radius:24px;padding:26px 22px;box-shadow:0 24px 60px rgba(0,0,0,.45);text-align:center;animation:tor-rein .35s ease-out}' +
    '#gruppe-tor h2{font-size:24px;letter-spacing:-.3px}' +
    '#gruppe-tor p{font-size:14px}' +
    '#gruppe-tor input{text-align:center}' +
    '.tor-symbol{width:76px;height:76px;border-radius:20px;margin:0 auto 2px;box-shadow:0 10px 26px color-mix(in srgb,var(--tor) 55%,rgba(0,0,0,.6))}' +
    '.tor-oder{display:flex;align-items:center;gap:10px;font-size:12px;opacity:.55;text-transform:uppercase;letter-spacing:1px}' +
    '.tor-oder::before,.tor-oder::after{content:"";flex:1;height:1px;background:currentColor;opacity:.4}' +
    '@keyframes tor-rein{from{opacity:0;transform:translateY(12px)}}' +
    '@media (prefers-reduced-motion:reduce){#gruppe-tor .gruppe-karte{animation:none}}' +
    '.gruppe-karte{width:100%;max-width:360px;display:grid;gap:12px;background:#1c1f2e;color:#f5f5f5;padding:20px;border-radius:16px;font:15px -apple-system,system-ui,sans-serif;max-height:90vh;overflow:auto;box-sizing:border-box}' +
    '.gruppe-karte h2{margin:0;font-size:20px}' +
    '.gruppe-karte h3{margin:6px 0 0;font-size:14px;opacity:.7;font-weight:600}' +
    '.gruppe-karte p{margin:0;opacity:.8;font-size:13px;line-height:1.4}' +
    '.gruppe-karte input{font:inherit;padding:11px;border-radius:10px;border:1px solid #444;background:#111;color:inherit;width:100%;box-sizing:border-box}' +
    '.gruppe-karte input.code{text-transform:uppercase}' +
    '.gruppe-karte button{font:inherit;min-height:46px;padding:11px;border-radius:12px;border:0;background:color-mix(in srgb,var(--tor) 28%,#fff);color:#10131c;font-weight:650;width:100%;cursor:pointer;transition:transform .08s,filter .15s}' +
    '.gruppe-karte button:active{transform:scale(.97)}' +
    '.gruppe-karte input:focus-visible,.gruppe-karte button:focus-visible{outline:2px solid color-mix(in srgb,var(--tor) 40%,#fff);outline-offset:2px}' +
    '.gruppe-karte button.zart{background:transparent;color:#f5f5f5;border:1px solid #555;font-weight:500}' +
    '.gruppe-karte .zeile{display:flex;align-items:center;gap:8px;padding:10px;border:1px solid #333;border-radius:10px}' +
    '.gruppe-karte .zeile .na{flex:1;min-width:0}' +
    '.gruppe-karte .zeile .na small{display:block;opacity:.6;font-size:12px}' +
    '.gruppe-karte .zeile button{width:auto;padding:7px 10px;font-size:13px}' +
    '.gruppe-karte .code-gross{font-size:26px;letter-spacing:2px;text-align:center;font-weight:700;padding:12px;border:1px dashed #888;border-radius:10px;user-select:all}' +
    '.gruppe-karte .fehler{color:#ff8a8a;font-size:13px;min-height:1em}' +
    '#gruppe-code-knopf{position:absolute;top:calc(env(safe-area-inset-top,0px) + 48px);right:8px;z-index:9000;font:600 13px -apple-system,system-ui,sans-serif;padding:6px 10px;border-radius:999px;border:1px solid rgba(128,128,128,.5);background:rgba(20,20,20,.75);color:#f5f5f5;opacity:.85}' +
    '#gruppe-code-knopf::after{content:"";position:absolute;inset:-5px -4px}' +
    '#gruppe-fenster{position:fixed;inset:0;z-index:99998;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:20px;box-sizing:border-box}';
  document.head.appendChild(stil);

  const tor = (inhalt, id) => {
    let el = document.getElementById(id);
    if (!el) { el = document.createElement('div'); el.id = id; document.body.appendChild(el); }
    el.innerHTML = '<div class="gruppe-karte">' + inhalt + '</div>';
    return el;
  };

  // Gruppen-Fenster: aktive Gruppe, Liste, neu anlegen, beitreten.
  const fenster = () => {
    const el = tor(zeigeInhalt(), 'gruppe-fenster');
    el.onclick = (e) => { if (e.target === el) el.remove(); };
    verdrahte(el);
  };
  const zeigeInhalt = (fehlerText) => {
    const a = aktiv();
    const l = liste();
    const zeilen = l.map((g) => {
      const ist = g.code === aktivCode();
      return '<div class="zeile"><div class="na">' + esc(g.name) + '<small>' + esc(g.code) + (ist ? ' · aktiv' : '') + '</small></div>' +
        (ist ? '' : '<button data-aktion="wechseln" data-code="' + esc(g.code) + '">Wechseln</button>') +
        '<button class="zart" data-aktion="austreten" data-code="' + esc(g.code) + '">' + W.austreten + '</button></div>';
    }).join('');
    return '<h2>' + esc(NAME) + '</h2>' +
      (a ? '<p>' + W.aktiv + ': <b>' + esc(a.name) + '</b></p><div class="code-gross">' + esc(a.code) + '</div>' : '<p>' + W.leer + '</p>') +
      (zeilen ? '<h3>' + W.liste + '</h3>' + zeilen : '') +
      '<h3>' + W.neu + '</h3>' +
      '<input id="g-name" placeholder="' + W.platz + '" maxlength="40" autocomplete="off">' +
      '<p>' + (l.length ? W.startLeer : W.uebernehmen) + '</p>' +
      '<button data-aktion="anlegen">' + W.anlegen + '</button>' +
      '<h3>' + W.beitrittTitel + '</h3>' +
      '<input id="g-code" class="code" placeholder="ABCD-EFGH" autocomplete="off" spellcheck="false">' +
      '<button data-aktion="beitreten">' + W.beitreten + '</button>' +
      '<div class="fehler" id="g-fehler">' + esc(fehlerText || '') + '</div>' +
      '<button class="zart" data-aktion="zu">Schließen</button>';
  };
  const verdrahte = (el) => {
    const fehler = (t) => { const f = el.querySelector('#g-fehler'); if (f) f.textContent = t; };
    const meldung = (e) => (e && e.message === 'Der Gruppencode stimmt nicht.' ? W.codeFalsch : e && e.message && e.message !== 'fehler' ? e.message : 'Das hat gerade nicht geklappt. Ist das Netz da?');
    el.querySelectorAll('[data-aktion]').forEach((b) => {
      b.onclick = () => {
        const aktion = b.dataset.aktion, code = b.dataset.code;
        try {
          if (aktion === 'zu') return el.remove();
          if (aktion === 'anlegen') {
            const name = el.querySelector('#g-name').value.trim();
            if (!name) return fehler(W.namePflicht);
            anlegen(name); return location.reload();
          }
          if (aktion === 'beitreten') {
            const c = el.querySelector('#g-code').value.trim().toUpperCase();
            if (!c) return fehler(W.codePflicht);
            beitreten(c); return location.reload();
          }
          if (aktion === 'wechseln') { wechseln(code); return location.reload(); }
          if (aktion === 'austreten') {
            const g = liste().find((x) => x.code === code);
            if (!window.confirm(W.bestaetigung(g ? g.name : code))) return;
            austreten(code); return location.reload();
          }
        } catch (e) { fehler(meldung(e)); }
      };
    });
  };

  // Gerät ohne Gruppe: das Tor.
  const torOhneGruppe = () => {
    const el = tor('<img class="tor-symbol" src="icons/icon-192.png" alt="" onerror="this.remove()"><h2>' + esc(NAME) + '</h2>' +
      '<p>' + W.torText + '</p>' +
      '<input id="g-name" placeholder="' + W.torName + '" maxlength="40" autocomplete="off">' +
      '<button data-aktion="anlegen">' + W.anlegen + '</button>' +
      '<div class="tor-oder">oder</div>' +
      '<input id="g-code" class="code" placeholder="ABCD-EFGH" autocomplete="off" spellcheck="false">' +
      '<button class="zart" data-aktion="beitreten">' + W.beitreten + '</button>' +
      '<div class="fehler" id="g-fehler" role="alert"></div>', 'gruppe-tor');
    const fehler = (t) => { el.querySelector('#g-fehler').textContent = t; };
    el.querySelector('[data-aktion="anlegen"]').onclick = () => {
      const name = el.querySelector('#g-name').value.trim();
      if (!name) return fehler(W.namePflicht);
      try {
        const code = anlegen(name);
        el.querySelector('.gruppe-karte').innerHTML = '<h2>' + W.angelegt + '</h2><p>' + W.angelegtText + '</p>' +
          '<div class="code-gross">' + esc(code) + '</div><button id="g-weiter">Weiter</button>';
        el.querySelector('#g-weiter').onclick = () => location.reload();
      } catch (e) { fehler(W.anlegenFehler); }
    };
    el.querySelector('[data-aktion="beitreten"]').onclick = () => {
      const code = el.querySelector('#g-code').value.trim().toUpperCase();
      if (!code) return fehler(W.codePflicht);
      try { beitreten(code); location.reload(); }
      catch (e) { fehler(e.message === 'Der Gruppencode stimmt nicht.' ? W.codeFalsch : W.beitrittFehler); }
    };
  };

  const knopf = () => {
    const b = document.createElement('button');
    b.id = 'gruppe-code-knopf';
    b.textContent = W.knopf;
    b.setAttribute('aria-label', W.aria);
    b.onclick = fenster;
    document.body.appendChild(b);
  };

  document.addEventListener('DOMContentLoaded', () => {
    fertig = true;
    if (!aktiv()) torOhneGruppe(); else knopf();
  });
  window.gruppeVergessen = () => { localStorage.removeItem(LISTE_K); localStorage.removeItem(AKTIV_K); localStorage.removeItem(OFFEN_K); localStorage.removeItem(BASIS_K); localStorage.removeItem(SENDUNG_K); location.reload(); };
})();
