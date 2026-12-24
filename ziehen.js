/* Ziehen zum Aktualisieren: ganz oben in der App nach unten ziehen, dann lädt sie neu.
   Gemeinsame Datei, in jede App kopieren (wie hilfe.js). Keine eigenen Stile nötig. */
(function () {
  if (window.__ziehenAktiv) return;
  window.__ziehenAktiv = true;

  const SCHWELLE = 70;
  const hinweis = document.createElement('div');
  hinweis.setAttribute('aria-live', 'polite');
  hinweis.style.cssText = 'position:fixed;top:0;left:0;right:0;text-align:center;font-size:13px;' +
    'color:var(--muted,#8a9bb0);padding:10px;opacity:0;transform:translateY(-30px);' +
    'transition:opacity .2s;z-index:9999;pointer-events:none';

  let startY = null, dist = 0, laeuft = false;

  const oben = () => (document.scrollingElement || document.documentElement).scrollTop <= 0;
  const eingabeAktiv = () => {
    const a = document.activeElement;
    return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable);
  };

  // In einem offenen Fenster (Dialog oder Ebene über den ganzen Bildschirm) oder in einer gescrollten Liste nicht neu laden
  const imFenster = ziel => {
    for (let e = ziel instanceof Element ? ziel : null; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
      if (e.scrollTop > 0 || e.matches('dialog,[role="dialog"],[role="alertdialog"],[aria-modal="true"]')) return true;
      if (getComputedStyle(e).position === 'fixed' && e.offsetHeight >= innerHeight * 0.9) return true;
    }
    return false;
  };

  function zeigen(text, sichtbar) {
    hinweis.textContent = text;
    hinweis.style.opacity = sichtbar ? '1' : '0';
  }

  async function neuLaden() {
    laeuft = true;
    zeigen('Aktualisiere …', true);
    try {
      const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
      if (reg) await reg.update();
    } catch (e) { /* offline: die Seite kommt dann aus dem Speicher */ }
    location.reload();
  }

  document.addEventListener('touchstart', e => {
    startY = (!laeuft && oben() && !eingabeAktiv() && !imFenster(e.target)) ? e.touches[0].clientY : null;
    dist = 0;
  }, { passive: true });

  document.addEventListener('touchmove', e => {
    if (startY == null) return;
    dist = Math.max(0, e.touches[0].clientY - startY);
    if (dist > 8) {
      hinweis.style.opacity = '1';
      hinweis.style.transform = 'translateY(' + (Math.min(dist, 120) * 0.5 - 30) + 'px)';
      hinweis.textContent = dist > SCHWELLE ? 'Loslassen zum Aktualisieren' : 'Nach unten ziehen zum Aktualisieren';
    }
  }, { passive: true });

  document.addEventListener('touchend', () => {
    if (startY != null && dist > SCHWELLE) neuLaden();
    else zeigen('', false);
    startY = null; dist = 0;
  });

  if (document.body) document.body.appendChild(hinweis);
  else document.addEventListener('DOMContentLoaded', () => document.body.appendChild(hinweis));
})();
