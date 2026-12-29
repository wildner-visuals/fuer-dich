/* Feinschliff: gemeinsame Design-Details für alle Apps (29. Dezember 2026).
   Quelle der Regeln: Gedächtnis, „Design-Details aus Vorbild-Videos“.
   Einbau in index.html, möglichst VOR app.js (dann wird schon der erste Aufbau weich eingeblendet):
   <script src="feinschliff.js" defer></script>
   Ganze Teile abschalten: data-ohne="staffeln,druecken,ziffern,icon,schliessen,schatten,einzeilig,schrift,rand,fokus,welle,kopiert,schuetteln" am Script.
   Einen Bereich ausnehmen: data-kein-feinschliff an das Element (gilt für alles darin).

   Grundsatz: Automatisches ändert keine Texte und keine Klassen der App, nur data-fs-Merkmale und den Farbton schwarzer Schatten. Bewegungen laufen über die
   Web Animations API oder als Kopie neben <body>. Warum: Apps lesen Werte per textContent und bauen Listen per innerHTML neu.

   Zum Selbstaufrufen (window.Feinschliff):
     ring(knopf)              Ladering auf dem Knopf, danach .haken() oder .fehler()
     icon(el, neu)            Zeichen verschwimmt ins neue (HTML oder Text)
     ziffern(el, neu)         Zahl setzen, Ziffern rollen
     textWechsel(el, neu)     gemeinsame Buchstaben gleiten
     staffeln(liste)          Kinder nacheinander einblenden
     schliessen(el, {nach})   weich schließen, mit nach: in den Knopf gesaugt; danach selbst entfernen (await)
     bogen(von, nach, {inhalt}) etwas fliegt im Bogen
     leuchten(an)             Bildschirmrand glüht, solange etwas dauert
     pruefen()                Liste der Elemente, die seitlich überstehen
   Klassen: fs-randblende, fs-seite, fs-innen, fs-produkt, fs-zitat, fs-suche (siehe CSS unten) */
(() => {
  if (window.Feinschliff) return;
  const ohne = new Set(((document.currentScript && document.currentScript.dataset.ohne) || '').split(',').map((x) => x.trim()));
  const an = (teil) => !ohne.has(teil);
  const wurzel = document.documentElement;
  const ruheMq = matchMedia('(prefers-reduced-motion: reduce)');
  const ruhig = () => ruheMq.matches;
  const AUS = '[data-kein-feinschliff]';
  const WEICH = 'cubic-bezier(.2,.8,.2,1)';
  const cs = (e) => getComputedStyle(e);
  const kann = 'animate' in Element.prototype;

  /* ---------- Stile: am Anfang des Kopfes und ohne Gewicht, damit die App immer gewinnt ---------- */
  const stil = document.createElement('style');
  stil.dataset.feinschliff = '';
  stil.textContent = `
:root{--fs-schatten:0 0 0}
${AUS}{--fs-schatten:0 0 0}
${an('fokus') ? ':where(a,button,summary,select,[role="button"],[role="tab"],[tabindex]:not([tabindex="-1"])):focus-visible{outline:2px solid var(--accent,currentColor);outline-offset:2px}' : ''}
:where(body){overflow-wrap:break-word}
:where(input,select,textarea){max-width:100%}
:where(pre){overflow-x:auto}
:where(h1,h2,h3,button){text-wrap:balance}
:where(code,kbd,samp){font-variant-numeric:slashed-zero}
:where(blockquote){hanging-punctuation:first}
:where(mark){padding:.05em .2em;margin:0 -.2em;border-radius:.2em;-webkit-box-decoration-break:clone;box-decoration-break:clone}
button[data-fs-einzeilig]{white-space:nowrap!important}
button[data-fs-einzeilig="klein"]{font-size:var(--fs-klein)!important}
[data-fs-kraeftig]{font-weight:400!important}
[data-fs-verdeckt]{-webkit-text-fill-color:transparent!important}
[data-fs-verdeckt]>:not(.fs-ring){visibility:hidden!important}
.fs-ring{-webkit-text-fill-color:currentColor}
${an('schliessen') ? `@media (prefers-reduced-motion:no-preference){
:where(dialog){transition:opacity .2s ease,display .2s allow-discrete,overlay .2s allow-discrete}
:where(dialog)::backdrop{transition:opacity .2s ease,display .2s allow-discrete,overlay .2s allow-discrete}
:where(dialog:not([open])){opacity:0;pointer-events:none}
:where(dialog:not([open]))::backdrop{opacity:0}
}` : ''}
/* Klassen zum Selbstsetzen */
.fs-randblende{--fs-rand:20px;overflow-x:auto;-webkit-mask:linear-gradient(90deg,#0000,#000 var(--fs-rand),#000 calc(100% - var(--fs-rand)),#0000);mask:linear-gradient(90deg,#0000,#000 var(--fs-rand),#000 calc(100% - var(--fs-rand)),#0000);padding-inline:var(--fs-rand);scroll-padding-inline:var(--fs-rand)}
.fs-seite{min-height:100vh;min-height:100svh}
.fs-innen{border-radius:max(2px,calc(var(--fs-radius,20px) - var(--fs-abstand,12px)))}
.fs-produkt{mix-blend-mode:multiply}
.fs-zitat{text-indent:-.45em}
.fs-suche{display:inline-flex;align-items:center;min-width:44px;min-height:44px;cursor:text}
.fs-suche>svg,.fs-suche>span{flex:none;margin-inline:12px}
.fs-suche>input{width:0;min-width:0;padding-inline:0;border:0;background:none;color:inherit;font:inherit;font-size:16px;opacity:0;outline:none;transition:width .3s ${WEICH},opacity .2s}
.fs-suche:focus-within>input,.fs-suche>input:not(:placeholder-shown){width:min(60vw,240px);opacity:1}
.fs-suche:focus-within{outline:2px solid var(--accent,currentColor);outline-offset:-2px;border-radius:22px}
.fs-ring{position:absolute;inset:0;display:grid;place-items:center;pointer-events:none}
.fs-ring svg{width:1.5em;height:1.5em;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round;overflow:visible}
.fs-leuchten{position:fixed;inset:0;z-index:2147483000;pointer-events:none;box-shadow:inset 0 0 14px 2px var(--accent,#6aa8ff),inset 0 0 46px 4px color-mix(in oklch,var(--accent,#6aa8ff) 45%,transparent)}
@media (prefers-reduced-motion:reduce){.fs-suche>input{transition:opacity .2s}}
@media print{[data-feinschliff]{display:none!important}}`;
  document.head.prepend(stil);
  const zusatz = document.createElement('style'); // wechselnde Werte: Schattenton, Seitwärtsschutz
  zusatz.dataset.feinschliff = '';
  stil.after(zusatz);
  let schattenTon = '0 0 0', randZu = false;
  const zusatzSetzen = () => {
    const t = `:root{--fs-schatten:${schattenTon}}` + (randZu ? 'html{overflow-x:clip}' : '');
    if (zusatz.textContent !== t) zusatz.textContent = t;
  };

  /* ---------- Hilfen ---------- */
  const erlaubt = (e) => !!e && e.isConnected && !e.closest(AUS);
  const eigen = (e) => !!(e && e.closest && e.closest('[data-feinschliff]'));
  const imBild = (r) => r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
  const ebenen = new Set(); // laufende Kopien; bei Scrollen oder Drehen sofort weg, sonst stünden sie falsch
  const ebene = () => {
    const d = document.createElement('div');
    d.dataset.feinschliff = ''; d.setAttribute('aria-hidden', 'true');
    d.style.cssText = 'position:fixed;inset:0;z-index:2147483001;pointer-events:none;overflow:hidden;margin:0;padding:0';
    return d;
  };
  const alleEbenenWeg = () => { for (const weg of [...ebenen]) weg(); };
  addEventListener('scroll', alleEbenenWeg, { capture: true, passive: true });
  addEventListener('resize', alleEbenenWeg, { passive: true });
  const schriftVon = (e) => {
    const c = cs(e);
    return `font:${c.fontStyle} ${c.fontWeight} ${c.fontSize} ${c.fontFamily};font-stretch:${c.fontStretch};letter-spacing:${c.letterSpacing};` +
      `font-variant-numeric:${c.fontVariantNumeric};font-feature-settings:${c.fontFeatureSettings};text-transform:${c.textTransform};` +
      `text-shadow:${c.textShadow};-webkit-font-smoothing:${c.webkitFontSmoothing || 'auto'};color:${c.webkitTextFillColor || c.color}`;
  };
  // Plätze der einzelnen Zeichen eines Textknotens; null, wenn nicht einzeilig
  const zeichenOrte = (knoten) => {
    const b = document.createRange(), aus = [], text = knoten.data;
    let oben = null;
    for (let i = 0; i < text.length;) {
      const z = String.fromCodePoint(text.codePointAt(i));
      b.setStart(knoten, i); b.setEnd(knoten, i + z.length); i += z.length;
      const r = b.getBoundingClientRect();
      if (!r.width || !z.trim()) continue;
      if (oben === null) oben = r.top; else if (Math.abs(oben - r.top) > 2) return null;
      aus.push({ z, x: r.left, y: r.top, w: r.width, h: r.height });
    }
    return aus.length ? aus : null;
  };
  // Liegt das Element wirklich oben und ist es nicht abgeschnitten?
  const frei = (e, orte) => {
    const a = orte[0], z = orte[orte.length - 1];
    if (a.x < 0 || z.x + z.w > innerWidth || a.y < 0 || a.y + a.h > innerHeight) return false;
    return [[a.x + 1, a.y + a.h / 2], [z.x + z.w - 1, z.y + z.h / 2]].every(([x, y]) => {
      const t = document.elementFromPoint(x, y);
      return t && (t === e || e.contains(t) || (t.contains(e) && cs(e).pointerEvents === 'none'));
    });
  };
  const nurText = (e) => {
    const k = [...e.childNodes].filter((n) => n.nodeType !== 8 && (n.nodeType !== 3 || n.data.trim()));
    return k.length === 1 && k[0].nodeType === 3 ? k[0] : null;
  };
  // Merkmal statt Animation: Chrome kann -webkit-text-fill-color nicht über die Web Animations API ändern
  const verdeckt = new WeakMap(); // Element -> Aufräumen der laufenden Kopie
  const verstecken = (e, weg) => { e.dataset.fsVerdeckt = ''; verdeckt.set(e, weg); };
  const zeigen = (e) => { delete e.dataset.fsVerdeckt; verdeckt.delete(e); };
  const vorigeWeg = (e) => { const w = verdeckt.get(e); if (w) w(); };
  const inDialog = (e) => !!e.closest('dialog,[popover]');
  const kopieMoeglich = (e) => !inDialog(e) && cs(e).webkitBackgroundClip !== 'text' && cs(e).writingMode === 'horizontal-tb';

  /* ---------- Rollende Ziffern ---------- */
  const ZAHL = /^([^\d]{0,14}?)([+\-−]?\d[\d.,:\s]*?)([^\d]{0,16})$/;
  const wert = (s) => parseFloat(s.replace(/\s/g, '').replace('−', '-').replace(/\.(?=\d{3})/g, '').replace(/:/g, '').replace(',', '.')) || 0;
  const zahlPaar = (alt, neu) => {
    alt = alt.trim(); neu = neu.trim();
    if (alt === neu || neu.length > 26) return null;
    const a = ZAHL.exec(alt), n = ZAHL.exec(neu);
    return a && n && a[1] === n[1] && (a[3].startsWith(n[3]) || n[3].startsWith(a[3])) && a[2] !== n[2] ? [a[2], n[2]] : null;
  };
  const rollen = (e, altText) => {
    const knoten = nurText(e);
    if (!kann || !knoten || !erlaubt(e) || e.closest('input,textarea,select,[contenteditable],svg')) return false;
    vorigeWeg(e);
    const paar = zahlPaar(altText, knoten.data);
    if (!paar) return false;
    if (ruhig()) { e.animate([{ opacity: .35 }, {}], { duration: 200 }); return true; }
    if (!kopieMoeglich(e)) return false;
    const orte = zeichenOrte(knoten);
    if (!orte || !frei(e, orte)) return false;
    const altZ = paar[0].replace(/\D/g, ''), neuZ = paar[1].replace(/\D/g, ''), rauf = wert(paar[1]) >= wert(paar[0]) ? 1 : -1;
    const gesamt = orte.filter((o) => /\d/.test(o.z)).length;
    if (gesamt !== neuZ.length) return false;
    const d = ebene(); d.style.cssText += ';' + schriftVon(e);
    const laeufe = []; let nr = 0;
    for (const o of orte) {
      const zelle = document.createElement('div');
      zelle.style.cssText = `position:absolute;left:${o.x}px;top:${o.y}px;width:${o.w}px;height:${o.h}px;line-height:${o.h}px;white-space:pre`;
      const alt = /\d/.test(o.z) ? altZ[altZ.length - (gesamt - nr++)] : o.z;
      if (alt === o.z) { zelle.textContent = o.z; d.append(zelle); continue; }
      const folge = [alt === undefined ? '' : alt];
      if (alt === undefined) folge.push(o.z);
      else for (let z = +alt; z !== +o.z;) { z = (z + rauf + 10) % 10; folge.push(String(z)); }
      zelle.style.overflow = 'hidden';
      const spalte = document.createElement('div');
      spalte.style.cssText = 'position:absolute;inset:0;text-align:center';
      folge.forEach((z, i) => { const f = document.createElement('div'); f.textContent = z; f.style.cssText = `position:absolute;left:-50%;right:-50%;top:${i * rauf * o.h}px;height:${o.h}px`; spalte.append(f); });
      zelle.append(spalte); d.append(zelle);
      laeufe.push([spalte, -(folge.length - 1) * rauf * o.h, (gesamt - nr) * 25]);
    }
    wurzel.append(d);
    const DAUER = 360, ende = DAUER + 100;
    laeufe.forEach(([s, ziel, spaet]) => s.animate([
      { transform: 'none', filter: 'blur(0)' }, { filter: 'blur(1.2px)', offset: .35 }, { transform: `translateY(${ziel}px)`, filter: 'blur(0)' }
    ], { duration: DAUER, delay: Math.min(spaet, 100), easing: WEICH, fill: 'both' }));
    let uhr;
    const weg = () => { clearTimeout(uhr); ebenen.delete(weg); d.remove(); zeigen(e); };
    verstecken(e, weg);
    uhr = setTimeout(weg, ende); ebenen.add(weg);
    return true;
  };
  // Uhren und Regler ändern sich ständig: dann nicht rollen
  const zuletzt = new WeakMap();
  const imTakt = (e) => { const t = performance.now(), v = zuletzt.get(e) || -1e9; zuletzt.set(e, t); return t - v < 1200; };

  // Neu aufgebaute Stelle (innerHTML) mit der alten vergleichen: gleicher Bau, gleiche Wörter, nur Zahlen anders
  const vergleichen = (weg, neu) => {
    const paare = []; let zahl = 0, gleich = 0, anders = 0;
    const lauf = (a, b) => {
      if (++zahl > 1500) return;
      if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) { anders++; return; }
      if (a.nodeType === 3) {
        if (a.data.trim() === b.data.trim()) { if (a.data.trim()) gleich++; }
        else if (zahlPaar(a.data, b.data)) { if (b.parentElement) paare.push([b.parentElement, a.data]); }
        else anders++;
        return;
      }
      const x = a.childNodes, y = b.childNodes;
      if (x.length !== y.length) { anders++; return; } // anderer Bau: diesen Teil auslassen
      for (let i = 0; i < x.length; i++) lauf(x[i], y[i]);
    };
    if (weg.length !== neu.length) return [];
    for (let i = 0; i < weg.length; i++) lauf(weg[i], neu[i]);
    // Überwiegend dieselben Wörter = dieselbe Ansicht; sonst ist es ein Ansichtswechsel
    return zahl <= 1500 && gleich >= anders * 3 ? paare : [];
  };

  /* ---------- Karten und Listen nacheinander ---------- */
  const KARTEN = '.card,.karte,.kachel,.gkarte,.p-karte,.eintrag,.item,.zeile,.tile,.punkt,.kenn,.wunsch,.list-item,.verwalten-zeile,ul>li,ol>li';
  const gesehen = new Set();
  // Kennung ohne Zahlen, damit ein Häkchen oder neuer Zählerstand nicht als neue Karte gilt
  const kennung = (e) => {
    const p = e.parentElement;
    return e.tagName + '|' + (e.id || e.classList[0] || '') + '|' + (p ? p.id || p.classList[0] || p.tagName : '') + '|' + (e.textContent || '').slice(0, 120).replace(/[\d\s]+/g, '').slice(0, 32);
  };
  const laufend = new Set();
  const einblenden = (liste) => {
    liste.slice(0, 9).forEach((e, i) => {
      // „position:fixed“ im Inneren würde durch eine Verschiebung falsch sitzen: dann nur blenden
      const alle = e.getElementsByTagName('*');
      let still = ruhig() || alle.length > 250;
      for (let k = 0; !still && k < alle.length; k++) if (cs(alle[k]).position === 'fixed') still = true;
      const a = e.animate([still ? { opacity: 0 } : { opacity: 0, translate: '0 10px' }, {}], { duration: ruhig() ? 200 : 300, delay: ruhig() ? 0 : i * 32, easing: WEICH, fill: 'backwards' });
      laufend.add(a); a.onfinish = a.oncancel = () => laufend.delete(a);
      setTimeout(() => a.playState !== 'finished' && a.cancel(), 1200); // Sicherung: nie unsichtbar hängen bleiben
    });
  };
  // Karte bewegt sich schon selbst: nicht doppeln. Blendet die App nur die ganze Ansicht ein, passt beides zusammen.
  const eigeneBewegung = (e) => cs(e).animationName !== 'none';
  const kartenSuchen = (wurzeln, stumm) => {
    const gruppen = new Map();
    const dazu = (e) => {
      if (eigen(e) || !erlaubt(e) || e.parentElement.closest(KARTEN)) return;
      const g = gruppen.get(e.parentElement) || new Set(); g.add(e); gruppen.set(e.parentElement, g);
    };
    for (const w of wurzeln) { if (!w.isConnected) continue; if (w.matches(KARTEN)) dazu(w); w.querySelectorAll(KARTEN).forEach(dazu); }
    const auftritt = [];
    for (const menge of gruppen.values()) {
      const sicht = [...menge].filter((e) => imBild(e.getBoundingClientRect()));
      if (!sicht.length) continue;
      const neu = sicht.filter((e) => !gesehen.has(kennung(e)));
      [...menge].slice(0, 200).forEach((e) => { if (e.getClientRects().length) gesehen.add(kennung(e)); });
      if (stumm || neu.length < Math.max(1, sicht.length * .6)) continue;
      if (eigeneBewegung(sicht[0])) continue;
      auftritt.push(...neu.filter((e) => !['fixed', 'absolute', 'sticky'].includes(cs(e).position)));
    }
    if (gesehen.size > 4000) gesehen.clear();
    if (auftritt.length) einblenden(auftritt.sort((a, b) => { const p = a.getBoundingClientRect(), q = b.getBoundingClientRect(); return p.top - q.top || p.left - q.left; }));
  };
  // Beim Anfassen sofort fertig: Ziehen und Messen der App sieht nur echte Plätze
  addEventListener('pointerdown', () => { for (const a of [...laufend]) a.finish(); }, { capture: true, passive: true });

  /* ---------- Stauchen beim Drücken ---------- */
  const KNOPF = 'button,[role="button"],a.btn,a.knopf,a.button';
  let eigeneDruck = null;
  const regeln = (f) => {
    const lauf = (liste) => { for (const r of liste) { if (r.style) f(r); if (r.cssRules && r.cssRules.length) lauf(r.cssRules); } };
    for (const b of document.styleSheets) {
      if (b.ownerNode && b.ownerNode.dataset && 'feinschliff' in b.ownerNode.dataset) continue;
      try { lauf(b.cssRules); } catch (x) { /* fremde Herkunft: nicht lesbar */ }
    }
  };
  // Apps mit eigenem Druck-Effekt (:active mit transform oder scale) behalten ihren
  const hatEigenenDruck = (e) => {
    if (!eigeneDruck) {
      eigeneDruck = [];
      regeln((r) => {
        if (!r.selectorText || !r.selectorText.includes(':active')) return;
        if (!(r.style.transform || r.style.scale || r.style.animationName)) return;
        r.selectorText.split(',').filter((s) => s.includes(':active')).forEach((s) => eigeneDruck.push(s.replace(/:active/g, '').trim() || '*'));
      });
    }
    return eigeneDruck.some((s) => { try { return e.matches(s) || !!e.closest(s); } catch (x) { return false; } });
  };
  let gedrueckt = null;
  const loslassen = () => {
    if (!gedrueckt) return;
    const { e, a, sx, sy } = gedrueckt; gedrueckt = null;
    a.cancel();
    if (e.isConnected) e.animate([{ scale: `${sx} ${sy}` }, { scale: `${2 - sx} ${1 - (1 - sy) * .3}`, offset: .45 }, { scale: '1 1' }], { duration: 260, easing: 'ease-out' });
  };
  if (an('druecken') && kann) {
    addEventListener('pointerdown', (ev) => {
      if (ruhig() || ev.button || !(ev.target instanceof Element)) return;
      const e = ev.target.closest(KNOPF);
      if (!e || e.disabled || e.draggable || !erlaubt(e) || ev.target.closest('input,select,textarea') || hatEigenenDruck(e)) return;
      const c = cs(e), r = e.getBoundingClientRect();
      if (c.touchAction === 'none' || c.display === 'inline' || c.scale !== 'none') return; // Ziehgriffe in Ruhe lassen
      // Am Rand nicht stauchen: sonst rutscht der Knopf unter dem Finger weg und der Klick geht verloren
      const RAND = 5;
      if (ev.clientX - r.left < RAND || r.right - ev.clientX < RAND || ev.clientY - r.top < RAND || r.bottom - ev.clientY < RAND) return;
      const sx = 1 - Math.min(.04, 4 / r.width), sy = 1 - Math.min(.07, 4 / r.height);
      loslassen();
      gedrueckt = { e, sx, sy, a: e.animate([{}, { scale: `${sx} ${sy}` }], { duration: 110, easing: 'ease-out', fill: 'forwards' }) };
    }, { capture: true, passive: true });
    for (const n of ['pointerup', 'pointercancel', 'blur', 'dragstart']) addEventListener(n, loslassen, { capture: true, passive: true });
  }

  /* ---------- Knopf-Reaktionen (Vorbild „36 Knopf-Reaktionen“: 2 Welle, 23 Kopiert, 24 Schütteln) ---------- */
  // Alles liegt als Ebene über der App: kein Kind im Knopf, kein geändertes position/overflow, Klicks laufen unberührt durch.
  const ueberLegen = (bezug) => {
    const d = ebene();
    wurzel.append(d);
    // Fenster (dialog, popover) liegen über allem: die Ebene muss dann selbst nach ganz oben
    if (inDialog(bezug)) {
      if (!d.showPopover) { d.remove(); return null; }
      d.popover = 'manual';
      d.style.cssText += ';width:100%;height:100%;max-width:none;max-height:none;border:0;background:transparent';
      d.showPopover();
    }
    return d;
  };
  const trifft = (b, x, y) => { const t = document.elementFromPoint(x, y); return !!t && b.contains(t); };
  const welle = (b, x, y, vorher) => {
    if (!b.isConnected) return;
    const r = b.getBoundingClientRect(), c = cs(b);
    // Hat der Klick die Ansicht gewechselt oder den Knopf verschoben: keine Welle im Leeren
    if (!imBild(r) || Math.abs(r.left - vorher.left) > 3 || Math.abs(r.top - vorher.top) > 3 || !trifft(b, x, y)) return;
    const d = ueberLegen(b); if (!d) return;
    const feld = document.createElement('div');
    feld.style.cssText = `position:absolute;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;overflow:hidden;border-radius:${c.borderRadius}`;
    const px = x - r.left, py = y - r.top, weit = Math.hypot(Math.max(px, r.width - px), Math.max(py, r.height - py));
    const k = document.createElement('div');
    k.style.cssText = `position:absolute;left:${px - weit}px;top:${py - weit}px;width:${weit * 2}px;height:${weit * 2}px;border-radius:50%;background:${c.color}`;
    feld.append(k); d.append(feld);
    let uhr;
    const weg = () => { clearTimeout(uhr); ebenen.delete(weg); d.remove(); };
    ebenen.add(weg); uhr = setTimeout(weg, 500);
    k.animate([{ transform: 'scale(.1)', opacity: .28 }, { opacity: .2, offset: .5 }, { transform: 'scale(1)', opacity: 0 }], { duration: 450, easing: 'ease-out', fill: 'forwards' });
  };
  let letzterKnopf = null, letzteTat = -1e9;
  if (kann) {
    addEventListener('keydown', (ev) => { if (ev.key === 'Enter') letzteTat = performance.now(); }, { capture: true, passive: true });
    addEventListener('click', (ev) => {
      if (!(ev.target instanceof Element)) return;
      letzteTat = performance.now();
      const b = ev.target.closest(KNOPF);
      if (!b || !erlaubt(b)) { letzterKnopf = null; return; }
      const r = b.getBoundingClientRect();
      letzterKnopf = { b, r, zeit: letzteTat, innen: b.innerHTML };
      if (!an('welle') || ruhig() || b.disabled || b.draggable || ev.target.closest('input,select,textarea,label')) return;
      // Nur auf echten Knopfgrößen; große Kacheln bleiben ruhig
      const c = cs(b);
      if (c.display === 'inline' || c.touchAction === 'none' || r.width < 28 || r.height < 24 || r.height > 120) return;
      const tastatur = ev.detail === 0 && !ev.clientX && !ev.clientY;
      const x = tastatur ? r.left + r.width / 2 : ev.clientX, y = tastatur ? r.top + r.height / 2 : ev.clientY;
      requestAnimationFrame(() => welle(b, x, y, r));
    }, { capture: true, passive: true });
  }

  /* „Kopiert“ mit Haken, aber nur, wenn die App selbst nichts dazu zeigt */
  const KOPIERT = /kopiert|zwischenablage|copied/i;
  const meldungen = () => {
    let n = 0;
    const lauf = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let t; (t = lauf.nextNode());) {
      if (!KOPIERT.test(t.data)) continue;
      const e = t.parentElement;
      if (!e || /^(SCRIPT|STYLE|TEMPLATE)$/.test(e.tagName)) continue;
      if (e.checkVisibility ? e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) : e.getClientRects().length) n++;
    }
    return n;
  };
  const kopiertZeigen = (k, davor) => setTimeout(() => {
    const { b, r: alt, innen } = k;
    // Die App meldet es selbst (Hinweis, geänderter Knopf, Ladering): nicht doppeln
    if (meldungen() > davor || (b.isConnected && (b.innerHTML !== innen || 'fsVerdeckt' in b.dataset || b.hasAttribute('aria-busy') || KOPIERT.test(b.textContent)))) return;
    if ([...document.querySelectorAll('[role="status"],[role="alert"],[aria-live],.toast,#toast')].some((e) => KOPIERT.test(e.textContent) && e.getClientRects().length && +cs(e).opacity > 0 && cs(e).visibility !== 'hidden')) return;
    const da = b.isConnected && b.getClientRects().length, r = da ? b.getBoundingClientRect() : alt;
    const d = ueberLegen(da ? b : document.body); if (!d) return;
    d.removeAttribute('aria-hidden');
    const p = document.createElement('div');
    p.setAttribute('role', 'status');
    p.style.cssText = 'position:absolute;display:flex;align-items:center;gap:6px;padding:7px 12px;border-radius:999px;background:#1d2126;color:#fff;font:600 14px/1.2 system-ui,sans-serif;white-space:nowrap;box-shadow:0 4px 14px rgb(0 0 0 / .3)';
    p.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7" pathLength="100" stroke-dasharray="100"/></svg>Kopiert';
    d.append(p);
    const w = p.offsetWidth, h = p.offsetHeight;
    p.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
    p.style.top = (r.top - h - 8 >= 8 ? r.top - h - 8 : Math.min(innerHeight - h - 8, r.bottom + 8)) + 'px';
    let uhr;
    const weg = () => { clearTimeout(uhr); ebenen.delete(weg); d.remove(); };
    ebenen.add(weg); uhr = setTimeout(weg, 1400);
    p.animate(ruhig() ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'translateY(8px) scale(.8)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.34,1.56,.64,1)', fill: 'backwards' });
    if (!ruhig()) p.querySelector('path').animate([{ strokeDashoffset: 100 }, { strokeDashoffset: 0 }], { duration: 300, delay: 80, fill: 'backwards' });
    p.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, delay: 1200, fill: 'forwards' });
  }, 250);
  // Gehört das Kopieren zu einem Knopfdruck? Stand merken, bevor die App reagiert.
  const kopierStand = () => {
    const k = letzterKnopf;
    return k && performance.now() - k.zeit < 4000 ? { k, davor: meldungen() } : null;
  };
  if (an('kopiert') && kann) {
    try {
      const ablage = navigator.clipboard;
      for (const name of ablage ? ['writeText', 'write'] : []) {
        const echt = ablage[name];
        if (typeof echt !== 'function') continue;
        ablage[name] = function (...werte) {
          let s = null; try { s = kopierStand(); } catch (x) { /* Kopieren geht vor */ }
          const lauf = echt.apply(ablage, werte);
          if (s) lauf.then(() => kopiertZeigen(s.k, s.davor), () => {});
          return lauf;
        };
      }
      const befehl = document.execCommand;
      document.execCommand = function (name, ...rest) {
        let s = null; if (String(name).toLowerCase() === 'copy') try { s = kopierStand(); } catch (x) { /* Kopieren geht vor */ }
        const ok = befehl.call(document, name, ...rest);
        if (s && ok) kopiertZeigen(s.k, s.davor);
        return ok;
      };
    } catch (x) { /* Zwischenablage gesperrt: dann ohne Zeichen */ }
  }

  /* Schütteln bei ungültiger Eingabe (Browser-Prüfung oder aria-invalid der App), nur kurz nach Tippen auf Knopf oder Enter */
  const geschuettelt = new WeakMap();
  const schuetteln = (e) => {
    const t = performance.now();
    if (!(e instanceof Element) || !erlaubt(e) || t - letzteTat > 1000 || t - (geschuettelt.get(e) || -1e9) < 600) return;
    if (cs(e).animationName !== 'none' || !e.getClientRects().length) return; // App bewegt selbst
    geschuettelt.set(e, t);
    e.animate(ruhig() ? [{ opacity: 1 }, { opacity: .35 }, { opacity: 1 }] : [0, -6, 6, -4, 4, -2, 0].map((v) => ({ translate: v + 'px' })), { duration: 380 });
  };
  if (an('schuetteln') && kann) {
    addEventListener('invalid', (ev) => schuetteln(ev.target), { capture: true, passive: true });
    new MutationObserver((r) => {
      for (const { target } of r) if (target.getAttribute('aria-invalid') === 'true') requestAnimationFrame(() => schuetteln(target));
    }).observe(wurzel, { subtree: true, attributes: true, attributeFilter: ['aria-invalid'] });
  }

  /* ---------- Fokusrahmen, wo die App ihn ganz entfernt hat ---------- */
  if (an('fokus') && kann) {
    let rahmen = null;
    addEventListener('focusin', (ev) => {
      const e = ev.target;
      if (rahmen) { rahmen.cancel(); rahmen = null; }
      if (!(e instanceof Element) || !e.matches('a,button,summary,[role="button"],[role="tab"]') || !erlaubt(e) || !e.matches(':focus-visible')) return;
      const c = cs(e);
      if (c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) > 0) return;
      const o = '2px solid ' + (c.getPropertyValue('--accent').trim() || c.color);
      rahmen = e.animate([{ outline: o, outlineOffset: '2px' }, { outline: o, outlineOffset: '2px' }], { duration: 1, fill: 'forwards' });
    });
    addEventListener('focusout', () => { if (rahmen) { rahmen.cancel(); rahmen = null; } });
  }

  /* ---------- Fenster der App (Blätter, Ebenen) schließen weich ---------- */
  const FENSTER = '[role="dialog"],[role="alertdialog"],[aria-modal="true"],.sheet,.overlay,.modal,.blatt-hg,.dialog,.popup';
  const offen = new WeakMap(), schliesst = new WeakMap();
  const fensterMerken = (e) => {
    if (e.tagName === 'DIALOG' || eigen(e)) return;
    const c = cs(e);
    if (c.display !== 'none' && c.position === 'fixed' && c.visibility !== 'hidden') offen.set(e, c.display); else offen.delete(e);
  };
  const fensterPruefen = (e, geleert) => {
    const l = schliesst.get(e); if (l) { l.cancel(); schliesst.delete(e); }
    const vorher = offen.get(e);
    fensterMerken(e);
    if (!vorher || offen.has(e) || geleert || !erlaubt(e) || cs(e).display !== 'none') return;
    if (e.parentElement && !e.parentElement.getClientRects().length) return;
    // Bleibt 0,2 s sichtbar, nimmt aber keine Klicks mehr an. Für die App ist es schon zu.
    const a = e.animate([{ display: vorher, pointerEvents: 'none', opacity: 1 }, { display: vorher, pointerEvents: 'none', opacity: 0 }], { duration: 200, easing: 'ease-out' });
    schliesst.set(e, a); a.onfinish = () => schliesst.delete(e);
  };

  /* ---------- Icon-Wechsel ---------- */
  const nurZeichen = (e) => { const t = e.textContent.trim(); return t.length <= 3 && !/[\p{L}\p{N}]/u.test(t); };
  const iconRein = (e) => e.animate(ruhig() ? [{ opacity: .2 }, {}] : [{ opacity: .1, filter: 'blur(5px)', scale: '.7' }, { filter: 'blur(0)' }], { duration: 240, easing: WEICH });

  /* ---------- Beobachter: sammelt und arbeitet vor dem nächsten Bild ---------- */
  let sammel = [], geplant = false;
  const arbeiten = () => {
    geplant = false;
    const rec = sammel; sammel = [];
    const wurzeln = new Set(), fenster = new Set(), geleert = new Set(), rollt = [], icons = new Set();
    for (const r of rec) {
      const t = r.target;
      if (r.type === 'attributes') {
        if (!t.isConnected || eigen(t)) continue;
        if (r.attributeName === 'style' && !/display|visibility/.test((r.oldValue || '') + (t.getAttribute('style') || ''))) continue;
        if (t !== document.body && t !== wurzel) wurzeln.add(t);
        if (t.matches(FENSTER)) fenster.add(t);
        continue;
      }
      if (r.type === 'characterData') { if (t.parentElement) rollt.push([t.parentElement, r.oldValue || '', t.parentElement]); continue; }
      if (!t.isConnected || eigen(t)) continue;
      const neu = [...r.addedNodes], weg = [...r.removedNodes];
      const elemente = neu.filter((n) => n.nodeType === 1 && !eigen(n));
      elemente.forEach((n) => wurzeln.add(n));
      if (weg.length) { const f = t.closest(FENSTER); if (f) geleert.add(f); }
      if (weg.length && neu.length) {
        const b = t.closest('button');
        if (b && elemente.length === 1 && /^(svg|img|i|span)$/i.test(elemente[0].tagName) && nurZeichen(b)) icons.add(elemente[0]);
        for (const [e, alt] of vergleichen(weg, neu)) rollt.push([e, alt, t]);
      }
    }
    if (an('schliessen') && kann) {
      for (const w of wurzeln) if (w.isConnected) w.querySelectorAll(FENSTER).forEach(fensterMerken);
      for (const w of wurzeln) if (w.isConnected && w.matches(FENSTER) && !fenster.has(w)) fensterMerken(w);
      for (const f of fenster) fensterPruefen(f, geleert.has(f));
    }
    if (an('staffeln') && kann && wurzeln.size) kartenSuchen([...wurzeln].slice(0, 80), false);
    if (an('ziffern') && rollt.length) {
      const takte = new Map();
      const letzte = new Map(); for (const [e, alt, k] of rollt) if (!letzte.has(e)) letzte.set(e, [alt, k]);
      // Sparsam: nur die vier größten sichtbaren Zahlen
      const dran = [...letzte].filter(([e]) => e.isConnected && !eigen(e) && imBild(e.getBoundingClientRect()))
        .sort((a, b) => parseFloat(cs(b[0]).fontSize) - parseFloat(cs(a[0]).fontSize));
      let frei4 = 4;
      for (const [e, [alt, k]] of dran) {
        if (!takte.has(k)) takte.set(k, imTakt(k));
        if (frei4 && !takte.get(k) && rollen(e, alt)) frei4--;
      }
    }
    if (an('icon') && kann) for (const i of icons) if (erlaubt(i) && imBild(i.getBoundingClientRect())) iconRein(i);
    if (wurzeln.size) beruhigt();
  };
  const planen = () => { if (geplant) return; geplant = true; requestAnimationFrame(arbeiten); };
  const beobachter = new MutationObserver((r) => {
    if (document.hidden) { if (sammel.length > 500) sammel = []; }
    sammel.push(...r); planen();
  });

  /* ---------- Wenn Ruhe ist: Schatten, Schrift, Knopftext, Rand ---------- */
  const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = (f) => { probe.clearRect(0, 0, 1, 1); probe.fillStyle = '#0000'; probe.fillStyle = f; probe.fillRect(0, 0, 1, 1); return [...probe.getImageData(0, 0, 1, 1).data]; };
  const SCHWARZ = /rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*([\d.]+%?)\s*\)|rgb\(\s*0\s+0\s+0\s*\/\s*([\d.]+%?)\s*\)/g;
  let blaetter = -1;
  const duenn = new Set();
  const regelnLesen = () => {
    if (document.styleSheets.length === blaetter) return;
    blaetter = document.styleSheets.length; eigeneDruck = null;
    regeln((r) => {
      const s = r.style;
      const gewicht = parseInt(s.fontWeight, 10);
      if (gewicht && gewicht < 400 && r.selectorText) duenn.add(r.selectorText);
      if (!an('schatten')) return;
      const namen = [];
      if (s.boxShadow) namen.push('box-shadow');
      for (let i = 0; i < s.length; i++) if (s[i].startsWith('--') && /(^|\s)-?\d+(px|rem)?\s+-?\d/.test(s.getPropertyValue(s[i]))) namen.push(s[i]);
      for (const n of namen) {
        const v = s.getPropertyValue(n), neu = v.replace(SCHWARZ, (_, a, b) => `rgb(var(--fs-schatten) / ${a || b})`);
        if (neu !== v) s.setProperty(n, neu, s.getPropertyPriority(n));
      }
    });
  };
  // Schattenton = sehr dunkle Stufe des Untergrunds im selben Farbton; neutraler Grund bleibt Schwarz
  const tonBestimmen = () => {
    let q = rgba(cs(document.body).backgroundColor); if (q[3] < 128) q = rgba(cs(wurzel).backgroundColor);
    const [r, g, b, a] = q, max = Math.max(r, g, b), min = Math.min(r, g, b);
    if (a < 128 || max - min < 5) { schattenTon = '0 0 0'; return; }
    // Farbigkeit bei hellem Grund verstärken, sonst bliebe das Dunkle grau
    const ziel = Math.min(58, max * .8);
    schattenTon = [r, g, b].map((v) => Math.round(ziel * (max > 160 ? .55 + .45 * (v - min) / (max - min) : v / max))).join(' ');
  };
  const einzeiligPruefen = () => {
    const alle = [...document.querySelectorAll('button:not([data-fs-einzeilig])')].filter((b) => !b._fsGeprueft).slice(0, 80);
    for (const b of alle) {
      const t = nurText(b); if (!t || !b.getClientRects().length) continue;
      b._fsGeprueft = true;
      if (!erlaubt(b) || t.data.trim().length > 30 || t.data.includes('\n') && cs(b).whiteSpace.startsWith('pre')) continue;
      const reihe = document.createRange(); reihe.selectNodeContents(t);
      const zeilen = () => new Set([...reihe.getClientRects()].map((r) => Math.round(r.top))).size;
      if (zeilen() < 2) continue;
      const eltern = b.parentElement, breit = () => [b.scrollWidth - b.clientWidth, eltern.scrollWidth - eltern.clientWidth, wurzel.scrollWidth - wurzel.clientWidth];
      const nachbarn = () => [...eltern.children].filter((x) => x !== b).map((x) => x.offsetHeight + '/' + x.offsetTop).join();
      const vor = breit(), nb = nachbarn(), hoch = eltern.offsetHeight;
      // Rutscht ein Nachbar in die nächste Reihe, wächst der Rahmen: dann lieber zweizeilig lassen
      const passt = () => eltern.offsetHeight <= hoch && breit().every((v, i) => v <= Math.max(0, vor[i])) && nachbarn().split(',').every((x, i) => parseInt(x, 10) <= parseInt(nb.split(',')[i], 10) || !x);
      b.dataset.fsEinzeilig = '';
      if (passt()) continue;
      const gr = parseFloat(cs(b).fontSize) * .92;
      if (gr >= 13) { b.style.setProperty('--fs-klein', gr + 'px'); b.dataset.fsEinzeilig = 'klein'; if (passt()) continue; b.style.removeProperty('--fs-klein'); if (!b.getAttribute('style')) b.removeAttribute('style'); }
      delete b.dataset.fsEinzeilig;
    }
  };
  let gemeldet = false;
  const randPruefen = () => {
    const h = cs(wurzel).overflowX, b = cs(document.body).overflowX;
    if (!randZu && (h !== 'visible' || b !== 'visible')) return; // App regelt es selbst
    const ueber = wurzel.scrollWidth - wurzel.clientWidth;
    // Bis 24 px ist es fast immer Zierde. Mehr wird nur gemeldet, sonst wäre Inhalt unerreichbar abgeschnitten.
    randZu = ueber > 0 && ueber <= 24;
    if (ueber > 24 && !gemeldet) { gemeldet = true; console.info('Feinschliff: Seite ist ' + ueber + ' px zu breit, Feinschliff.pruefen() zeigt die Elemente'); }
  };
  let ruheUhr;
  const beruhigt = () => { clearTimeout(ruheUhr); ruheUhr = setTimeout(aufraeumen, 250); };
  const aufraeumen = () => {
    if (!document.body || document.hidden) return;
    regelnLesen();
    if (an('schatten')) tonBestimmen();
    if (an('schrift')) for (const s of duenn) try { document.querySelectorAll(s).forEach((e) => { if (!e.dataset.fsKraeftig && erlaubt(e) && parseFloat(cs(e).fontSize) < 16 && e.textContent.trim()) e.dataset.fsKraeftig = '1'; }); } catch (x) { /* Auswahl mit Pseudo-Element */ }
    if (an('einzeilig')) einzeiligPruefen();
    if (an('rand')) randPruefen();
    zusatzSetzen();
  };

  /* ---------- Funktionen für die Apps ---------- */
  const el = (e) => (typeof e === 'string' ? document.querySelector(e) : e);
  const fertig = (a) => a.finished.catch(() => {});
  const setzen = (e, neu) => { if (typeof neu === 'string' && neu.includes('<')) e.innerHTML = neu; else if (neu instanceof Node) e.replaceChildren(neu); else e.textContent = neu; };
  const api = {
    // const r = Feinschliff.ring(knopf); await speichern(); r.haken();
    ring(ziel) {
      const e = el(ziel);
      const h = document.createElement('span'); h.className = 'fs-ring'; h.dataset.feinschliff = ''; h.setAttribute('aria-hidden', 'true');
      h.innerHTML = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" pathLength="100" stroke-dasharray="28 72"/><path d="M7.2 12.6l3.2 3.2 6.4-7" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100"/></svg>';
      if (cs(e).position === 'static') e.style.position = 'relative';
      vorigeWeg(e); verstecken(e, null);
      e.append(h); e.setAttribute('aria-busy', 'true');
      const [kreis, haken] = h.querySelectorAll('circle,path');
      kreis.style.transformOrigin = '12px 12px';
      const dreh = kreis.animate(ruhig() ? [{ opacity: .3 }, { opacity: 1 }, { opacity: .3 }] : [{ rotate: '0deg' }, { rotate: '360deg' }], { duration: ruhig() ? 1400 : 800, iterations: Infinity });
      let vorbei = false;
      const weg = async (ms) => {
        await new Promise((r) => setTimeout(r, ms));
        await fertig(h.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' }));
        h.remove(); zeigen(e); e.animate([{ opacity: .4 }, {}], { duration: 180 });
      };
      return {
        async haken(ms = 800) {
          if (vorbei) return; vorbei = true; e.removeAttribute('aria-busy');
          await fertig(kreis.animate([{ strokeDasharray: '28 72' }, { strokeDasharray: '100 0' }], { duration: 220, easing: 'ease-out', fill: 'forwards' }));
          dreh.cancel();
          await fertig(haken.animate([{ strokeDashoffset: 100 }, { strokeDashoffset: 0 }], { duration: ruhig() ? 1 : 240, easing: 'ease-out', fill: 'forwards' }));
          await weg(ms);
        },
        async fehler() {
          if (vorbei) return; vorbei = true; e.removeAttribute('aria-busy');
          await weg(0);
          if (!ruhig()) await fertig(e.animate([{ translate: '0' }, { translate: '-5px' }, { translate: '5px' }, { translate: '-3px' }, { translate: '0' }], { duration: 300 }));
        }
      };
    },
    icon(ziel, neu) {
      const e = el(ziel), r = e.getBoundingClientRect();
      const alt = document.createElement('div'); alt.innerHTML = e.innerHTML; alt.querySelectorAll('[id]').forEach((x) => x.removeAttribute('id'));
      const stilAlt = schriftVon(e);
      setzen(e, neu);
      const kind = e.children.length === 1 && !nurText(e) ? e.children[0] : null;
      if (!imBild(r)) return;
      if (kind) iconRein(kind); else e.animate([{ color: 'transparent' }, {}], { duration: 240 });
      if (ruhig() || inDialog(e)) return;
      const d = ebene(); d.append(alt);
      alt.style.cssText = `position:absolute;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;display:grid;place-items:center;${stilAlt}`;
      wurzel.append(d);
      const weg = () => { ebenen.delete(weg); d.remove(); }; ebenen.add(weg);
      alt.animate([{ opacity: 1, filter: 'blur(0)' }, { opacity: 0, filter: 'blur(5px)', scale: '.7' }], { duration: 220, easing: 'ease-out', fill: 'forwards' }).onfinish = weg;
    },
    ziffern(ziel, neu) {
      const e = el(ziel), alt = e.textContent; if (alt === String(neu)) return;
      zuletzt.set(e, performance.now()); // der Beobachter soll nicht ein zweites Mal rollen
      e.textContent = neu; rollen(e, alt);
    },
    textWechsel(ziel, neu) {
      const e = el(ziel); vorigeWeg(e);
      const k = nurText(e), vor = k && zeichenOrte(k);
      zuletzt.set(e, performance.now());
      if (e.textContent === neu) return;
      e.textContent = neu;
      const nach = e.firstChild && zeichenOrte(e.firstChild);
      if (ruhig() || !vor || !nach || !kopieMoeglich(e) || !frei(e, nach)) { e.animate([{ opacity: .2 }, {}], { duration: 200 }); return; }
      // längste gemeinsame Buchstabenfolge gleitet, der Rest blendet
      const n = vor.length, m = nach.length, T = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
      for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) T[i][j] = vor[i].z === nach[j].z ? T[i + 1][j + 1] + 1 : Math.max(T[i + 1][j], T[i][j + 1]);
      const d = ebene(); d.style.cssText += ';' + schriftVon(e);
      const lege = (o, von, bis) => { const s = document.createElement('div'); s.textContent = o.z; s.style.cssText = `position:absolute;left:${o.x}px;top:${o.y}px;height:${o.h}px;line-height:${o.h}px;white-space:pre`; d.append(s); s.animate([von, bis], { duration: 300, easing: WEICH, fill: 'both' }); };
      for (let i = 0, j = 0; i < n || j < m;) {
        if (i < n && j < m && vor[i].z === nach[j].z) { lege(nach[j], { translate: `${vor[i].x - nach[j].x}px ${vor[i].y - nach[j].y}px` }, { translate: '0 0' }); i++; j++; }
        else if (j >= m || (i < n && T[i + 1][j] >= T[i][j + 1])) lege(vor[i++], { opacity: 1, filter: 'blur(0)' }, { opacity: 0, filter: 'blur(3px)' });
        else lege(nach[j++], { opacity: 0, filter: 'blur(3px)' }, { opacity: 1, filter: 'blur(0)' });
      }
      wurzel.append(d);
      let uhr;
      const weg = () => { clearTimeout(uhr); ebenen.delete(weg); d.remove(); zeigen(e); };
      verstecken(e, weg);
      uhr = setTimeout(weg, 310); ebenen.add(weg);
    },
    staffeln(ziel) {
      const l = ziel instanceof Element || typeof ziel === 'string' ? [...el(ziel).children] : [...ziel];
      l.forEach((e) => gesehen.add(kennung(e)));
      einblenden(l.filter((e) => imBild(e.getBoundingClientRect())));
    },
    async schliessen(ziel, { nach } = {}) {
      const e = el(ziel), k = nach && el(nach), r = e.getBoundingClientRect();
      if (ruhig() || !k) return fertig(e.animate([{}, ruhig() ? { opacity: 0 } : { opacity: 0, scale: '.97' }], { duration: 200, easing: 'ease-in' }));
      const q = k.getBoundingClientRect();
      const dx = q.left + q.width / 2 - r.left - r.width / 2, dy = q.top + q.height / 2 - r.top - r.height / 2;
      return fertig(e.animate([
        { translate: '0 0', scale: '1 1', opacity: 1 },
        { translate: `${dx * .35}px ${dy * .4}px`, scale: '.55 .8', opacity: .95, offset: .5 },
        { translate: `${dx}px ${dy}px`, scale: `${Math.max(.02, q.width / r.width)} .03`, opacity: 0 }
      ], { duration: 340, easing: 'cubic-bezier(.5,0,.8,.4)' }));
    },
    async bogen(von, nach, { inhalt } = {}) {
      const a = el(von).getBoundingClientRect(), b = el(nach).getBoundingClientRect();
      const stoss = () => el(nach).animate([{ scale: '1' }, { scale: '1.12' }, { scale: '1' }], { duration: 220 });
      if (ruhig()) return;
      const d = ebene(), s = document.createElement('div');
      if (inhalt) setzen(s, inhalt); else { s.style.cssText = 'width:14px;height:14px;border-radius:50%;background:var(--accent,currentColor)'; }
      s.style.position = 'absolute'; s.style.left = a.left + a.width / 2 + 'px'; s.style.top = a.top + a.height / 2 + 'px';
      d.append(s); wurzel.append(d);
      const dx = b.left + b.width / 2 - a.left - a.width / 2, dy = b.top + b.height / 2 - a.top - a.height / 2, hoch = Math.min(120, 40 + Math.abs(dx) * .3);
      const bilder = Array.from({ length: 13 }, (_, i) => { const t = i / 12; return { transform: `translate(-50%,-50%) translate(${dx * t}px,${dy * t - hoch * 4 * t * (1 - t)}px) scale(${1 - .5 * t})`, opacity: t > .9 ? .4 : 1 }; });
      await fertig(s.animate(bilder, { duration: 400, easing: 'ease-in-out', fill: 'forwards' }));
      d.remove(); stoss();
    },
    leuchten(ein) {
      let l = wurzel.querySelector(':scope>.fs-leuchten');
      if (!ein) { if (l) { l.classList.add('fs-aus'); l.animate([{}, { opacity: 0 }], { duration: 300, fill: 'forwards' }).onfinish = () => l.remove(); } return; }
      if (l && !l.classList.contains('fs-aus')) return;
      if (l) l.remove();
      l = document.createElement('div'); l.className = 'fs-leuchten'; l.dataset.feinschliff = ''; l.setAttribute('aria-hidden', 'true'); wurzel.append(l);
      l.animate([{ opacity: 0 }, { opacity: ruhig() ? .7 : .55 }], { duration: 300 });
      l.animate(ruhig() ? [{ opacity: .7 }, { opacity: .7 }] : [{ opacity: .55 }, { opacity: 1 }, { opacity: .55 }], { duration: 2400, delay: 300, iterations: Infinity, easing: 'ease-in-out' });
    },
    pruefen() {
      const b = wurzel.clientWidth;
      return [...document.body.querySelectorAll('*')].filter((e) => {
        const r = e.getBoundingClientRect(); if (!r.width || (r.right <= b + 1 && r.left >= -1)) return false;
        for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (cs(p).overflowX !== 'visible') return false;
        return cs(e).position !== 'fixed';
      });
    }
  };
  window.Feinschliff = api;

  /* ---------- Start ---------- */
  const start = () => {
    if (kann) document.querySelectorAll(FENSTER).forEach(fensterMerken);
    // Was schon gemalt ist, nicht noch einmal einblenden (würde blitzen)
    const gemalt = performance.getEntriesByName('first-contentful-paint').length > 0;
    if (an('staffeln') && kann) kartenSuchen([document.body], gemalt);
    beobachter.observe(document.body, { subtree: true, childList: true, characterData: true, characterDataOldValue: true, attributes: true, attributeOldValue: true, attributeFilter: ['class', 'hidden', 'style'] });
    beruhigt();
  };
  if (document.body) start(); else addEventListener('DOMContentLoaded', start);
  addEventListener('load', beruhigt);
  let breite = innerWidth;
  addEventListener('resize', () => {
    if (innerWidth === breite) return; breite = innerWidth;
    document.querySelectorAll('button').forEach((b) => { b._fsGeprueft = false; if ('fsEinzeilig' in b.dataset) { delete b.dataset.fsEinzeilig; b.style.removeProperty('--fs-klein'); } });
    beruhigt();
  }, { passive: true });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', beruhigt);
})();
