'use strict';
/* Für dich – lokale PWA. Alle Daten bleiben im Browser (localStorage). Nur der Tagesstatus „erledigt ja/nein“ wird für die Erinnerung an den Server gesendet, wenn Push aktiv ist. */

const STORE_KEY = 'fuer-dich:v1';
const APP_ID = 'fuer-dich';
const MAX_SWAPS = 2;          // so oft darf die Tagesaufgabe pro Tag gewechselt werden
const GOAL = 100;             // eine Runde = 100 erledigte Aufgaben
const NEWS_ID = '2026-12-29-runde'; // neue Kennung = Hinweisfenster erscheint erneut

/* ---------- Hilfsfunktionen ---------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const dateStr = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dayNum = s => { const [y, m, d] = s.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 864e5); };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const fmtDate = s => { const [y, m, d] = s.split('-'); return `${d}.${m}.${y}`; };
const pick = arr => arr[Math.floor(Math.random() * arr.length)];

const GIFT_OCC = { g: ['🎂', 'Geburtstag'], w: ['🎄', 'Weihnachten'], j: ['💍', 'Jahrestag'], so: ['🎁', 'Einfach so'] };
const GIFT_MOODS = { top: ['😍', 'Volltreffer'], gut: ['🙂', 'Gut'], naja: ['😐', 'Eher nicht'] };

/* ---------- Speicher ---------- */
let memoryOnly = null;
function defaults() {
  return {
    app: APP_ID, version: 1,
    settings: { name: '', birthday: '', lastExport: '', seenNews: '' },
    tasks: { round: 1, done: [], today: null, history: [] },
    prefs: [], favs: [], days: [], gifts: [],
    paar: { a: '', b: '' }, wishes: [],
  };
}
function normalize(raw) {
  const d = defaults();
  const r = raw && typeof raw === 'object' ? raw : {};
  const s = r.settings || {};
  d.settings.name = typeof s.name === 'string' ? s.name.slice(0, 40) : '';
  d.settings.birthday = /^\d{4}-\d{2}-\d{2}$/.test(s.birthday || '') ? s.birthday : '';
  d.settings.lastExport = typeof s.lastExport === 'string' ? s.lastExport : '';
  d.settings.seenNews = typeof s.seenNews === 'string' ? s.seenNews : '';
  const t = r.tasks || {};
  const validId = id => Number.isInteger(id) && id >= 1 && id <= TASKS.length;
  d.tasks.round = Number.isInteger(t.round) && t.round > 0 ? t.round : 1;
  d.tasks.done = Array.isArray(t.done) ? [...new Set(t.done.filter(validId))] : [];
  if (t.today && validId(t.today.id) && /^\d{4}-\d{2}-\d{2}$/.test(t.today.date || ''))
    d.tasks.today = {
      date: t.today.date, id: t.today.id, done: !!t.today.done,
      swaps: Number.isInteger(t.today.swaps) ? Math.min(Math.max(t.today.swaps, 0), MAX_SWAPS) : 0,
      skipped: Array.isArray(t.today.skipped) ? t.today.skipped.filter(validId) : [],
    };
  d.tasks.history = Array.isArray(t.history)
    ? t.history.filter(h => h && validId(h.id) && /^\d{4}-\d{2}-\d{2}$/.test(h.date || '')).map(h => ({ date: h.date, id: h.id, round: h.round || 1 })) : [];
  d.prefs = Array.isArray(r.prefs)
    ? r.prefs.filter(p => p && typeof p.text === 'string' && p.text.trim()).map(p => ({
        id: String(p.id || uid()), text: p.text.slice(0, 1000),
        cat: PREF_CATS[p.cat] ? p.cat : 'sonstiges', neg: !!p.neg,
        created: typeof p.created === 'string' ? p.created : dateStr(),
      })) : [];
  const isDay = x => /^\d{4}-\d{2}-\d{2}$/.test(x || '');
  d.days = Array.isArray(r.days) ? r.days.filter(x => x && typeof x.name === 'string' && x.name.trim() && isDay(x.date))
    .map(x => ({ id: String(x.id || uid()), name: x.name.slice(0, 60), date: x.date, yearly: x.yearly !== false })) : [];
  d.gifts = Array.isArray(r.gifts) ? r.gifts.filter(x => x && typeof x.name === 'string' && x.name.trim() && isDay(x.date))
    .map(x => ({ id: String(x.id || uid()), name: x.name.slice(0, 120), date: x.date, occ: GIFT_OCC[x.occ] ? x.occ : 'so', mood: GIFT_MOODS[x.mood] ? x.mood : '', idea: IDEAS.some(i => i.id === x.idea) ? x.idea : '' })) : [];
  // Als Paar: Namen beider Personen und die Wünsche, die jede Person für die andere einträgt (liegen in der Gruppe)
  const pr = r.paar || {};
  d.paar = { a: typeof pr.a === 'string' ? pr.a.slice(0, 40) : '', b: typeof pr.b === 'string' ? pr.b.slice(0, 40) : '' };
  d.wishes = Array.isArray(r.wishes) ? r.wishes.filter(w => w && typeof w.text === 'string' && w.text.trim() && (w.von === 'a' || w.von === 'b'))
    .map(w => ({ id: String(w.id || uid()), von: w.von, text: w.text.slice(0, 200), created: typeof w.created === 'string' ? w.created : dateStr(), done: !!w.done })) : [];
  d.favs = Array.isArray(r.favs) ? r.favs.filter(f => IDEAS.some(i => i.id === f)) : [];
  return d;
}
function load() {
  try { const raw = localStorage.getItem(STORE_KEY); return normalize(raw ? JSON.parse(raw) : null); }
  catch { memoryOnly = true; return defaults(); }
}
let S = load();
function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); }
  catch { memoryOnly = true; toast('Speichern nicht möglich – bitte Backup exportieren.'); }
}

/* ---------- Tagesaufgabe ---------- */
function unusedIds() { return TASKS.filter(t => !S.tasks.done.includes(t.id)).map(t => t.id); }
function drawTask(exclude = []) {
  let pool = unusedIds();
  if (!pool.length) { S.tasks.done = []; pool = TASKS.map(t => t.id); }
  const alt = pool.filter(id => !exclude.includes(id));
  return pick(alt.length ? alt : pool);
}
// Aufgabe des Tages: aus dem Datum abgeleitet, damit alle Geräte der Gruppe dieselbe ziehen, auch wenn ihr Stand nicht ganz gleich ist.
function tagesZiehung(today) {
  const alt = S.tasks.today ? S.tasks.today.id : 0; // nicht zweimal hintereinander dieselbe
  let pool = unusedIds();
  if (!pool.length) { S.tasks.done = []; pool = TASKS.map(t => t.id); }
  const ohneAlt = pool.filter(id => id !== alt);
  const los = id => { let h = 2166136261; for (const c of today + '#' + id) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h = Math.imul(h ^ (h >>> 15), 2246822507); return (h ^ (h >>> 13)) >>> 0; };
  return (ohneAlt.length ? ohneAlt : pool).reduce((a, b) => (los(b) < los(a) ? b : a));
}
function ensureToday() {
  const today = dateStr();
  if (!S.tasks.today || S.tasks.today.date !== today) {
    S.tasks.today = { date: today, id: tagesZiehung(today), done: false, swaps: 0, skipped: [] };
    save();
  }
}
const taskById = id => TASKS.find(t => t.id === id);
function swapTask() {
  // Tag inzwischen gewechselt: erst die neue Tagesaufgabe zeigen, nichts verbrauchen.
  if (S.tasks.today?.date !== dateStr()) { ensureToday(); return; }
  const td = S.tasks.today;
  if (td.done || td.swaps >= MAX_SWAPS) return;
  td.skipped.push(td.id);
  td.id = drawTask(td.skipped);
  td.swaps++;
  save();
}
// Das heute verbrauchte Kontingent bleibt auch nach Zurücksetzen oder Backup-Import erhalten.
function keepTodaysSwaps(next, prev) {
  const a = next.tasks.today, b = prev.tasks.today;
  if (!b || b.date !== dateStr()) return;
  if (!a || a.date !== b.date) { next.tasks.today = { ...b, done: false }; return; }
  a.swaps = Math.max(a.swaps, b.swaps);
  a.skipped = [...new Set([...a.skipped, ...b.skipped])];
}
// Fortschritt zum Ziel: 1–100, danach beginnt die nächste Runde.
function goalProgress() {
  const total = S.tasks.history.length;
  return { count: total ? (total - 1) % GOAL + 1 : 0, round: Math.max(1, Math.ceil(total / GOAL)) };
}
// Längste Serie aller Zeiten (Tage mit mindestens einer erledigten Aufgabe, ohne Lücke)
function laengsteSerie() {
  const tage = [...new Set(S.tasks.history.map(h => dayNum(h.date)))].sort((a, b) => a - b);
  let best = 0, cur = 0, prev = null;
  for (const t of tage) {
    cur = prev !== null && t === prev + 1 ? cur + 1 : 1;
    best = Math.max(best, cur);
    prev = t;
  }
  return best;
}
function streak() {
  const days = new Set(S.tasks.history.map(h => h.date));
  let n = 0, d = dayNum(dateStr());
  if (!days.has(dateStr())) d--;
  const toStr = x => { const dt = new Date(x * 864e5); return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`; };
  while (days.has(toStr(d))) { n++; d--; }
  return n;
}

/* ---------- UI-Zustand ---------- */
const ui = { tab: 'heute', filter: 'alle', occ: null, dir: 'wohlfuehlen', page: 0, favs: false, history: false, fx: null, popFav: null };
try { const t = sessionStorage.getItem('fuer-dich:tab'); if (['vorlieben', 'ideen', 'mehr'].includes(t)) ui.tab = t; } catch {}
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
/* Wer bin ich auf diesem Gerät? 'a' oder 'b'. Bewusst nicht im Gruppenstand, sondern nur auf diesem Gerät. */
const ichNr = () => { try { const v = localStorage.getItem('fuer-dich:ich'); return v === 'a' || v === 'b' ? v : ''; } catch { return ''; } };
const andereNr = () => (ichNr() === 'a' ? 'b' : ichNr() === 'b' ? 'a' : '');
const partner = () => (andereNr() && S.paar[andereNr()].trim()) || S.settings.name.trim();
const wuenscheVonPartner = () => S.wishes.filter(w => w.von === andereNr() && !w.done);

function daysUntil(month, day) {
  const now = new Date(); const t0 = dayNum(dateStr(now));
  let y = now.getFullYear();
  let target = dayNum(`${y}-${pad(month)}-${pad(day)}`);
  if (target < t0) target = dayNum(`${y + 1}-${pad(month)}-${pad(day)}`);
  return target - t0;
}
function birthdayDays() {
  const b = S.settings.birthday; if (!b) return null;
  const [, m, d] = b.split('-').map(Number); return daysUntil(m, d);
}
const xmasDays = () => daysUntil(12, 24);
const inDays = n => n === 0 ? 'heute' : n === 1 ? 'morgen' : `in ${n} Tagen`;

/* ---------- Unsere Tage ---------- */
const longDate = s => new Date(s + 'T12:00').toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });
// Alle kommenden Tage, eigene plus Geburtstag, nächster zuerst
function upcomingDays() {
  const t0 = dayNum(dateStr());
  const out = S.days.map(x => {
    const [y, m, d] = x.date.split('-').map(Number);
    const fut = dayNum(x.date) - t0;
    if (!x.yearly || fut > 0) return { ...x, left: fut, years: 0 };
    const left = daysUntil(m, d);
    const dt = new Date((t0 + left) * 864e5);
    return { ...x, left, years: dt.getUTCFullYear() - y };
  });
  if (S.settings.birthday) {
    const left = birthdayDays(), dt = new Date((t0 + left) * 864e5);
    out.push({ id: '', name: partner() ? `Geburtstag: ${partner()}` : 'Geburtstag', date: S.settings.birthday, left, years: 0, age: dt.getUTCFullYear() - Number(S.settings.birthday.slice(0, 4)) });
  }
  return out.filter(x => x.left >= 0).sort((a, b) => a.left - b.left);
}
function daysHTML() {
  const list = upcomingDays();
  const past = S.days.filter(x => !x.yearly && x.date < dateStr());
  const row = x => {
    const sub = x.left < 0 ? longDate(x.date) : [longDate(x.date), x.years ? `${x.years} ${x.years === 1 ? 'Jahr' : 'Jahre'}` : '', x.age > 0 && x.age < 120 ? `wird ${x.age}` : ''].filter(Boolean).join(' · ');
    const num = x.left < 0 ? '<span class="cd past">vorbei</span>' : x.left === 0 ? '<span class="cd now">Heute</span>' : `<span class="cd"><b>${x.left}</b>${x.left === 1 ? 'Tag' : 'Tage'}</span>`;
    return `<li>${x.id ? `<button class="day" data-act="edit-day" data-id="${esc(x.id)}">` : '<div class="day">'}${num}<span class="dt"><strong>${esc(x.name)}</strong><small>${esc(sub)}</small></span>${x.id ? '</button>' : '</div>'}</li>`;
  };
  return `<section class="card days"><h2>Unsere Tage</h2>
    ${list.length || past.length ? `<ul>${list.map(row).join('')}${past.map(x => row({ ...x, left: -1 })).join('')}</ul>` : '<p class="hint">Jahrestag, Kennenlerntag, erster Urlaub: Trag ein, was ihr nicht vergessen wollt.</p>'}
    <div class="row"><button class="btn secondary small" data-act="add-day">＋ Tag eintragen</button>${list.length ? '<button class="btn ghost small" data-act="days-cal">In den Kalender</button>' : ''}</div></section>`;
}
function openDaySheet(id) {
  const x = id ? S.days.find(d => d.id === id) : null;
  lastFocus = document.activeElement;
  $('#sheet-root').innerHTML = `<div class="backdrop" data-act="close-sheet"><div class="sheet" role="dialog" aria-modal="true" aria-label="Tag eintragen">
    <div class="grab"></div><h2>${x ? 'Tag bearbeiten' : 'Neuer Tag'}</h2>
    <label class="label" for="day-name">Was ist das für ein Tag?</label>
    <input type="text" id="day-name" maxlength="60" autocomplete="off" placeholder="z. B. Jahrestag" value="${x ? esc(x.name) : ''}">
    ${x ? '' : `<div class="filters quick">${['Jahrestag', 'Kennenlerntag', 'Hochzeitstag', 'Urlaub'].map(n => `<button type="button" class="pill" data-quick="${n}">${n}</button>`).join('')}</div>`}
    <label class="label" for="day-date">Datum</label><input type="date" id="day-date" value="${x ? x.date : ''}">
    <label class="check"><input type="checkbox" id="day-year" ${!x || x.yearly ? 'checked' : ''}> Jedes Jahr</label>
    <div class="stack" style="margin-top:12px"><button class="btn" id="day-save">Speichern</button>${x ? '<button class="btn danger" id="day-del">Löschen</button>' : ''}</div></div></div>`;
  const sheet = $('.sheet');
  sheet.addEventListener('click', e => {
    e.stopPropagation();
    const q = e.target.closest('[data-quick]'); if (!q) return;
    $('#day-name').value = q.dataset.quick; $('#day-year').checked = q.dataset.quick !== 'Urlaub';
  });
  $('#day-save').onclick = () => {
    if ($('.sheet')?.dataset.fertig) return;
    const name = $('#day-name').value.trim(), date = $('#day-date').value, yearly = $('#day-year').checked;
    if (!name) { $('#day-name').focus(); toast('Bitte einen Namen eintragen.'); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { toast('Bitte ein Datum wählen.'); return; }
    if (x) Object.assign(x, { name, date, yearly }); else S.days.push({ id: uid(), name, date, yearly });
    save(); fertigSpeichern($('#day-save'), () => { closeSheet(); render(true); toast('Gespeichert'); });
  };
  if (x) $('#day-del').onclick = () => {
    S.days = S.days.filter(d => d !== x); save(); closeSheet(); render(true);
    toast('Tag gelöscht', 'Rückgängig', () => { S.days.push(x); save(); render(true); });
  };
}
function daysToCalendar() {
  const list = upcomingDays();
  kalenderTermine(list.map(x => {
    const start = new Date(); start.setDate(start.getDate() + x.left); start.setHours(9, 0, 0, 0);
    return { titel: x.name, start, ganztags: true, alarme: x.left >= 7 || x.yearly || !x.id ? [7 * 1440 - 540, -540] : [-540], regel: x.yearly || !x.id ? 'FREQ=YEARLY' : undefined };
  }), 'Unsere Tage');
}

/* ---------- Schon verschenkt ---------- */
function giftsHTML() {
  const list = [...S.gifts].sort((a, b) => b.date.localeCompare(a.date));
  let y = '';
  return `<section class="gifts"><div class="head"><h2>Schon verschenkt</h2><button class="btn secondary small" data-act="add-gift">＋ Eintragen</button></div>
    ${list.length ? `<ul class="list">${list.map(g => {
      const jahr = g.date.slice(0, 4), kopf = jahr !== y ? `<li class="year">${jahr}</li>` : ''; y = jahr;
      return `${kopf}<li class="item gift"><button data-act="edit-gift" data-id="${esc(g.id)}"><span class="e">${GIFT_OCC[g.occ][0]}</span><span class="dt"><strong>${esc(g.name)}</strong><small>${GIFT_OCC[g.occ][1]} · ${new Date(g.date + 'T12:00').toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })}</small></span>${g.mood ? `<span class="e" title="${GIFT_MOODS[g.mood][1]}">${GIFT_MOODS[g.mood][0]}</span>` : ''}</button></li>`;
    }).join('')}</ul>` : '<p class="hint">Halte fest, was du verschenkt hast. So schenkst du nichts doppelt und weißt, was gut ankam.</p>'}</section>`;
}
function openGiftSheet(id, idea, nachSpeichern) {
  const g = id ? S.gifts.find(x => x.id === id) : null;
  let occ = g ? g.occ : idea ? ui.occ : 'so', mood = g ? g.mood : '';
  lastFocus = document.activeElement;
  const seg = (key, obj, cur) => `<div class="seg ${key === 'occ' ? 'two' : 'three'}" data-seg="${key}">${Object.entries(obj).map(([k, [e, l]]) => `<button type="button" data-v="${k}" aria-pressed="${k === cur}"><span class="e">${e}</span>${l}</button>`).join('')}</div>`;
  $('#sheet-root').innerHTML = `<div class="backdrop" data-act="close-sheet"><div class="sheet" role="dialog" aria-modal="true" aria-label="Geschenk eintragen">
    <div class="grab"></div><h2>${g ? 'Geschenk bearbeiten' : 'Verschenkt'}</h2>
    <label class="label" for="gift-name">Was hast du verschenkt?</label><input type="text" id="gift-name" maxlength="120" autocomplete="off" value="${esc(g ? g.name : idea ? idea.t : '')}">
    <label class="label" for="gift-date">Wann?</label><input type="date" id="gift-date" value="${g ? g.date : dateStr()}">
    <span class="label">Anlass</span>${seg('occ', GIFT_OCC, occ)}
    <span class="label">Wie kam es an? (optional)</span>${seg('mood', GIFT_MOODS, mood)}
    <div class="stack" style="margin-top:16px"><button class="btn" id="gift-save">Speichern</button>${g ? '<button class="btn danger" id="gift-del">Löschen</button>' : ''}</div></div></div>`;
  $('.sheet').addEventListener('click', e => {
    e.stopPropagation();
    const b = e.target.closest('[data-seg] button'); if (!b) return;
    const s = b.closest('[data-seg]');
    if (s.dataset.seg === 'occ') occ = b.dataset.v; else mood = mood === b.dataset.v ? '' : b.dataset.v;
    const cur = s.dataset.seg === 'occ' ? occ : mood;
    s.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x.dataset.v === cur));
  });
  $('#gift-save').onclick = () => {
    if ($('.sheet')?.dataset.fertig) return;
    const name = $('#gift-name').value.trim(), date = $('#gift-date').value;
    if (!name) { $('#gift-name').focus(); toast('Bitte eintragen, was es war.'); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { toast('Bitte ein Datum wählen.'); return; }
    if (g) Object.assign(g, { name, date, occ, mood }); else S.gifts.push({ id: uid(), name, date, occ, mood, idea: (idea && idea.id) || '' });
    nachSpeichern?.();
    save(); fertigSpeichern($('#gift-save'), () => { closeSheet(); render(true); toast('Gespeichert'); });
  };
  if (g) $('#gift-del').onclick = () => {
    S.gifts = S.gifts.filter(x => x !== g); save(); closeSheet(); render(true);
    toast('Geschenk gelöscht', 'Rückgängig', () => { S.gifts.push(g); save(); render(true); });
  };
}

/* ---------- Ansichten ---------- */
// Eine Frage für den Abend, jeden Tag eine andere (feste Reihenfolge, kein Netz nötig)
const ABEND_FRAGEN = [
  'Was war heute der schönste kleine Moment?', 'Wofür warst du heute dankbar, auch wenn es klein war?',
  'Was hat dich heute zum Lachen gebracht?', 'Was wünschst du dir für morgen von mir?',
  'Was hat dir heute gutgetan?', 'Worüber hättest du gern mehr gesprochen?',
  'Welche Kleinigkeit soll ich dir öfter machen?', 'Wann hast du dich heute gesehen gefühlt?',
];
function dayOfYear() { return dayNum(dateStr()) - dayNum(`${new Date().getFullYear()}-01-01`) + 1; }
const HAKEN_BILD = '<svg class="gross-haken" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21"/><path d="M15 24.5l6.5 6.5L33.5 18" pathLength="1"/></svg>';
function viewHeute() {
  ensureToday();
  const td = S.tasks.today, task = taskById(td.id), g = TASK_GROUPS[task.g];
  const goal = goalProgress();
  const left = MAX_SWAPS - td.swaps;
  const recent = [...S.tasks.history].reverse().slice(0, 15);
  const nah = upcomingDays().filter(x => x.left <= 14)[0];
  let h = nah ? `<section class="card nah"><div><b>${esc(nah.name)}</b><span>${nah.left === 0 ? 'ist heute' : inDays(nah.left)}</span></div><button class="btn secondary small" data-act="nah-ideen">Idee suchen</button></section>` : '';
  // Aufgabe und Knopf stehen zusammen in einer Karte, damit „Erledigt“ ohne Scrollen erreichbar ist
  h += `<section class="card task ${td.done ? 'done' : ''}">
    ${td.done ? `<div class="done-badge">${HAKEN_BILD}<span>Erledigt – schön gemacht!</span></div>` : `<span class="chip">${g.icon} ${g.label}</span>`}
    <p class="big">${esc(task.t)}</p>
    ${td.done ? `<p class="hint">Morgen wartet die nächste Aufgabe auf dich.</p>
    <div class="row"><button class="btn ghost small" data-act="share-task">Teilen</button><button class="btn ghost small" data-act="undo-task">Doch noch nicht</button></div>`
    : `<button class="btn" data-act="done-task">✓ Erledigt</button>
    <div class="row"><button class="btn secondary small" data-act="swap-task" ${left ? '' : 'disabled'}>${left ? 'Andere Aufgabe' : 'Kein Wechsel mehr'}</button><button class="btn ghost small" data-act="share-task">Teilen</button></div>
    <p class="hint swap-hint" role="status">${left === MAX_SWAPS ? 'Du kannst heute zweimal wechseln. Zurück geht nicht.'
        : left ? 'Noch ein Wechsel. Die Aufgabe danach gilt für heute.' : 'Diese Aufgabe ist deine für heute. Morgen gibt es wieder 2 Wechsel.'}</p>`}
  </section>
  <section class="card abend"><span class="chip">🌙 Frage für heute Abend</span><p class="big">${esc(ABEND_FRAGEN[dayOfYear() % ABEND_FRAGEN.length])}</p></section>`;
  const serie = streak(), voll = goal.count === GOAL;
  h += `<section class="card runde${voll ? ' voll' : ''}"><div class="runde-kopf">${voll ? HAKEN_BILD : ''}<div><h2>${voll ? `Runde ${goal.round} geschafft` : `Runde ${goal.round}`}</h2>
      <p>${voll ? `${GOAL} kleine Gesten. Mit der nächsten beginnt eine neue Runde.` : goal.count ? `<b>${goal.count} von ${GOAL}</b> Aufgaben, noch ${GOAL - goal.count}` : `${GOAL} kleine Gesten sind das Ziel. Die erste wartet oben.`}</p></div></div>
    <div class="bar" role="progressbar" aria-label="Fortschritt zum Ziel" aria-valuemin="0" aria-valuemax="${GOAL}" aria-valuenow="${goal.count}"><span style="width:${goal.count / GOAL * 100}%"></span></div>
    <div class="stats"><div class="stat"><b>${serie}</b><span>${serie === 1 ? 'Tag' : 'Tage'} in Folge</span></div>
    <div class="stat"><b>${laengsteSerie()}</b><span>längste Serie</span></div>
    <div class="stat"><b>${S.tasks.history.length}</b><span>insgesamt</span></div></div>
    <p class="hint">Die Aufgaben kommen zufällig aus ${TASKS.length} Möglichkeiten. Erledigte kommen erst wieder, wenn alle dran waren.</p></section>`;
  h += daysHTML();
  if (recent.length) {
    h += `<button class="btn ghost small" style="margin-top:8px" data-act="toggle-history">${ui.history ? 'Verlauf ausblenden' : 'Verlauf anzeigen'}</button>`;
    if (ui.history) h += `<ul class="list" style="margin-top:12px">${recent.map(r => `<li class="item"><div class="meta"><span>${fmtDate(r.date)}</span><span>${TASK_GROUPS[taskById(r.id).g].icon}</span></div><p>${esc(taskById(r.id).t)}</p></li>`).join('')}</ul>`;
  }
  return h;
}

function viewVorlieben() {
  if (!S.prefs.some(p => p.cat === ui.filter)) ui.filter = 'alle';
  const f = ui.filter;
  const list = S.prefs.filter(p => f === 'alle' || p.cat === f).sort((a, b) => b.created.localeCompare(a.created) || 0);
  const used = new Set(S.prefs.map(p => p.cat));
  let h = `<div class="filters" role="group" aria-label="Kategorie filtern">
    <button class="pill" aria-pressed="${f === 'alle'}" data-act="filter" data-v="alle">Alle (${S.prefs.length})</button>
    ${Object.entries(PREF_CATS).filter(([k]) => used.has(k)).map(([k, c]) => `<button class="pill" aria-pressed="${f === k}" data-act="filter" data-v="${k}">${c.icon} ${c.label}</button>`).join('')}</div>`;
  if (!list.length) {
    h += `<div class="empty"><span class="e">📝</span><b>Noch nichts notiert</b>${partner() ? esc(partner()) : 'Dein Schatz'} erwähnt etwas Schönes? Halte es kurz fest, dann passen die Geschenkideen besser.</div>`;
  } else {
    h += `<ul class="list">${list.map(p => {
      const c = PREF_CATS[p.cat];
      return `<li class="item ${p.neg ? 'neg' : ''}"><div class="meta"><span>${c.icon} ${c.label}${p.neg ? ' · Lieber nicht' : ''}</span>
        <button class="icon-btn" data-act="edit-pref" data-id="${esc(p.id)}" aria-label="Bearbeiten">✏️</button></div><p>${esc(p.text)}</p></li>`;
    }).join('')}</ul>`;
    if (S.prefs.length < 5) h += `<p class="hint merke">Schon ab wenigen Notizen werden die Geschenkideen persönlicher. Gut zu wissen: Lieblingsessen, Größen, Farben, Orte.</p>`;
  }
  h += `<button class="fab" data-act="add-pref">＋ Notieren</button>`;
  return h;
}

function seededRand(seed) { let x = seed * 9301 + 49297; return () => { x = (x * 9301 + 49297) % 233280; return x / 233280; }; }

function viewIdeen() {
  if (!ui.occ) ui.occ = xmasDays() <= (birthdayDays() ?? 9999) ? 'w' : 'g';
  const goods = S.prefs.filter(p => !p.neg), bads = S.prefs.filter(p => p.neg);
  const bd = birthdayDays();
  let h = `<p class="hint" style="margin:0 2px 8px">Weihnachten ${inDays(xmasDays())}${bd !== null ? ` · Geburtstag ${inDays(bd)}` : ''}</p>`;
  h += `<div class="seg two" role="group" aria-label="Anlass">
    <button aria-pressed="${ui.occ === 'g'}" data-act="occ" data-v="g"><span class="e">🎂</span>Geburtstag</button>
    <button aria-pressed="${ui.occ === 'w'}" data-act="occ" data-v="w"><span class="e">🎄</span>Weihnachten</button></div>
    <span class="label">Richtung</span>
    <div class="seg three" role="group" aria-label="Richtung">${Object.entries(DIRECTIONS).map(([k, d]) =>
      `<button aria-pressed="${ui.dir === k}" data-act="dir" data-v="${k}"><span class="e">${d.icon}</span>${d.label}</button>`).join('')}</div>
    <p class="hint" style="margin:8px 2px 16px">${DIRECTIONS[ui.dir].sub}</p>`;

  if (ichNr()) {
    const fremd = wuenscheVonPartner(), eigen = S.wishes.filter(w => w.von === ichNr());
    h += `<section class="card wishes" style="padding:14px 16px"><b>🎁 Wünsche von ${esc(partner() || 'deinem Schatz')}</b>
      ${fremd.length ? `<ul class="list" style="margin-top:8px">${fremd.map(w => `<li class="item"><div class="meta"><span>${fmtDate(w.created)}</span></div><p>${esc(w.text)}</p>
        <div class="row"><button class="pill give" data-act="wish-give" data-id="${esc(w.id)}">🎁 Verschenkt</button><button class="pill" data-act="wish-hide" data-id="${esc(w.id)}">Ausblenden</button></div></li>`).join('')}</ul>`
        : `<p class="hint" style="margin:6px 0 0">Noch nichts eingetragen. Neue Wünsche erscheinen hier, sobald ${esc(partner() || 'dein Schatz')} sie einträgt.</p>`}</section>
      <section class="card wishes" style="padding:14px 16px"><div class="head" style="display:flex;justify-content:space-between;align-items:center"><b>Meine Wünsche</b><button class="btn secondary small" data-act="wish-add">＋ Wunsch</button></div>
      ${eigen.length ? `<ul class="list" style="margin-top:8px">${eigen.map(w => `<li class="item"><div class="meta"><span>${fmtDate(w.created)}${w.done ? ' · erfüllt' : ''}</span><button class="icon-btn" data-act="wish-del" data-id="${esc(w.id)}" aria-label="Löschen">🗑️</button></div><p>${esc(w.text)}</p></li>`).join('')}</ul>`
        : `<p class="hint" style="margin:6px 0 0">${esc(partner() || 'Dein Schatz')} sieht diese Wünsche als Vorschläge bei den Ideen.</p>`}</section>`;
  }
  const wurf = ui.zufall && IDEAS.find(i => i.id === ui.zufall && i.o.includes(ui.occ));
  if (wurf) h += `<div class="card" role="status" style="padding:16px"><small class="hint">Vorschlag für dich</small><h3 style="margin:4px 0">${esc(wurf.t)}</h3><p style="margin:0">${esc(wurf.x)}</p></div>`;
  if (bads.length) h += `<div class="card" style="padding:14px 16px"><b>Besser nicht:</b><div class="hint">${bads.map(b => esc(b.text)).join(' · ')}</div></div>`;

  let pool = IDEAS.filter(i => i.d === ui.dir && i.o.includes(ui.occ));
  if (ui.favs) pool = IDEAS.filter(i => S.favs.includes(i.id));
  const rand = seededRand(7);
  const given = new Map(S.gifts.filter(g => g.idea).map(g => [g.idea, g]));
  const scored = pool.map(i => {
    const hits = goods.filter(p => i.c.includes(p.cat));
    return { i, hits, s: hits.length * 2 + rand() - (given.has(i.id) ? 1000 : 0) };
  }).sort((a, b) => b.s - a.s);

  const perPage = 4;
  const pages = Math.max(1, Math.ceil(scored.length / perPage));
  const page = ui.page % pages;
  const shown = ui.favs ? scored : scored.slice(page * perPage, page * perPage + perPage);

  h += `<div class="row" style="margin-bottom:12px"><button class="pill" aria-pressed="${ui.favs}" data-act="toggle-favs">★ Gemerkt (${S.favs.length})</button><button class="pill" data-act="zufall">🎲 Überrasch mich</button></div>`;
  if (!shown.length) h += `<div class="empty"><span class="e">♡</span><b>Noch nichts gemerkt</b>Tippe bei einer Idee auf den Stern, dann findest du sie hier wieder.</div>`;
  h += shown.map(({ i, hits }) => {
    const note = hits.length ? hits[hits.length - 1] : null;   // jüngste passende Notiz, springt nicht beim Neuzeichnen
    const fav = S.favs.includes(i.id);
    const dirTag = ui.favs ? `<span class="chip" style="margin-bottom:8px">${DIRECTIONS[i.d].icon} ${DIRECTIONS[i.d].label}</span><br>` : '';
    return `<article class="card idea">${dirTag}<div style="display:flex;justify-content:space-between;align-items:flex-start"><h3>${esc(i.t)}</h3>
      <button class="heart" data-act="fav" data-id="${i.id}" aria-label="${fav ? 'Nicht mehr merken' : 'Merken'}" aria-pressed="${fav}">${fav ? '★' : '☆'}</button></div>
      <p>${esc(i.x)}</p>
      ${note ? `<div class="match">💡 Passt zu deiner Notiz: „${esc(note.text.length > 90 ? note.text.slice(0, 90) + '…' : note.text)}“</div>` : ''}
      ${given.has(i.id) ? `<div class="given">✓ Verschenkt am ${longDate(given.get(i.id).date)}</div>` : `<button class="pill give" data-act="give" data-id="${i.id}">🎁 Verschenkt</button>`}</article>`;
  }).join('');
  if (!ui.favs && pages > 1) h += `<button class="btn secondary" data-act="more-ideas">Weitere Ideen (${page + 1}/${pages})</button>`;

  h += giftsHTML();
  if (!ui.favs) {
    const inspo = goods.slice().sort((a, b) => (a.id + ui.page).localeCompare(b.id + ui.page)).slice(0, 3);
    h += `<h2 style="font-size:18px;margin:24px 2px 10px">Aus deinen Notizen</h2>`;
    h += inspo.length
      ? inspo.map(p => `<div class="card" style="padding:16px"><div class="hint">${PREF_CATS[p.cat].icon} ${esc(p.text.length > 80 ? p.text.slice(0, 80) + '…' : p.text)}</div><div style="margin-top:4px">${esc(PREF_STEMS[p.cat].replace('{n}', p.text.length > 40 ? p.text.slice(0, 40) + '…' : p.text))}</div></div>`).join('')
      : `<p class="hint">Sobald du unter „Vorlieben“ etwas notierst, entstehen hier persönliche Ideen – und passende Vorschläge oben werden vorne einsortiert.</p>`;
  }
  return h;
}

function viewMehr() {
  const s = S.settings;
  const stale = !s.lastExport || dayNum(dateStr()) - dayNum(s.lastExport) > 30;
  return `
  <section class="card"><h2>Persönliches</h2>
    <label class="label" for="set-name" style="margin-top:4px">Name deines Schatzes (optional, nur auf diesem Gerät)</label>
    <input type="text" id="set-name" value="${esc(s.name)}" maxlength="40" autocomplete="off" autocapitalize="words">
    <label class="label" for="set-bd">Geburtstag deines Schatzes (für den Countdown)</label>
    <input type="date" id="set-bd" value="${esc(s.birthday)}">
  </section>
  <section class="card"><h2>Als Paar</h2>
    <p class="hint" style="margin:0 0 8px">Für zwei Geräte in derselben Gruppe (🔑 oben rechts). Jeder trägt eigene Wünsche ein, der andere sieht sie bei den Ideen als Vorschläge. Wähle, wer dieses Gerät benutzt.</p>
    <label class="label" for="paar-a">Name Person 1</label><input type="text" id="paar-a" value="${esc(S.paar.a)}" maxlength="40" autocomplete="off" autocapitalize="words">
    <label class="label" for="paar-b">Name Person 2</label><input type="text" id="paar-b" value="${esc(S.paar.b)}" maxlength="40" autocomplete="off" autocapitalize="words">
    <span class="label">Dieses Gerät gehört</span>
    <div class="seg three" role="group" aria-label="Wer bin ich"><button aria-pressed="${ichNr() === 'a'}" data-act="ich" data-v="a">Person 1</button><button aria-pressed="${ichNr() === 'b'}" data-act="ich" data-v="b">Person 2</button><button aria-pressed="${ichNr() === ''}" data-act="ich" data-v="">Allein</button></div>
  </section>
  <section class="card"><h2>Backup</h2>
    <p class="hint">Alle Daten liegen nur in diesem Browser. Sichere sie regelmäßig – besonders vor einem Gerätewechsel. Nur wenn du „Erinnerungen aufs Handy“ aktivierst, merkt sich der Server pro Gerät, ob die Tagesaufgabe heute erledigt ist (ja oder nein). Aufgaben, Notizen und Vorlieben gehen nie an den Server.</p>
    <p class="hint">${s.lastExport ? `Letztes Backup: ${fmtDate(s.lastExport)}` : 'Noch kein Backup erstellt.'}${stale ? ' <b style="color:var(--accent)">⚠︎ Zeit für ein neues.</b>' : ''}</p>
    <div class="stack"><button class="btn" data-act="export">Backup speichern / teilen</button>
    <button class="btn secondary" data-act="import">Backup einspielen</button></div>
    <input type="file" id="import-file" accept="application/json,.json" hidden>
  </section>
  <section class="card"><h2>Auf dem iPhone installieren</h2>
    <p class="hint" style="margin:0">In Safari öffnen → Teilen-Symbol → „Zum Home-Bildschirm“. Danach startet die App wie eine normale App und funktioniert offline.</p></section>
  <section class="card"><h2>Zurücksetzen</h2>
    <div class="stack"><button class="btn danger" data-act="reset-tasks">Aufgaben-Fortschritt zurücksetzen</button>
    <button class="btn danger" data-act="reset-all">Alle Daten löschen</button></div></section>
  <p class="hint" style="text-align:center">Für dich · Version 1.3${memoryOnly ? '<br><b>Achtung: Speichern im Browser ist blockiert.</b>' : ''}</p>`;
}

/* ---------- Rendering ---------- */
const TITLES = {
  heute: () => ['Heute für ' + (partner() || 'deinen Schatz'), new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })],
  vorlieben: () => ['Vorlieben', 'Kleine Hinweise, die du sonst vergessen würdest'],
  ideen: () => ['Geschenkideen', 'Passend zu Anlass und Richtung'],
  mehr: () => ['Mehr', 'Einstellungen & Backup'],
};
function render(keepScroll) {
  const y = window.scrollY;
  try { sessionStorage.setItem('fuer-dich:tab', ui.tab); } catch {}
  const [t, sub] = TITLES[ui.tab]();
  $('#title').textContent = t; $('#subtitle').textContent = sub;
  const view = $('#view');
  view.innerHTML = { heute: viewHeute, vorlieben: viewVorlieben, ideen: viewIdeen, mehr: viewMehr }[ui.tab]();
  document.querySelectorAll('.tabbar button').forEach(b => b.setAttribute('aria-current', b.dataset.tab === ui.tab ? 'page' : 'false'));
  window.scrollTo(0, keepScroll ? y : 0);
  // Neue Ansicht: Inhalte gestaffelt einblenden. Bei Aktualisierungen derselben Ansicht bleibt alles ruhig.
  view.classList.remove('enter');
  if (!keepScroll) {
    [...view.children].forEach((c, i) => c.style.setProperty('--i', i));
    view.querySelectorAll('.list > li, .stats > .stat').forEach((c, i) => c.style.setProperty('--i', i + 1));
    void view.offsetWidth; view.classList.add('enter');
  }
  if (ui.fx === 'done') { celebrate(); }
  if (ui.popFav) { view.querySelector(`.heart[data-id="${ui.popFav}"]`)?.classList.add('pop'); }
  ui.fx = null; ui.popFav = null;
}
// Kleine Erfolgsanimation beim Abhaken: Karte federt, Punkte fliegen auseinander.
function celebrate() {
  const card = $('.task'); if (!card) return;
  card.classList.add('celebrate');
  const balken = $('.runde .bar > span'), jetzt = goalProgress().count;   // Balken wächst nur um den neuen Schritt
  if (balken && !calm()) balken.animate([{ width: `${Math.max(0, jetzt - 1) / GOAL * 100}%` }, { width: `${jetzt / GOAL * 100}%` }], { duration: 600, delay: 300, fill: 'backwards', easing: 'ease-out' });
  document.querySelectorAll('.stats .stat').forEach(s => s.classList.add('bump'));
  if (calm()) return;
  const b = document.createElement('div'); b.className = 'burst'; b.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2, r = 70 + Math.random() * 60;
    const dot = document.createElement('i');
    dot.style.setProperty('--x', Math.cos(a) * r + 'px'); dot.style.setProperty('--y', Math.sin(a) * r + 'px');
    b.append(dot);
  }
  card.append(b); setTimeout(() => b.remove(), 900);
}

// Nach dem Speichern: Ring und Haken im Knopf, dann erst schließen. Die Daten sind da schon gesichert.
function fertigSpeichern(knopf, weiter) {
  const sheet = knopf.closest('.sheet');
  if (!window.Feinschliff) return weiter();
  sheet.dataset.fertig = '1';
  Feinschliff.ring(knopf).haken(200);
  setTimeout(() => { if (sheet.isConnected && !sheet.closest('.closing')) weiter(); else render(true); }, 620);
}

/* ---------- Toast & Sheet ---------- */
let toastTimer;
function toast(msg, actLabel, actFn) {
  const el = $('#toast'); el.textContent = msg;
  el.classList.toggle('has-action', !!actFn);
  if (actFn) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 't-act'; b.textContent = actLabel;
    b.onclick = () => { el.classList.remove('show', 'has-action'); clearTimeout(toastTimer); actFn(); };
    el.append(b);
  }
  el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show', 'has-action'), actFn ? 5000 : 2400);
}
let lastFocus = null;
function closeSheet() {
  const bd = $('#sheet-root .backdrop:not(.closing)'); if (!bd) return;
  if (calm()) bd.remove();
  else { bd.classList.add('closing'); setTimeout(() => bd.remove(), 180); }
  if (lastFocus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
  lastFocus = null;
}
function openPrefSheet(id) {
  const p = id ? S.prefs.find(x => x.id === id) : null;
  let cat = p ? p.cat : (ui.filter !== 'alle' ? ui.filter : 'sonstiges');
  lastFocus = document.activeElement;
  $('#sheet-root').innerHTML = `<div class="backdrop" data-act="close-sheet"><div class="sheet" role="dialog" aria-modal="true" aria-label="Vorliebe notieren">
    <div class="grab"></div><h2>${p ? 'Notiz bearbeiten' : 'Neue Notiz'}</h2>
    <label class="label" for="pref-text">Was hat dein Schatz erwähnt oder was magst du dir merken?</label>
    <textarea id="pref-text" maxlength="1000" placeholder="z. B. liebt Pistazieneis, wünscht sich Wanderschuhe …">${p ? esc(p.text) : ''}</textarea>
    <span class="label">Kategorie</span>
    <div class="seg three" id="cat-seg">${Object.entries(PREF_CATS).map(([k, c]) => `<button type="button" data-cat="${k}" aria-pressed="${k === cat}"><span class="e">${c.icon}</span><span style="font-size:12px">${c.label}</span></button>`).join('')}</div>
    <label class="check"><input type="checkbox" id="pref-neg" ${p && p.neg ? 'checked' : ''}> Lieber nicht (mag dein Schatz nicht / schon vorhanden)</label>
    <div class="stack" style="margin-top:16px"><button class="btn" id="pref-save">Speichern</button>
    ${p ? '<button class="btn danger" id="pref-del">Löschen</button>' : ''}</div>
    <p class="kbd-hint">⌘/Strg + Enter speichert · Esc schließt</p></div></div>`;
  const sheet = $('.sheet');
  sheet.addEventListener('click', e => e.stopPropagation());
  $('#cat-seg').addEventListener('click', e => {
    const b = e.target.closest('[data-cat]'); if (!b) return; cat = b.dataset.cat;
    document.querySelectorAll('#cat-seg button').forEach(x => x.setAttribute('aria-pressed', x === b));
  });
  $('#pref-save').onclick = () => {
    if ($('.sheet')?.dataset.fertig) return;
    const text = $('#pref-text').value.trim();
    if (!text) { $('#pref-text').focus(); toast('Bitte etwas eintragen.'); return; }
    const neg = $('#pref-neg').checked;
    if (p) Object.assign(p, { text, cat, neg });
    else S.prefs.push({ id: uid(), text, cat, neg, created: dateStr() });
    save(); fertigSpeichern($('#pref-save'), () => { closeSheet(); ui.filter = 'alle'; render(true); toast('Gespeichert'); });
  };
  if (p) $('#pref-del').onclick = () => {
    if (!confirm('Diese Notiz löschen?')) return;
    const idx = S.prefs.indexOf(p);
    S.prefs = S.prefs.filter(x => x.id !== p.id); save(); closeSheet(); render(true);
    toast('Notiz gelöscht', 'Rückgängig', () => { S.prefs.splice(Math.min(idx, S.prefs.length), 0, p); save(); render(true); toast('Wiederhergestellt'); });
  };
  $('#pref-text').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); $('#pref-save').click(); } });
  setTimeout(() => $('#pref-text').focus(), 120);
}

/* ---------- Wünsche (Paar) ---------- */
function openWishSheet() {
  lastFocus = document.activeElement;
  $('#sheet-root').innerHTML = `<div class="backdrop" data-act="close-sheet"><div class="sheet" role="dialog" aria-modal="true" aria-label="Wunsch eintragen">
    <div class="grab"></div><h2>Neuer Wunsch</h2>
    <label class="label" for="wish-text">Was wünschst du dir?</label>
    <input type="text" id="wish-text" maxlength="200" autocomplete="off" placeholder="z. B. Wanderschuhe, ein Abend zu zweit …">
    <div class="stack" style="margin-top:16px"><button class="btn" id="wish-save">Speichern</button></div></div></div>`;
  $('.sheet').addEventListener('click', e => e.stopPropagation());
  $('#wish-save').onclick = () => {
    if ($('.sheet')?.dataset.fertig) return;
    const text = $('#wish-text').value.trim();
    if (!text) { $('#wish-text').focus(); toast('Bitte etwas eintragen.'); return; }
    S.wishes.push({ id: uid(), von: ichNr(), text, created: dateStr(), done: false });
    save(); fertigSpeichern($('#wish-save'), () => { closeSheet(); render(true); toast('Gespeichert'); });
  };
  $('#wish-text').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('#wish-save').click(); } });
  setTimeout(() => $('#wish-text').focus(), 120);
}

/* ---------- Neuigkeiten ---------- */
function showNews() {
  // pro Gerät merken: der Gruppenstand gilt für beide, die Neuigkeiten soll aber jede Person sehen
  try { if (localStorage.getItem('fuer-dich:news') === NEWS_ID) return; } catch {}
  $('#sheet-root').innerHTML = `<div class="backdrop"><div class="sheet" role="dialog" aria-modal="true" aria-labelledby="news-title">
    <div class="grab"></div><h2 id="news-title">✨ Neu in „Für dich“</h2>
    <ul class="news">
      <li><b>Schneller erledigt:</b> Der Knopf steht jetzt direkt bei der Aufgabe.</li>
      <li><b>Eure Runde:</b> Ein Balken zeigt, wie viele der 100 Aufgaben schon geschafft sind.</li>
      <li><b>Merken:</b> Der Stern fliegt zu „Gemerkt“, dort findest du die Idee wieder.</li>
    </ul>
    <button class="btn" data-act="close-news">Verstanden</button></div></div>`;
}

/* ---------- Backup ---------- */
async function doExport() {
  S.settings.lastExport = dateStr(); save();
  const json = JSON.stringify(S, null, 2);
  const name = `fuer-dich-backup-${dateStr()}.json`;
  const file = new File([json], name, { type: 'application/json' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Backup Für dich' }); render(true); return; }
  } catch (e) { if (e && e.name === 'AbortError') { render(true); return; } }
  const url = URL.createObjectURL(file);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
  toast('Backup heruntergeladen'); render(true);
}
async function doImport(file) {
  try {
    const data = JSON.parse(await file.text());
    if (!data || data.app !== APP_ID || typeof data.version !== 'number') throw new Error('format');
    const n = normalize(data);
    if (!confirm(`Backup einspielen?\n\n${n.prefs.length} Notizen, ${n.days.length} Tage, ${n.gifts.length} Geschenke, ${n.tasks.history.length} erledigte Aufgaben.\nDeine aktuellen Daten werden ersetzt, auch für alle in deiner Gruppe.`)) return;
    keepTodaysSwaps(n, S); n.settings.seenNews = S.settings.seenNews;
    S = n; save(); render(true); toast('Backup eingespielt');
  } catch { toast('Das ist keine gültige Backup-Datei.'); }
}

function undoTask() {
  const td = S.tasks.today; if (!td || !td.done) return;
  td.done = false;
  S.tasks.done = S.tasks.done.filter(i => i !== td.id);
  const idx = S.tasks.history.map(h => h.date + h.id).lastIndexOf(td.date + td.id);
  if (idx >= 0) S.tasks.history.splice(idx, 1);
  save(); window.pushStatusMelden?.(false, td.date); render(true);
}

/* ---------- Ereignisse ---------- */
document.addEventListener('click', e => {
  const tab = e.target.closest('[data-tab]');
  if (tab) { ui.tab = tab.dataset.tab; render(); return; }
  const el = e.target.closest('[data-act]'); if (!el) return;
  const act = el.dataset.act, v = el.dataset.v;
  switch (act) {
    case 'done-task': {
      // Tag inzwischen gewechselt: erst die neue Aufgabe zeigen
      if (S.tasks.today?.date !== dateStr()) { render(); toast('Neuer Tag, neue Aufgabe'); break; }
      const td = S.tasks.today; if (td.done) break; td.done = true;
      if (!S.tasks.done.includes(td.id)) S.tasks.done.push(td.id);
      S.tasks.history.push({ date: td.date, id: td.id, round: Math.floor(S.tasks.history.length / GOAL) + 1 });
      save(); window.pushStatusMelden?.(true, td.date);
      // Gezählt ist schon. Kurzer Haken im Knopf, dann die Karte im neuen Stand zeigen.
      const weiter = () => { ui.fx = ui.tab === 'heute' ? 'done' : null; if (ui.tab === 'heute') render(true); toast('Super – das kommt an', 'Rückgängig', undoTask); };
      if (!window.Feinschliff) { weiter(); break; }
      Feinschliff.ring(el).haken(200); setTimeout(weiter, 620); break;
    }
    case 'undo-task': undoTask(); break;
    case 'nah-ideen': ui.tab = 'ideen'; render(); break;
    case 'share-task': {
      const txt = `Heute für uns: ${taskById(S.tasks.today.id).t}`;
      if (navigator.share) navigator.share({ text: txt }).catch(() => {});
      else navigator.clipboard.writeText(txt).then(() => toast('In die Zwischenablage kopiert')).catch(() => {});
      break;
    }
    case 'swap-task': swapTask(); render(true); break;
    case 'close-news': try { localStorage.setItem('fuer-dich:news', NEWS_ID); } catch {} S.settings.seenNews = NEWS_ID; save(); closeSheet(); break;
    case 'toggle-history': ui.history = !ui.history; render(true); break;
    case 'filter': ui.filter = v; render(true); break;
    case 'add-pref': openPrefSheet(); break;
    case 'edit-pref': openPrefSheet(el.dataset.id); break;
    case 'close-sheet': closeSheet(); break;
    case 'add-day': openDaySheet(); break;
    case 'edit-day': openDaySheet(el.dataset.id); break;
    case 'days-cal': daysToCalendar(); break;
    case 'add-gift': openGiftSheet(); break;
    case 'edit-gift': openGiftSheet(el.dataset.id); break;
    case 'give': openGiftSheet(null, IDEAS.find(i => i.id === el.dataset.id)); break;
    case 'occ': ui.occ = v; ui.page = 0; ui.favs = false; render(true); break;
    case 'dir': ui.dir = v; ui.page = 0; ui.favs = false; render(true); break;
    case 'more-ideas': ui.page++; render(); break;
    case 'zufall': {
      const pool = IDEAS.filter(i => i.o.includes(ui.occ) && !S.gifts.some(g => g.idea === i.id) && i.id !== ui.zuletztZufall);
      if (!pool.length) break;
      const i = pool[Math.floor(Math.random() * pool.length)];
      ui.zuletztZufall = i.id; ui.zufall = i.id; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); break;
    }
    case 'toggle-favs': ui.favs = !ui.favs; render(true); break;
    case 'fav': {
      const id = el.dataset.id;
      const added = !S.favs.includes(id);
      S.favs = added ? [...S.favs, id] : S.favs.filter(f => f !== id);
      if (added) {
        ui.popFav = id;
        const ziel = $('[data-act=toggle-favs]');   // Stern fliegt zu „Gemerkt“, wenn der Knopf zu sehen ist
        if (ziel && ziel.getBoundingClientRect().top > 0) window.Feinschliff?.bogen(el, ziel, { inhalt: '<span class="flug">★</span>' });
      }
      save(); render(true); if (added) toast('Gemerkt'); break;
    }
    case 'ich': try { if (v) localStorage.setItem('fuer-dich:ich', v); else localStorage.removeItem('fuer-dich:ich'); } catch {} render(true); toast(v ? 'Gespeichert' : 'Allein-Modus'); break;
    case 'wish-add': openWishSheet(); break;
    case 'wish-del': {
      const w = S.wishes.find(x => x.id === el.dataset.id); if (!w || !confirm('Diesen Wunsch löschen?')) break;
      S.wishes = S.wishes.filter(x => x.id !== w.id); save(); render(true); toast('Wunsch gelöscht'); break;
    }
    case 'wish-hide': { const w = S.wishes.find(x => x.id === el.dataset.id); if (w) { w.done = true; save(); render(true); toast('Ausgeblendet'); } break; }
    case 'wish-give': {
      const w = S.wishes.find(x => x.id === el.dataset.id); if (!w) break;
      openGiftSheet(null, { t: w.text }, () => { w.done = true; }); break;
    }
    case 'export': doExport(); break;
    case 'import': $('#import-file').click(); break;
    case 'reset-tasks':
      if (confirm('Fortschritt der Aufgaben zurücksetzen? Notizen bleiben erhalten.')) {
        const prev = { tasks: S.tasks };
        S.tasks = defaults().tasks; keepTodaysSwaps(S, prev); save(); render(true); toast('Zurückgesetzt');
      } break;
    case 'reset-all':
      if (confirm('Wirklich ALLE Daten löschen? Das kann nicht rückgängig gemacht werden. Die Gruppe verlässt du dabei. Gelöscht wird nur auf diesem Gerät, die anderen behalten alles.\n\nTipp: Erst ein Backup speichern.')) {
        const seen = S.settings.seenNews;
        window.gruppeVergessen?.(); localStorage.removeItem(STORE_KEY);
        S = defaults(); S.settings.seenNews = seen; save(); ui.filter = 'alle'; render(); toast('Alles gelöscht');
      } break;
  }
});
document.addEventListener('change', e => {
  if (e.target.id === 'import-file' && e.target.files[0]) { doImport(e.target.files[0]); e.target.value = ''; }
  if (e.target.id === 'set-bd') { S.settings.birthday = e.target.value; save(); toast('Gespeichert'); }
});
document.addEventListener('input', e => {
  if (e.target.id === 'paar-a' || e.target.id === 'paar-b') { S.paar[e.target.id.slice(-1)] = e.target.value.slice(0, 40); save(); }
  if (e.target.id === 'set-name') { S.settings.name = e.target.value.slice(0, 40); save(); }
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'set-name') { e.target.blur(); toast('Gespeichert'); } });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
// Als Paar: beim Zurückkehren zur App den neuesten Gruppenstand holen (gruppe.js holt ihn beim Start), damit Wünsche des anderen ankommen.
const GELADEN = Date.now();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && ichNr() && ui.tab !== 'mehr' && Date.now() - GELADEN > 45000 && !$('.sheet') && document.activeElement?.tagName !== 'INPUT'
    && localStorage.getItem('gruppe.fuerdich.aktiv') && localStorage.getItem('gruppe.fuerdich.offen') !== '1') { location.reload(); return; }
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !$('.sheet') && document.activeElement?.tagName !== 'INPUT') render(true);
});

/* ---------- Start ---------- */
render();
showNews();
// Automatische Aktualisierung: beim Öffnen nach einer neuen Version suchen; wird sie übernommen, einmal neu laden.
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  // Beim ersten Öffnen aus Jarvis steuert dessen Service Worker die Seite, das ist kein Update dieser App
  const steuert = navigator.serviceWorker.controller;
  const hadController = !!steuert && steuert.scriptURL === new URL('sw.js', document.baseURI).href;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !reloaded) { reloaded = true; location.reload(); }
  });
  navigator.serviceWorker.register('sw.js').then((reg) => reg.update()).catch(() => {});
}
