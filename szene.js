/* Lebender Hintergrund: jede App bekommt ein eigenes, ruhiges Motiv (22. Dezember 2026).
   Einbau als letztes Skript in index.html:
   <script src="szene.js" data-szene="dampf" data-farben="--accent,#d9a441" defer></script>
   data-farben = CSS-Variablen der App oder feste Farben (folgen Hell und Dunkel von selbst).
   data-kraft  = Deckkraft-Faktor, Standard 1.
   Schont den Akku: 30 Bilder pro Sekunde, Pause im Hintergrund, Standbild bei „Bewegung reduzieren“.
   Liegt das Gruppen-Tor oder die Anmeldung über der App, zieht das Motiv dorthin um. */
(() => {
  const s = document.currentScript, SZENE = s.dataset.szene, KRAFT = +(s.dataset.kraft || 1);
  const FARBEN = (s.dataset.farben || '--accent').split(',').map((f) => f.trim());
  const TAU = Math.PI * 2, sin = Math.sin, cos = Math.cos, rnd = (a, b) => a + Math.random() * (b - a);
  const mod = (a, b) => ((a % b) + b) % b;
  const ruhe = matchMedia('(prefers-reduced-motion: reduce)'), dunkelMq = matchMedia('(prefers-color-scheme: dark)');

  const stil = document.createElement('style');
  stil.textContent = 'body{isolation:isolate}' +
    '#szene{position:fixed;top:0;left:0;width:100vw;height:100vh;height:100lvh;z-index:-1;pointer-events:none;display:block}' +
    '#gruppe-tor>#szene,#cl>#szene,#anmeldung>#szene{z-index:0;margin:0}#gruppe-tor>.gruppe-karte,#cl>form,#anmeldung>:not(#szene){position:relative;z-index:1}' +
    // Tor: Hauptknopf in der App-Farbe statt Grau, Karte klar vom Motiv getrennt, keine fremden Überschriften-Stile
    '#gruppe-tor .gruppe-karte{background:rgba(18,21,31,.8)}' +
    '#gruppe-tor .gruppe-karte h2{display:block;text-align:center;color:#fff;text-transform:none}' +
    '#gruppe-tor .gruppe-karte button:not(.zart){background:var(--tor-akzent,#dfe5f2);color:#10131c}' +
    // Code-Knopf unter Hinweisen und Fenstern statt darüber; Passwort-Auge ohne den Knopf-Stil der Anmeldung
    '#gruppe-code-knopf{z-index:19}body #cl button.pw-auge{background:none!important;box-shadow:none!important;min-height:0}' +
    '@media print{#szene{display:none!important}}';
  document.head.appendChild(stil);

  const c = document.createElement('canvas');
  c.id = 'szene'; c.setAttribute('aria-hidden', 'true');
  const g = c.getContext('2d');
  const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  let w, h, F, dunkel, a0, male, zuletzt = 0, lauf = 0;

  const rgb = (f) => { probe.clearRect(0, 0, 1, 1); probe.fillStyle = '#888'; probe.fillStyle = f; probe.fillRect(0, 0, 1, 1); return [...probe.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const hell = (q) => (q[0] * .299 + q[1] * .587 + q[2] * .114) / 255;
  const auf = (q, ziel) => { let z = q; for (let i = 0; i < 12 && hell(z) < ziel; i++) z = z.map((v) => v + (255 - v) * .14); return z.map(Math.round); };
  const farbe = (i, a) => { const q = F[i % F.length]; return 'rgba(' + q[0] + ',' + q[1] + ',' + q[2] + ',' + Math.max(0, Math.min(1, a * a0)) + ')'; };
  // Anzahl passend zur Fläche: Handy = n, großer Bildschirm höchstens dreimal so viel
  const viele = (n, f) => Array.from({ length: Math.round(n * Math.min(3, Math.max(.8, w * h / 330000))) }, (_, i) => f(i));
  const punkt = (x, y, r, f) => { g.fillStyle = f; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
  // Lichtflecken und Lichtbahnen einmal vorzeichnen und dann nur noch kopieren: spart jedes Bild viel Rechenzeit
  const vorlagen = {};
  const vorlage = (name, b, h, male) => vorlagen[name] || (vorlagen[name] = (() => { const v = document.createElement('canvas'); v.width = b; v.height = h; male(v.getContext('2d')); return v; })());
  const deck = (a) => Math.max(0, Math.min(1, a * a0));
  const schein = (x, y, r, i, a) => {
    const k = i % F.length, bild = vorlage('s' + k, 128, 128, (p) => { const v = p.createRadialGradient(64, 64, 0, 64, 64, 64); v.addColorStop(0, 'rgb(' + F[k] + ')'); v.addColorStop(1, 'rgba(' + F[k] + ',0)'); p.fillStyle = v; p.fillRect(0, 0, 128, 128); });
    g.globalAlpha = deck(a); g.drawImage(bild, x - r, y - r, r * 2, r * 2); g.globalAlpha = 1;
  };
  const linie = (f, b = 1) => { g.strokeStyle = f; g.lineWidth = b; g.lineCap = g.lineJoin = 'round'; };
  const bei = (x, y, dreh, gr, f) => { g.save(); g.translate(x, y); g.rotate(dreh); g.scale(gr, gr); f(); g.restore(); };

  // Jede Szene baut einmal auf und gibt ihre Zeichenfunktion zurück (t in Sekunden)
  const SZENEN = {
    // Agenten-Fabrik: ineinandergreifende Zahnräder am Rand, Funken steigen auf
    zahnraeder() {
      const rad = (x, y, r, z, dreh, i) => bei(x, y, dreh, 1, () => {
        linie(farbe(i, .3), 1.5); g.beginPath();
        for (let k = 0; k < z; k++) { const p = TAU / z, a = k * p; g.arc(0, 0, r, a, a + p * .42); g.arc(0, 0, r * (1 - 1.9 / z * 1.6), a + p * .5, a + p * .92); }
        g.closePath(); g.stroke(); g.beginPath(); g.arc(0, 0, r * .55, 0, TAU); g.moveTo(r * .16, 0); g.arc(0, 0, r * .16, 0, TAU); g.stroke();
        for (let k = 0; k < 5; k++) { const a = k / 5 * TAU; g.beginPath(); g.moveTo(cos(a) * r * .16, sin(a) * r * .16); g.lineTo(cos(a) * r * .55, sin(a) * r * .55); g.stroke(); }
      });
      const R = Math.min(170, w * .3), funken = viele(16, () => ({ x: rnd(0, w), y: rnd(0, h), v: rnd(8, 22), r: rnd(.8, 2) }));
      return (t) => {
        rad(w - R * .25, h * .2, R, 24, t * .05, 0); rad(w - R * 1.62, h * .2 + R * .62, R * .5, 12, -t * .1 + .13, 1);
        rad(R * .1, h * .78, R * 1.1, 26, -t * .045, 1); rad(R * 1.45, h * .78 + R * .82, R * .5, 12, t * .1, 0);
        for (const p of funken) punkt(p.x + sin(t + p.y) * 6, mod(p.y - t * p.v, h), p.r, farbe(0, .35 + .25 * sin(t * 2 + p.x)));
      };
    },
    // Anouk: Wolken, abends Mond und Sterne
    wolken() {
      const wolken = viele(6, (i) => ({ x: rnd(0, w), y: h * (.06 + i * .15) + rnd(-20, 20), g: rnd(.8, 1.6), v: rnd(3, 8) }));
      const sterne = viele(34, () => ({ x: rnd(0, w), y: rnd(0, h * .9), r: rnd(.5, 1.5), p: rnd(0, TAU) }));
      const a = () => dunkel ? .17 : .3;
      return (t) => {
        if (dunkel) { for (const p of sterne) punkt(p.x, p.y, p.r, farbe(1, .2 + .3 * (1 + sin(t * .9 + p.p)) / 2)); schein(w * .82, h * .13, 120, 1, .28); }
        for (const p of wolken) bei(mod(p.x + t * p.v, w + 260) - 130, p.y + sin(t * .3 + p.x) * 5, 0, p.g, () => {
          for (const [x, y, r] of [[-44, 8, 34], [-14, -8, 44], [22, -4, 40], [50, 9, 30], [2, 12, 40]]) schein(x, y, r, 0, a());
        });
      };
    },
    // Mein Baby: Luftballons steigen
    ballons() {
      const b = viele(8, (i) => ({ x: rnd(20, w - 20), y: rnd(0, h), v: rnd(7, 15), r: rnd(13, 26), i, p: rnd(0, TAU) }));
      return (t) => { for (const p of b) bei(p.x + sin(t * .5 + p.p) * 14, mod(p.y - t * p.v, h + 160) - 80, sin(t * .5 + p.p) * .1, p.r / 20, () => {
        g.fillStyle = farbe(p.i, .2); g.beginPath(); g.ellipse(0, 0, 17, 21, 0, 0, TAU); g.moveTo(-3.5, 25); g.lineTo(0, 20); g.lineTo(3.5, 25); g.fill();
        g.fillStyle = farbe(p.i, .14); g.beginPath(); g.ellipse(-6, -8, 4, 6.5, .5, 0, TAU); g.fill();
        linie(farbe(p.i, .32), 1); g.beginPath(); g.moveTo(0, 25); g.bezierCurveTo(6, 36, -6, 46, sin(t + p.p) * 5, 60); g.stroke();
      }); };
    },
    // Für dich: zwei Lichter, die umeinander kreisen und eine Spur ziehen
    zwei() {
      const staub = viele(18, () => ({ x: rnd(0, w), y: rnd(0, h), r: rnd(.8, 2.2), p: rnd(0, TAU) }));
      const ort = (t, k) => { const mx = w * (.5 + .3 * sin(t * .11)), my = h * (.48 + .34 * sin(t * .083 + 1)), r = 34 + 16 * sin(t * .31); return [mx + cos(t * .8 + k * Math.PI) * r, my + sin(t * .8 + k * Math.PI) * r]; };
      return (t) => {
        for (const p of staub) punkt(p.x + sin(t * .2 + p.p) * 12, p.y + cos(t * .17 + p.p) * 12, p.r, farbe(p.r > 1.5 ? 1 : 0, .16 + .14 * sin(t * .8 + p.p)));
        for (let k = 0; k < 2; k++) {
          for (let i = 60; i > 0; i--) { const [x, y] = ort(t - i * .07, k); punkt(x, y, 3.4 * (1 - i / 62), farbe(k, .3 * (1 - i / 60))); }
          const [x, y] = ort(t, k); schein(x, y, 54, k, .38); punkt(x, y, 4, farbe(k, .8));
        }
      };
    },
    // Bucket Shot: Polarlicht über Sternen, ab und zu eine Sternschnuppe
    polarlicht() {
      const sterne = viele(46, () => ({ x: rnd(0, w), y: rnd(0, h), r: rnd(.4, 1.4), p: rnd(0, TAU) }));
      return (t) => {
        for (const p of sterne) punkt(p.x, p.y, p.r, 'rgba(230,240,255,' + (.18 + .3 * (1 + sin(t + p.p)) / 2) + ')');
        const schritt = Math.max(5, w / 110);
        for (let b = 0; b < 3; b++) for (let x = -schritt; x < w + schritt; x += schritt) {
          const y = h * (.2 + b * .17) + sin(x * .006 + t * .16 + b * 2) * 46 + sin(x * .015 - t * .11 + b) * 18;
          const lang = 120 + 70 * sin(x * .011 + t * .23 + b), k = b % F.length;
          const bahn = vorlage('p' + k, 4, 256, (p) => { const v = p.createLinearGradient(0, 0, 0, 256); v.addColorStop(0, 'rgba(' + F[k] + ',0)'); v.addColorStop(.85, 'rgb(' + F[k] + ')'); v.addColorStop(1, 'rgba(' + F[k] + ',0)'); p.fillStyle = v; p.fillRect(0, 0, 4, 256); });
          g.globalAlpha = deck(.13 + .08 * sin(x * .03 + t * .5 + b)); g.drawImage(bahn, x, y - lang, schritt + .6, lang + 14); g.globalAlpha = 1;
        }
        const n = Math.floor(t / 9), q = (t % 9) / 1.1;
        if (q < 1) { const x = w * mod(n * .37, .7) + q * 190, y = h * (.08 + mod(n * .23, .3)) + q * 80, v = g.createLinearGradient(x, y, x - 80, y - 34); v.addColorStop(0, 'rgba(255,255,255,' + .8 * (1 - q) + ')'); v.addColorStop(1, 'rgba(255,255,255,0)'); linie(v, 1.6); g.beginPath(); g.moveTo(x, y); g.lineTo(x - 80, y - 34); g.stroke(); }
      };
    },
    // Bug-Out-Bag: Höhenlinien, die sich langsam verschieben, mit Kompassnadel
    hoehenlinien() {
      const berge = [[.18, .24, 1.1], [.92, .56, 1.25], [.22, .9, 1]];
      return (t) => {
        for (const [bx, by, bg] of berge) for (let r = 1; r < 9; r++) {
          linie(farbe(r % 4 ? 0 : 1, r % 4 ? .15 : .26), r % 4 ? 1 : 1.5); g.beginPath();
          for (let k = 0; k <= 60; k++) { const a = k / 60 * TAU, q = r * 21 * bg * (1 + .17 * sin(a * 3 + t * .1 + r * .16 + bx * 9) + .1 * sin(a * 5 - t * .07 + by * 7)); g[k ? 'lineTo' : 'moveTo'](w * bx + cos(a) * q, h * by + sin(a) * q * .8); }
          g.closePath(); g.stroke();
        }
      };
    },
    // Daily Prompter: Stimme als Wellenform
    stimme() {
      return (t) => {
        const n = Math.floor(w / 9);
        for (let i = 0; i <= n; i++) { const x = i * 9 + 3, q = sin(i / n * Math.PI), a = 5 + 82 * q * Math.abs(sin(i * .31 + t * .9) * sin(i * .12 - t * .55) + .28 * sin(i * .9 + t * 1.7)); g.fillStyle = farbe(i % 9 ? 0 : 1, .16 + .16 * q); g.beginPath(); g.roundRect(x, h * .5 - a, 3, a * 2, 1.5); g.fill(); }
        schein(w * .5, h * .5, Math.min(w, 520) * .7, 0, .1 + .03 * sin(t * .8));
      };
    },
    // Finanzrechner: Kurven laufen durch, Messpunkte leuchten auf
    kurven() {
      const y = (x, k, t) => h * (.3 + k * .24) - (x / w - .5) * h * .1 + sin(x * .011 + k * 2 + t * .15) * 30 + sin(x * .027 - t * .1 + k) * 12;
      return (t) => {
        for (let k = 0; k < 3; k++) {
          const v = g.createLinearGradient(0, h * (.24 + k * .24), 0, h * (.44 + k * .24)); v.addColorStop(0, farbe(k, .12)); v.addColorStop(1, farbe(k, 0));
          g.beginPath(); for (let x = 0; x <= w + 8; x += 8) g[x ? 'lineTo' : 'moveTo'](x, y(x, k, t)); linie(farbe(k, .32), 1.8); g.stroke();
          g.lineTo(w + 8, h * (.46 + k * .24)); g.lineTo(0, h * (.46 + k * .24)); g.fillStyle = v; g.fill();
          for (let i = 0; i < 2; i++) { const x = mod(t * (16 + k * 5) + i * w * .55 + k * 120, w + 40) - 20; schein(x, y(x, k, t), 24, k, .35); punkt(x, y(x, k, t), 3, farbe(k, .75)); }
        }
      };
    },
    // Wochenbild: Unschärfekreise, die langsam scharf und wieder weich werden
    bokeh() {
      const b = viele(15, (i) => ({ x: rnd(0, w), y: rnd(0, h), r: rnd(16, 62), i, p: rnd(0, TAU), v: rnd(.05, .13) }));
      return (t) => { for (const p of b) {
        const x = p.x + sin(t * p.v + p.p) * 40, y = p.y + cos(t * p.v * .8 + p.p) * 34, q = (1 + sin(t * .22 + p.p)) / 2, a = .05 + .09 * q;
        const v = g.createRadialGradient(x, y, p.r * .3, x, y, p.r); v.addColorStop(0, farbe(p.i, a * .7)); v.addColorStop(.86, farbe(p.i, a)); v.addColorStop(.94, farbe(p.i, a + .12 * q)); v.addColorStop(1, farbe(p.i, 0));
        punkt(x, y, p.r, v);
      } };
    },
    // Habit-Tracker: Sternbilder, Tag für Tag verbunden
    kette() {
      const p = viele(30, (i) => ({ x: rnd(0, w), y: rnd(0, h), p: rnd(0, TAU), i }));
      return (t) => {
        const o = p.map((q) => [q.x + sin(t * .09 + q.p) * 26, q.y + cos(t * .075 + q.p) * 26]);
        for (let i = 0; i < o.length; i++) for (let k = i + 1; k < o.length; k++) { const d = Math.hypot(o[i][0] - o[k][0], o[i][1] - o[k][1]); if (d < 105) { linie(farbe(0, .3 * (1 - d / 105)), 1); g.beginPath(); g.moveTo(...o[i]); g.lineTo(...o[k]); g.stroke(); } }
        o.forEach(([x, y], i) => { const a = (1 + sin(t * .7 + p[i].p)) / 2; if (i % 5 === 0) schein(x, y, 18, i, .3 * a); punkt(x, y, i % 5 ? 1.5 : 2.6, farbe(i, .35 + .4 * a)); });
      };
    },
    // Haus-Cockpit: kleine Straße, Fenster gehen an und aus, Rauch steigt
    strasse() {
      const haeuser = []; for (let x = -10, i = 0; x < w; i++) { const b = rnd(48, 82), ho = rnd(44, 96); haeuser.push({ x, b, ho, i, f: Array.from({ length: 4 }, () => rnd(0, 40)) }); x += b + rnd(4, 14); }
      return (t) => {
        const boden = innerHeight - 58;
        for (const q of haeuser) {
          const o = boden - q.ho; g.fillStyle = farbe(0, dunkel ? .17 : .12); g.beginPath(); g.rect(q.x, o, q.b, h - o); g.moveTo(q.x - 5, o); g.lineTo(q.x + q.b / 2, o - q.b * .42); g.lineTo(q.x + q.b + 5, o); g.fill();
          q.f.forEach((p, k) => { const an = sin(t * .16 + p) > -.15; g.fillStyle = farbe(1, an ? .62 : .1); g.fillRect(q.x + q.b * (k % 2 ? .58 : .2), o + 12 + (k > 1 ? 24 : 0), q.b * .22, 13); });
          if (q.i % 2 === 0) for (let k = 0; k < 7; k++) { const z = mod(t * .11 + k / 7 + q.x, 1); punkt(q.x + q.b * .78 + sin(t * .5 + z * 5) * 9 * z + z * 16, o - q.b * .26 - z * 130, 3 + z * 11, farbe(0, .13 * (1 - z))); }
        }
      };
    },
    // Kammer: Vorratsgläser schweben, der Inhalt wippt
    glaeser() {
      const b = viele(9, (i) => ({ x: rnd(10, w - 10), y: h / 9 * (i % 9) + rnd(0, 50), g: rnd(.75, 1.35), p: rnd(0, TAU), i, voll: rnd(.35, .85) }));
      return (t) => { for (const p of b) bei(p.x + sin(t * .2 + p.p) * 10, p.y + cos(t * .26 + p.p) * 12, sin(t * .3 + p.p) * .13, p.g, () => {
        const o = 26 - 44 * p.voll; g.fillStyle = farbe(p.i, .17); g.beginPath(); g.moveTo(-16, o + sin(t + p.p) * 2); g.quadraticCurveTo(0, o - sin(t + p.p) * 4, 16, o - sin(t + p.p) * 2); g.lineTo(16, 22); g.quadraticCurveTo(16, 27, 11, 27); g.lineTo(-11, 27); g.quadraticCurveTo(-16, 27, -16, 22); g.fill();
        linie(farbe(p.i, .32), 1.5); g.beginPath(); g.roundRect(-18, -20, 36, 49, 8); g.stroke(); g.beginPath(); g.roundRect(-14, -29, 28, 8, 3); g.stroke();
      }); };
    },
    // Kochbuch: Dampfschwaden und treibende Kräuterblätter
    dampf() {
      const b = viele(9, (i) => ({ x: rnd(0, w), y: rnd(0, h), v: rnd(5, 11), g: rnd(.8, 1.6), p: rnd(0, TAU), i }));
      const s = viele(26, (i) => ({ x: w * ((i % 4) + .5) / 4, p: rnd(0, 1), v: rnd(.035, .06), k: i % 4 }));
      return (t) => {
        for (const q of s) { const e = mod(q.p + t * q.v, 1); schein(q.x + sin(e * 7 + t * .35 + q.k * 1.7) * (10 + 46 * e), h * (1.04 - e * 1.02), 26 + 62 * e, 1, .17 * sin(Math.PI * e)); }
        for (const p of b) bei(p.x + sin(t * .3 + p.p) * 22, mod(p.y + t * p.v, h + 60) - 30, p.p + sin(t * .4 + p.p) * .8, p.g, () => { g.fillStyle = farbe(0, .22); g.beginPath(); g.moveTo(0, -13); g.quadraticCurveTo(10, -3, 0, 13); g.quadraticCurveTo(-10, -3, 0, -13); g.fill(); linie(farbe(0, .3), .8); g.beginPath(); g.moveTo(0, -10); g.lineTo(0, 17); g.stroke(); });
      };
    },
    // Lager: Kisten in Schrägsicht
    kisten() {
      const b = viele(10, (i) => ({ x: rnd(0, w), y: h / 10 * (i % 10) + rnd(0, 40), g: rnd(14, 30), v: rnd(3, 7), p: rnd(0, TAU), i }));
      return (t) => { for (const p of b) bei(mod(p.x + t * p.v, w + 90) - 45, p.y + sin(t * .4 + p.p) * 7, 0, p.g / 20, () => {
        const fl = (pk, a) => { g.fillStyle = farbe(p.i, a); g.beginPath(); pk.forEach(([x, y]) => g.lineTo(x, y)); g.closePath(); g.fill(); };
        fl([[0, -20], [19, -10], [0, 0], [-19, -10]], .26); fl([[-19, -10], [0, 0], [0, 21], [-19, 11]], .17); fl([[19, -10], [0, 0], [0, 21], [19, 11]], .1);
        linie(farbe(p.i, .3), 1); g.beginPath(); g.moveTo(-9.5, -15); g.lineTo(9.5, -5); g.lineTo(9.5, 3); g.stroke();
      }); };
    },
    // Level IRL: Pfeile und Pixel steigen auf wie Erfahrungspunkte
    aufstieg() {
      const b = viele(22, (i) => ({ x: rnd(0, w), y: rnd(0, h), v: rnd(12, 34), g: rnd(3, 9), i }));
      return (t) => { for (const p of b) { const y = mod(p.y - t * p.v, h + 40) - 20, a = .5 * sin(Math.PI * Math.min(1, Math.max(0, y / h)));
        if (p.i % 3) { g.fillStyle = farbe(p.i, a); g.fillRect(p.x, y, p.g * .6, p.g * .6); }
        else { linie(farbe(p.i, a), 2.2); for (const d of [0, 7]) { g.beginPath(); g.moveTo(p.x - 8, y + 6 + d); g.lineTo(p.x, y - 2 + d); g.lineTo(p.x + 8, y + 6 + d); g.stroke(); } }
      } };
    },
    // Lougenuss: Blüten und Puderzucker
    blueten() {
      const b = viele(9, (i) => ({ x: rnd(0, w), y: rnd(0, h), v: rnd(7, 14), g: rnd(.6, 1.25), p: rnd(0, TAU), d: rnd(-.25, .25), i }));
      const z = viele(26, () => ({ x: rnd(0, w), y: rnd(0, h), v: rnd(5, 13), r: rnd(.8, 2) }));
      return (t) => {
        for (const p of z) punkt(p.x + sin(t * .4 + p.y) * 10, mod(p.y + t * p.v, h), p.r, farbe(1, .3));
        for (const p of b) bei(p.x + sin(t * .35 + p.p) * 26, mod(p.y + t * p.v, h + 60) - 30, p.p + t * p.d, p.g, () => {
          g.fillStyle = farbe(p.i, .25); for (let k = 0; k < 5; k++) { g.rotate(TAU / 5); g.beginPath(); g.ellipse(0, -9, 5.4, 8.6, 0, 0, TAU); g.fill(); } punkt(0, 0, 3.4, farbe(p.i + 1, .5));
        });
      };
    },
    // Cockpit von Lou: Tinkerbell zieht Feenstaub hinter sich her
    feenstaub() {
      const ort = (t) => [w * (.5 + .44 * sin(t * .23) * cos(t * .07)), h * (.42 + .36 * sin(t * .17 + 1.2) + .05 * sin(t * 1.1))];
      const sterne = viele(30, () => ({ x: rnd(0, w), y: rnd(0, h), r: rnd(.5, 1.3), p: rnd(0, TAU) }));
      const funkel = (x, y, r, f) => { g.fillStyle = f; g.beginPath(); for (let k = 0; k < 8; k++) { const a = k / 8 * TAU, q = k % 2 ? r * .28 : r; g.lineTo(x + cos(a) * q, y + sin(a) * q); } g.closePath(); g.fill(); };
      return (t) => {
        for (const p of sterne) punkt(p.x, p.y, p.r, farbe(1, .16 + .28 * (1 + sin(t * .8 + p.p)) / 2));
        for (let i = 0; i < 70; i++) { const n = Math.floor(t * 12) - i, alter = t - n / 12, q = alter / 6; if (q >= 1 || q < 0) continue; const [x, y] = ort(n / 12), z = mod(sin(n * 12.9898) * 43758.5, 1); funkel(x + (z - .5) * 46 * q + (z - .5) * 14, y + alter * (7 + z * 9), (1.6 + z * 3.4) * (1 - q * .7), farbe(z > .4 ? 0 : 1, (1 - q) * (.35 + .4 * Math.abs(sin(t * 4 + n))))); }
        const [x, y] = ort(t); schein(x, y, 46, 0, .55); punkt(x, y, 2.6, farbe(0, 1));
      };
    },
    // Rauchfrei: ein ruhiger Atemkreis (4 Sekunden ein, 6 Sekunden aus), Rauch löst sich auf
    atem() {
      const r = viele(12, () => ({ x: rnd(0, w), p: rnd(0, 1), v: rnd(.018, .034) }));
      return (t) => {
        const z = t % 10, q = z < 4 ? (1 - cos(z / 4 * Math.PI)) / 2 : (1 + cos((z - 4) / 6 * Math.PI)) / 2, R = Math.min(w * .5, 300), mx = w * .5, my = h * .42;
        schein(mx, my, R * (.8 + .5 * q), 0, .12 + .12 * q);
        for (let k = 0; k < 4; k++) { linie(farbe(k % 2, .28 - k * .055), 1.4); g.beginPath(); g.arc(mx, my, R * (.42 + .4 * q) + k * (10 + 17 * q), 0, TAU); g.stroke(); }
        for (const p of r) { const e = mod(p.p + t * p.v, 1); schein(p.x + sin(t * .3 + p.p * 9) * 34 * e, h * (1.02 - e * .8), 22 + 74 * e, 1, .13 * (1 - e)); }
      };
    },
    // Tagebuch: Tinte breitet sich im Papier aus, eine Feder schwebt vorbei
    tinte() {
      const b = viele(7, (i) => ({ p: i / 7, s: rnd(0, 99), i })), D = 26;
      return (t) => {
        for (const q of b) {
          const u = t / D + q.p, n = Math.floor(u), e = u - n, z = (k) => mod(sin((n + q.s) * k) * 43758.5, 1), x = w * z(12.98), y = h * z(78.23), R = (50 + 90 * z(37.7)) * (1 - Math.pow(1 - e, 3)), a = .2 * Math.min(1, e * 8) * (1 - e);
          for (let k = 0; k < 6; k++) { const v = k / 6 * TAU + z(5.1) * 6; schein(x + cos(v) * R * .42 * z(9.7 + k), y + sin(v) * R * .42 * z(3.3 + k), R * (.6 + .4 * z(21 + k)), q.i % 3 ? 0 : 1, a); }
          for (let k = 0; k < 4; k++) punkt(x + cos(k * 1.9 + n) * R * (.9 + .3 * z(k + 2)), y + sin(k * 1.9 + n) * R * (.9 + .3 * z(k + 6)), 1 + 2 * z(k + 11), farbe(q.i % 3 ? 0 : 1, a * 1.6));
        }
        const f = mod(t / 34, 1);
        bei(w * (.15 + .7 * mod(Math.floor(t / 34) * .37, 1)) + sin(t * .5) * 60, f * (h + 160) - 80, .5 + sin(t * .5 + 1.2) * .55, 1.25, () => {
          g.fillStyle = farbe(1, .3); g.beginPath(); g.moveTo(0, 26); g.bezierCurveTo(-15, 8, -13, -22, 6, -40); g.bezierCurveTo(16, -18, 13, 8, 0, 26); g.fill();
          linie(farbe(0, .45), 1.1); g.beginPath(); g.moveTo(-3, 44); g.quadraticCurveTo(-1, 4, 5, -36); g.stroke();
        });
      };
    },
    // To-Do: der Tag als Bogen, die Sonne steht dort, wo die Uhr gerade ist
    tagesbogen() {
      const licht = viele(20, () => ({ p: rnd(0, 1), v: rnd(.006, .016), r: rnd(.8, 2.2), d: rnd(-26, 26) }));
      const R = Math.max(w * .62, 300), mx = w * .5, my = h * .3 + R, winkel = (q) => Math.PI * (1.02 + .96 * q);
      return (t) => {
        const d = new Date(), jetzt = (d.getHours() + d.getMinutes() / 60) / 24;
        for (let k = 0; k < 3; k++) { linie(farbe(1, .2 - k * .05), 1); g.beginPath(); g.arc(mx, my, R - k * 34, 0, TAU); g.stroke(); }
        linie(farbe(0, .5), 2.4); g.beginPath(); g.arc(mx, my, R, winkel(0), winkel(jetzt)); g.stroke();
        for (let i = 0; i <= 24; i++) { const a = winkel(i / 24), l = i % 6 ? 7 : 14; linie(farbe(i / 24 <= jetzt ? 0 : 1, i % 6 ? .35 : .6), 1.4); g.beginPath(); g.moveTo(mx + cos(a) * (R - 8), my + sin(a) * (R - 8)); g.lineTo(mx + cos(a) * (R - 8 - l), my + sin(a) * (R - 8 - l)); g.stroke(); }
        for (const p of licht) { const q = mod(p.p + t * p.v, 1), a = winkel(q); punkt(mx + cos(a) * (R + p.d), my + sin(a) * (R + p.d), p.r, farbe(2, .5 * sin(Math.PI * q))); }
        const a = winkel(jetzt), x = mx + cos(a) * R, y = my + sin(a) * R; schein(x, y, 70 + 8 * sin(t), 0, .4); punkt(x, y, 6, farbe(0, .95));
      };
    },
    // Unterstützung: sanfte Hügel hintereinander
    huegel() {
      return (t) => {
        const u = innerHeight; schein(w * .78, u * .3 + sin(t * .1) * 10, Math.min(w, 460) * .5, 1, .22);
        for (let k = 0; k < 4; k++) { g.fillStyle = farbe(k % 2, .07 + k * .022); g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w + 10; x += 10) g.lineTo(x, u * (.46 + k * .13) + sin(x * (.0075 + k * .0016) + t * (.07 + k * .025) + k * 2) * (34 - k * 4) + sin(x * .019 - t * .05 + k) * 8); g.lineTo(w + 10, h); g.fill(); }
      };
    },
    // Vergissmeinnicht: Papierflieger auf gestrichelten Reiserouten
    reise() {
      const bahn = (n, q) => { const l = n % 2, y0 = h * (.18 + mod(n * .29, .6)), y1 = h * (.12 + mod(n * .43, .66)), x = l ? w * 1.1 - q * w * 1.2 : q * w * 1.2 - w * .1; return [x, y0 + (y1 - y0) * q - sin(q * Math.PI) * 90]; };
      return (t) => { for (let b = 0; b < 2; b++) {
        const z = t / 17 + b * .5, n = Math.floor(z) * 2 + b, q = z % 1; g.fillStyle = farbe(b, .5);
        for (let i = 0; i < q * 90; i++) { const [x, y] = bahn(n, i / 90); punkt(x, y, 1.5, farbe(b, .5 * Math.max(0, 1 - (q - i / 90) * 1.7))); }
        const [x, y] = bahn(n, q), [x2, y2] = bahn(n, q + .01); bei(x, y, Math.atan2(y2 - y, x2 - x), 1.15, () => { g.fillStyle = farbe(b, .55); g.beginPath(); g.moveTo(16, 0); g.lineTo(-11, -10); g.lineTo(-5, 0); g.fill(); g.fillStyle = farbe(b, .32); g.beginPath(); g.moveTo(16, 0); g.lineTo(-11, 9); g.lineTo(-5, 0); g.fill(); });
      } };
    },
    // Arbeitsbuch: Punktraster, durch das die Stunden wandern
    raster() {
      return (t) => { const r = 26; for (let x = r / 2; x < w; x += r) for (let y = r / 2; y < h; y += r) { const q = (1 + sin(x * .011 + y * .007 - t * .55)) / 2, a = q * q * q; punkt(x, y, 1 + 1.7 * a, farbe(a > .6 ? 1 : 0, .13 + .3 * a)); } };
    }
  };

  const imTor = () => c.parentElement && /^(gruppe-tor|anmeldung)$/.test(c.parentElement.id);
  function bauen() {
    w = c.clientWidth; h = c.clientHeight; if (!w || !h) return false;
    const dpr = /^(wolken|polarlicht|dampf|tinte|huegel|atem)$/.test(SZENE) ? 1 : Math.min(devicePixelRatio || 1, 2);
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const css = getComputedStyle(document.body), wert = (f) => f.startsWith('--') ? css.getPropertyValue(f).trim() || '#888' : f;
    const grund = css.backgroundColor;
    dunkel = imTor() || hell(rgb(/, 0\)$|transparent/.test(grund) ? getComputedStyle(document.documentElement).backgroundColor : grund)) < .45;
    F = FARBEN.map((f) => rgb(wert(f))).map((q) => dunkel ? auf(q, .5) : q);
    a0 = KRAFT;
    for (const k in vorlagen) delete vorlagen[k];
    document.documentElement.style.setProperty('--tor-akzent', 'rgb(' + auf(F[0], .62).join(',') + ')');
    // Sehr helle App-Farbe (theme-color) gäbe am dunklen Tor einen grauen Schleier
    const tor = document.querySelector('meta[name="theme-color"]');
    if (imTor() && tor && hell(rgb(tor.content)) > .6) document.documentElement.style.setProperty('--tor', 'rgb(' + rgb(wert(FARBEN[0])).join(',') + ')');
    male = SZENEN[SZENE](); return true;
  }
  const bild = (t) => { g.clearRect(0, 0, w, h); male(t); };
  function takt(ms) {
    lauf = requestAnimationFrame(takt);
    // 30 Bilder pro Sekunde reichen; läuft auch beim Scrollen und Tippen weiter
    if (ms - zuletzt < 32) return;
    zuletzt = ms; bild(ms / 1000 + 40);
  }
  function start() { cancelAnimationFrame(lauf); if (!bauen()) return; bild(performance.now() / 1000 + 40); if (!ruhe.matches) lauf = requestAnimationFrame(takt); }
  // Motiv liegt immer in der obersten Ebene: Tor, Anmeldung oder Seite
  function platz() {
    const oben = document.getElementById('gruppe-tor') || document.getElementById('cl') || document.getElementById('anmeldung') || document.body;
    if (c.parentElement === oben) return;
    if (oben === document.body) oben.appendChild(c); else oben.prepend(c);
    start();
  }
  let warte;
  addEventListener('resize', () => { clearTimeout(warte); warte = setTimeout(() => { if (c.clientWidth !== w || c.clientHeight !== h) start(); }, 160); });
  dunkelMq.addEventListener('change', () => setTimeout(start, 50)); ruhe.addEventListener('change', start);
  const los = () => { platz(); new MutationObserver(platz).observe(document.body, { childList: true }); };
  if (document.readyState === 'complete') los(); else { document.addEventListener('DOMContentLoaded', () => setTimeout(los)); }
})();
