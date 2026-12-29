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
  const LISTE_K = 'gruppe.' + APP + '.liste', AKTIV_K = 'gruppe.' + APP + '.aktiv', OFFEN_K = 'gruppe.' + APP + '.offen', ALT_K = 'gruppe.' + APP;
  const eingang = Storage.prototype.setItem, schreib = (k, v) => eingang.call(localStorage, k, v);
  let bereit = false, fertig = false, timer = null;
  let seite = null;      // was die laufende App im Kopf hat; der Speicher kann schon mehr enthalten (andere Geräte, Jarvis)
  let fernStand = null;  // zuletzt gesehener Stand der Gruppe
  // Was die App ohne Account von selbst schreibt (Vorgabewerte), gilt beim Anmelden nicht als eigene Daten
  const FRISCH_K = 'gruppe.' + APP + '.frisch', startLeer = localStorage.getItem(KEY) === null;

  const lesen = (k, vorgabe) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? vorgabe : v; } catch (e) { return vorgabe; } };
  const liste = () => lesen(LISTE_K, []);
  const aktivCode = () => localStorage.getItem(AKTIV_K);
  const aktiv = () => liste().find((g) => g.code === aktivCode()) || null;
  const merken = (l, code) => {
    eingang.call(localStorage, LISTE_K, JSON.stringify(l));
    if (code) eingang.call(localStorage, AKTIV_K, code); else localStorage.removeItem(AKTIV_K);
  };
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Codes sehen aus wie ABC-DEF-GHJ; ohne Bindestriche oder mit Leerzeichen getippt gelten sie auch
  const codeAus = (t) => { const s = t.toUpperCase().replace(/[^A-Z0-9]/g, ''); return s.length === 9 ? s.replace(/(...)(...)(...)/, '$1-$2-$3') : t.trim().toUpperCase(); };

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
  const obj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const mischen = (basis, lokal, fern) => {
    const lang = new Map(), texte = new WeakMap();
    const S = (v) => { // Text zum Vergleichen, unabhängig von der Reihenfolge der Felder
      if (v === undefined) return '';
      if (v === null || typeof v !== 'object') return JSON.stringify(v);
      let t = texte.get(v);
      if (!t) { t = Array.isArray(v) ? '[' + v.map(S).join() + ']' : '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + S(v[k])).join() + '}'; texte.set(v, t); }
      return t;
    };
    // Habit-Zähler (log/<Tag>/<Routine>, mehr als ein Haken): Beide Seiten haben gezählt, also zählen beide Änderungen
    let zaehlt = null;
    // Ebenso Summen, auf die nur draufgezahlt wird: Sparziele (goals/saved, Finanzrechner) und Rauchfreis „Lust überstanden“ (lust)
    let summen = false;
    const summe = (p) => summen && /^(\/goals(\/\*(\/saved)?)?|\/lust)?$/.test(p);
    const zaehler = (p) => summe(p) || zaehlt && (p === '' || p === '/log' || /^\/log\/[^/]+$/.test(p) || (/^\/log\/[^/]+\/[^/]+$/.test(p) && zaehlt.has(p.split('/')[3])));
    const eins = (b, l, f, p) => {
      const sb = S(b), sl = S(l), sf = S(f);
      if (sf === sb) return l;
      if (sl === sf && !zaehler(p)) return l;
      if (sl === sb) return f;
      if (summe(p) && [b, l, f].every((x) => typeof x === 'number')) return Math.max(0, Math.round((l + f - b) * 100) / 100);
      if (zaehler(p) && !summe(p) && [b, l, f].every((x) => x === undefined || typeof x === 'number')) return Math.max(0, (l || 0) + (f || 0) - (b || 0)) || undefined;
      if (l === undefined) return f;
      if (f === undefined) return l;
      // Bestwert im Quiz (Agenten-Fabrik): das bessere Ergebnis gilt
      if (p === '' && l.alle > 0 && f.alle > 0) return f.n / f.alle > l.n / l.alle ? f : l;
      // Feste Plätze (Finanzrechner: Name 1 und Name 2) einzeln vergleichen
      if (/\/names$/.test(p) && [b, l, f].every((x) => Array.isArray(x) && x.length === l.length)) return l.map((x, i) => eins(b[i], x, f[i], p + '/' + i));
      if (Array.isArray(l) && Array.isArray(f)) return listen(Array.isArray(b) ? b : [], l, f, p);
      if (obj(l) && obj(f)) {
        // Zwei verschiedene Dinge am selben Platz (z. B. Tagesaufgabe): nicht mischen. Der neuere Tag gilt, dann das Erledigte, dann dieses Gerät
        if (l.id != null && f.id != null && l.id !== f.id) {
          if (typeof l.date === 'string' && typeof f.date === 'string' && l.date !== f.date) return l.date > f.date ? l : f;
          return f.done && !l.done ? f : l;
        }
        const alt = obj(b) ? b : {}, neu = {};
        new Set([...Object.keys(f), ...Object.keys(l)]).forEach((k) => { const v = eins(alt[k], l[k], f[k], p + '/' + k); if (v !== undefined) neu[k] = v; });
        return neu;
      }
      if (b === undefined && typeof l === 'boolean' && typeof f === 'boolean') return l || f; // auf beiden neu: Haken bleibt
      return l;
    };
    const listen = (b, l, f, p) => {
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
      return folge.map((k) => eins(mb.get(k), ml.get(k), mf.get(k), p + '/*')).filter((x) => x !== undefined);
    };
    const b = zerlegen(basis, lang), l = zerlegen(lokal, lang), f = zerlegen(fern, lang);
    if (l === undefined) return fern;
    if (f === undefined) return lokal;
    if (b !== undefined && obj(l.log) && Array.isArray(l.routines)) zaehlt = new Set(l.routines.filter((r) => obj(r) && (r.limit || r.ziel > 1)).map((r) => String(r.id)));
    summen = obj(b) && (Array.isArray(l.goals) || typeof l.lust === 'number');
    const sb = S(b), sl = S(l), sf = S(f);
    if (sf === sb || (sl === sf && !zaehler(''))) return lokal;
    if (sl === sb) return fern;
    return JSON.stringify(eins(b, l, f, ''), (k, v) => (typeof v === 'string' && lang.has(v) ? lang.get(v) : v));
  };
  const klein = (roh) => { const v = zerlegen(roh, new Map()); return v === undefined ? roh : JSON.stringify(v); };
  // ---- Verlauf ----
  // Verlauf = die letzten Stände dieses Geräts je App (gruppe.<App>.verlauf), jeder mit Kennung. Die Gruppe führt mit, welche Kennungen
  // in ihrem Stand stecken: „spur“ = die letzten 200, „uhr“ = je Gerät die jüngste (reicht beliebig weit zurück).
  // Basis zum Zusammenführen ist der jüngste eigene Stand, den die Gruppe kennt. Warum mehrere: Ein hängendes Gerät kann auch
  // mehrere Speicherungen von hier überschreiben. Fehlt der Gruppe die jüngste eigene Kennung, wird neu zusammengeführt und gesendet.
  const fernVon = (z) => {
    const d = (z && z[0] && z[0].data) || {};
    return { roh: typeof d.roh === 'string' ? d.roh : null, spur: Array.isArray(d.spur) ? d.spur : [], uhr: obj(d.uhr) ? d.uhr : {} };
  };
  const kennt = (d, id) => { // Kennung = Gerät.Zeit; ohne Kennung (alter Stand) gilt er als bekannt
    if (!id || d.spur.includes(id)) return true;
    if (d.spur.length < 200) return false;
    const [wer, zeit] = id.split('.');
    return !zeit || (d.uhr[wer] || 0) >= parseInt(zeit, 36);
  };
  const basisAus = (v, d) => { for (let i = v.e.length - 1; i >= 0; i--) if (kennt(d, v.e[i].id)) return JSON.stringify(v.e[i].s); return null; };
  const ueberholt = (v, d) => { const e = v.e.filter((x) => x.eigen).pop(); return !!e && !kennt(d, e.id); };
  const anhaengen = (v, id, eigen, roh) => {
    const s = zerlegen(roh, new Map()); if (s === undefined) return;
    const n = v.e.length - 1, i = id ? v.e.findIndex((x) => x.id === id) : n >= 0 && !v.e[n].id ? n : -1;
    if (i < 0) v.e.push({ id: id || null, eigen: eigen ? 1 : 0, t: Date.now(), s: s });
    else { v.e[i].s = s; if (!eigen) v.e[i].da = 1; }
  };
  // Jüngster Stand, der sicher in der Gruppe war. Er wird nie weggeräumt. Warum: Kommen mehrere Speicherungen hintereinander nicht an,
  // bliebe sonst keine Basis übrig und Gelöschtes käme zurück.
  const sicher = (e) => { for (let i = e.length - 1; i > 0; i--) if (!e[i].eigen || e[i].da) return i; return 0; };
  const gesehen = (v, d) => { anhaengen(v, d.spur[d.spur.length - 1], false, d.roh); v.spur = d.spur; v.uhr = d.uhr; };
  // Neuer eigener Stand: enthält alles, was Gruppe und Gerät kannten. teil = 'a' (App) oder 'j' (Jarvis), beide teilen sich den Speicher
  const eigenerStand = (v, d, teil, roh) => {
    if (d.roh != null) anhaengen(v, d.spur[d.spur.length - 1], false, d.roh);
    let geraet = localStorage.getItem('gruppe.geraet');
    if (!geraet) { geraet = Math.random().toString(36).slice(2, 8); try { schreib('gruppe.geraet', geraet); } catch (e) {} }
    const wer = geraet + teil, uhr = Object.assign({}, v.uhr);
    Object.keys(d.uhr).forEach((k) => { uhr[k] = Math.max(uhr[k] || 0, d.uhr[k]); });
    uhr[wer] = Math.max(Date.now(), (uhr[wer] || 0) + 1);
    const id = wer + '.' + uhr[wer].toString(36);
    v.uhr = Object.fromEntries(Object.entries(uhr).sort((a, b) => b[1] - a[1]).slice(0, 60));
    v.spur = [...new Set([...v.spur.filter((x) => !d.spur.includes(x)), ...d.spur])].concat(id).slice(-200);
    anhaengen(v, id, true, roh);
  };
  const verlaufLesen = (app, code) => {
    const hol = (k) => { try { return JSON.parse(localStorage.getItem('gruppe.' + app + k)); } catch (e) { return null; } };
    let v = hol('.verlauf');
    if (!v || v.code !== code || !Array.isArray(v.e)) v = { code: code, spur: [], uhr: {}, e: [] };
    // Form vom 24.12.2026 (basis und sendung) übernehmen
    const alt = localStorage.getItem('gruppe.' + app + '.basis'), s = hol('.sendung');
    if (alt && alt.startsWith(code + '|')) {
      const eigen = s && s.code === code ? s : null;
      if (eigen && eigen.vor) { v.e.push({ id: null, eigen: 0, t: Date.now(), s: zerlegen(eigen.vor, new Map()) }); }
      v.e.push({ id: eigen ? eigen.id : null, eigen: eigen ? 1 : 0, t: Date.now(), s: zerlegen(alt.slice(code.length + 1), new Map()) });
      if (eigen) v.spur = v.spur.concat(eigen.id);
      v.e = v.e.filter((x) => x.s !== undefined);
    }
    return v;
  };
  // Speicher voll: stufenweise Platz schaffen. Der Verlauf einer App mit ungesendeten Änderungen wird nie ganz gelöscht (außer der
  // eigene als letztes Mittel, die Daten selbst gehen vor). Warum: Ohne Basis käme Gelöschtes zurück.
  const raeumen = (stufe, app) => Object.keys(localStorage).forEach((k) => {
    const m = /^gruppe\.(.+)\.(verlauf|basis|sendung)$/.exec(k); if (!m) return;
    if (stufe > 0 && m[1] !== app && localStorage.getItem('gruppe.' + m[1] + '.offen') !== '1') return localStorage.removeItem(k);
    if (stufe === 3 && m[1] === app) return localStorage.removeItem(k);
    if (m[2] !== 'verlauf') return;
    try {
      const v = JSON.parse(localStorage.getItem(k));
      const n = v.e.length - 1, i = sicher(v.e);
      if (n > (stufe < 2 ? 1 : 0)) { v.e = stufe < 2 ? [v.e[i < n ? i : 0], v.e[n]] : [v.e[i]]; schreib(k, JSON.stringify(v)); }
    } catch (e) { /* bleibt, wie er ist */ }
  });
  const ablegen = (app, k, wert, stufen) => {
    for (let i = 0; i < (stufen || 4); i++) { try { return schreib(k, wert); } catch (e) { raeumen(i, app); } }
    schreib(k, wert);
  };
  const verlaufSetzen = (app, v) => { // false = kein Platz, dann bleibt der ältere Verlauf stehen (auch er ist eine richtige Basis)
    while (v.e.length > 2 && sicher(v.e) > 0 && Date.now() - v.e[1].t > 900000) v.e.shift();
    while (v.e.length > 8 || (v.e.length > 2 && JSON.stringify(v).length > 150000)) v.e.splice(sicher(v.e) !== 1 ? 1 : v.e.length > 3 ? 2 : 0, 1);
    try { ablegen(app, 'gruppe.' + app + '.verlauf', JSON.stringify(v), 2); } catch (e) { return false; }
    ['.basis', '.sendung'].forEach((x) => localStorage.removeItem('gruppe.' + app + x));
    return true;
  };
  const verlaufWeg = (app) => ['.verlauf', '.basis', '.sendung'].forEach((x) => localStorage.removeItem('gruppe.' + app + x));
  // Vor der ersten Änderung ohne Verlauf (z. B. Start ohne Netz): Der unveränderte Stand auf dem Gerät ist der der Gruppe
  const vorAenderung = (app, code, roh) => {
    if (!code || roh == null || localStorage.getItem('gruppe.' + app + '.offen') === '1') return;
    const v = verlaufLesen(app, code);
    if (!v.e.length) { anhaengen(v, null, false, roh); verlaufSetzen(app, v); }
  };
  // ---- Zusammenführen: Ende ----

  // Stand einer Gruppe holen, ohne etwas zu ändern (roh = null: Gruppe hat noch keinen Stand).
  const holen = (code) => fernVon(rpc('grp_lesen', { p_code: code, p_app: APP }));
  const hochladen = (code) => {
    if (localStorage.getItem(KEY) == null || !code) return;
    const fern = holen(code), lokal = localStorage.getItem(KEY), v = verlaufLesen(APP, code);
    const roh = fern.roh == null ? lokal : mischen(basisAus(v, fern), lokal, fern.roh);
    if (roh !== lokal) ablegen(APP, KEY, roh);
    eigenerStand(v, fern, 'a', roh);
    fernStand = klein(roh);
    const gemerkt = verlaufSetzen(APP, v);
    ablegen(APP, OFFEN_K, '1');
    rpc('grp_speichern', { p_code: code, p_app: APP, p_data: Object.assign({ roh: roh, spur: v.spur, uhr: v.uhr }, feedVon(roh)) });
    if (!gemerkt) verlaufWeg(APP);
    if (localStorage.getItem(KEY) === roh) schreib(OFFEN_K, '0'); // sonst hat Jarvis in einem anderen Tab gerade etwas geändert
  };
  const offeneUebertragen = () => { if (aktivCode() && localStorage.getItem(OFFEN_K) === '1') hochladen(aktivCode()); };
  // Vor dem Wechseln oder Verlassen: Offenes senden, auch wenn das letzte eigene Speichern von einem anderen Gerät überschrieben wurde
  const sichern = () => {
    const code = aktivCode();
    if (!aktiv() || localStorage.getItem(KEY) == null) return;
    if (localStorage.getItem(OFFEN_K) === '1' || ueberholt(verlaufLesen(APP, code), holen(code))) hochladen(code);
  };
  const anwenden = (fern, code) => {
    if (!fern || fern.roh == null) { localStorage.removeItem(KEY); verlaufWeg(APP); return; }
    if (localStorage.getItem(KEY) !== fern.roh) ablegen(APP, KEY, fern.roh);
    const v = verlaufLesen(APP, code);
    gesehen(v, fern);
    fernStand = klein(fern.roh);
    if (!verlaufSetzen(APP, v)) verlaufWeg(APP); // kein Platz: vorAenderung merkt sich den Stand vor der nächsten Änderung
  };

  // Jede Änderung am Speicher der App geht in die aktive Gruppe (kurz verzögert).
  // Schreibvorgänge der App beim Laden (vor DOMContentLoaded) zählen nicht als Änderung.
  Storage.prototype.setItem = function (k, v) {
    if (this !== localStorage || k !== KEY) return eingang.call(this, k, v);
    // Steht im Speicher mehr, als die App kennt (gerade zusammengeführt oder in Jarvis abgehakt), nur ihre Änderung übernehmen.
    const da = localStorage.getItem(KEY), wert = String(v);
    if (aktiv() && bereit && fertig) vorAenderung(APP, aktivCode(), da);
    ablegen(APP, KEY, da === null || da === seite ? wert : mischen(seite, wert, da));
    seite = wert;
    if (!aktiv() && (da === null ? startLeer : da === localStorage.getItem(FRISCH_K))) {
      try { eingang.call(localStorage, FRISCH_K, localStorage.getItem(KEY)); } catch (e) {}
    }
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
      else {
        const code = aktivCode(), fern = holen(code);
        if (fern.roh == null || localStorage.getItem(OFFEN_K) === '1' || ueberholt(verlaufLesen(APP, code), fern)) hochladen(code); else anwenden(fern, code);
      }
    } catch (e) { /* offline: die App läuft mit dem Stand auf dem Gerät weiter */ }
    bereit = true;
  }
  seite = localStorage.getItem(KEY);

  // ---- Aktionen (am Ende jeweils Neuladen, damit die App den Stand neu liest) ----
  const erstGruppe = () => liste().length === 0;
  // Gruppe wechseln und ihren Stand ablegen. Passt er nicht in den Speicher, bleibt die alte Gruppe aktiv. Warum: sonst stünden
  // die Daten der alten Gruppe unter der neuen und würden dort hochgeladen.
  const umstellen = (neu, code, fern) => {
    const alteListe = liste(), alterCode = aktivCode();
    merken(neu, code);
    try { anwenden(fern, code); } catch (e) { merken(alteListe, alterCode); throw new Error('Der Speicher des Geräts ist voll. Es wurde nichts geändert.'); }
  };
  // Erst als ungesendet merken: Bricht das Netz jetzt weg, bleiben Account und Daten, gesendet wird später
  const ersterStand = (code) => {
    const da = localStorage.getItem(KEY) != null;
    eingang.call(localStorage, OFFEN_K, da ? '1' : '0');
    if (da) try { hochladen(code); } catch (e) {}
  };
  // Gerätedaten und Account zusammenlegen: Nichts fällt weg, bei Widerspruch gilt der Account
  const vereint = (hier, dort) => {
    const roh = mischen(null, dort, hier);
    try { // Name 1 und Name 2 (Finanzrechner) sind feste Plätze, keine Liste zum Zusammenlegen
      const a = JSON.parse(dort), r = JSON.parse(roh);
      if (a.settings && a.settings.names) { r.settings.names = a.settings.names; return JSON.stringify(r); }
    } catch (e) {}
    return roh;
  };
  const anlegen = (name) => {
    sichern();
    const erste = erstGruppe();
    const z = rpc('grp_create', { p_name: name })[0];
    merken([...liste(), { code: z.code, name: z.name }], z.code);
    bereit = true;
    if (erste) ersterStand(z.code); // erste Gruppe: der Stand auf diesem Gerät kommt hinein
    else { anwenden(null); eingang.call(localStorage, OFFEN_K, '0'); } // weitere Gruppe startet leer
    return z.code;
  };
  const beitreten = (code) => {
    sichern();
    const erste = erstGruppe();
    const z = rpc('grp_beitreten', { p_code: code })[0];
    if (!z) throw new Error('Der Gruppencode stimmt nicht.');
    const roh = holen(code);
    const neu = [...liste().filter((g) => g.code !== code), { code: code, name: z.name }];
    const hier = localStorage.getItem(KEY);
    // Erstes Anmelden mit eigenen Daten auf dem Gerät: nie still ersetzen
    if (erste && roh.roh != null && hier != null && hier !== localStorage.getItem(FRISCH_K) && klein(hier) !== klein(roh.roh)) {
      if (!window.confirm(W.zusammen(z.name))) return null;
      ablegen(APP, KEY, vereint(hier, roh.roh));
      merken(neu, code); ersterStand(code);
    } else if (roh.roh == null && erste) { merken(neu, code); ersterStand(code); }
    else { umstellen(neu, code, roh); eingang.call(localStorage, OFFEN_K, '0'); }
    bereit = true;
    return code;
  };
  const wechseln = (code) => {
    sichern();
    const roh = holen(code); // erst holen: scheitert das, bleibt alles wie vorher
    umstellen(liste(), code, roh);
    eingang.call(localStorage, OFFEN_K, '0');
  };
  const austreten = (code) => {
    if (code === aktivCode()) {
      try { sichern(); } catch (e) { /* kein Netz: unten nachfragen */ }
      if (localStorage.getItem(OFFEN_K) === '1' && localStorage.getItem(KEY) != null &&
        !window.confirm('Es gibt Änderungen, die noch nicht gesendet sind (kein Netz?). Wenn du jetzt fortfährst, gehen sie verloren. Trotzdem fortfahren?')) return false;
    }
    const rest = liste().filter((g) => g.code !== code);
    if (code !== aktivCode()) { merken(rest, aktivCode()); return; }
    if (!rest.length) { merken([], null); anwenden(null); eingang.call(localStorage, OFFEN_K, '0'); return; }
    const roh = holen(rest[0].code);
    umstellen(rest, rest[0].code, roh);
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
    zusammen: (n) => 'Auf diesem Gerät liegen schon eigene Daten. Mit dem Account „' + n + '“ zusammenführen? Aus dem Account geht nichts verloren. Was in beiden steht, gilt aus dem Account.',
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
    zusammen: (n) => 'Auf diesem Gerät liegen schon eigene Daten. In die Gruppe „' + n + '“ übernehmen? Dann sehen sie auch die anderen. Was in beiden steht, gilt aus der Gruppe.',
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
      '<input id="g-code" class="code" placeholder="ABC-DEF-GHJ" autocomplete="off" spellcheck="false">' +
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
            const c = codeAus(el.querySelector('#g-code').value);
            if (!c) return fehler(W.codePflicht);
            beitreten(c); return location.reload();
          }
          if (aktion === 'wechseln') { wechseln(code); return location.reload(); }
          if (aktion === 'austreten') {
            const g = liste().find((x) => x.code === code);
            if (!window.confirm(W.bestaetigung(g ? g.name : code))) return;
            if (austreten(code) === false) return;
            return location.reload();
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
      '<input id="g-code" class="code" placeholder="ABC-DEF-GHJ" autocomplete="off" spellcheck="false">' +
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
      const code = codeAus(el.querySelector('#g-code').value);
      if (!code) return fehler(W.codePflicht);
      try { if (beitreten(code) === null) return fehler('Nichts geändert. Die Daten bleiben auf diesem Gerät.'); location.reload(); }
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
  window.gruppeVergessen = () => { localStorage.removeItem(LISTE_K); localStorage.removeItem(AKTIV_K); localStorage.removeItem(OFFEN_K); verlaufWeg(APP); location.reload(); };
})();
