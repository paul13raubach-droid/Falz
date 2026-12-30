'use strict';
// Grundlagen für alle Teile der Oberfläche: Zustand, Übersetzung, Elemente, Symbole, Meldungen.
const $ = (id) => document.getElementById(id);
const call = window.falz.call;

const S = { accounts: [], active: null, secure: true, googleReady: false, demo: false, settings: {}, hasLock: false, rules: {}, lang: 'de', folders: [], folder: null, kind: null, query: '', items: [], more: false, sel: null, mail: null, run: 0, menu: false, addresses: new Map(), jobs: [] };

// Deutsche Texte sind zugleich die Schlüssel. Übersetzungen stehen in en.js.
function t(text, vars) {
  let s = text;
  if (S.lang === 'en') { s = EN[text]; if (s === undefined) { console.warn('Übersetzung fehlt:', text); s = text; } }
  return vars ? s.replace(/\{(\w+)\}/g, (_, k) => vars[k]) : s;
}
const errorText = (e) => { const m = e?.message ?? String(e); return S.lang === 'en' && EN[m] !== undefined ? EN[m] : m; };
function translatePage() {
  document.documentElement.lang = S.lang;
  if (S.lang !== 'en') return;
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) { const n = walk.currentNode, x = n.nodeValue.trim(); if (x.length > 1 && n.parentElement.tagName !== 'SCRIPT' && x !== 'Falz') n.nodeValue = n.nodeValue.replace(x, () => t(x)); }
  for (const a of ['title', 'placeholder', 'aria-label']) document.querySelectorAll(`[${a}]`).forEach((n) => n.setAttribute(a, t(n.getAttribute(a))));
}

// Kleiner Helfer zum Bauen von Elementen. Text landet immer als Text, nie als HTML.
function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k in n && k !== 'list' && k !== 'style') n[k] = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  n.append(...kids.flat().filter((x) => x != null && x !== false));
  return n;
}
const ICONS = {
  inbox: 'M3 13h5l1.500 3h5L16 13h5M5 5h14l2 8v6H3v-6z', starred: 'M12 3.500l2.600 5.400 5.900.8-4.300 4.100 1 5.900L12 16.900l-5.200 2.800 1-5.900L3.500 9.700l5.900-.8z',
  sent: 'M21 3L10 14M21 3l-7 18-4-7-7-4z', drafts: 'M4 20h4L19 9l-4-4L4 16z', archive: 'M3 4h18v5H3zM5 9v11h14V9M10 13h4',
  junk: 'M12 3l9 9-9 9-9-9zM12 8v5M12 16v.01', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', folder: 'M3 6h6l2 2h10v11H3z',
  reply: 'M10 5L4 11l6 6M4 11h9c4 0 7 3 7 8', all: 'M12 5l-6 6 6 6M7 5l-5 6 5 6M6 11h8c4 0 7 3 7 8', forward: 'M14 5l6 6-6 6M20 11h-9c-4 0-7 3-7 8',
  clip: 'M20 11l-8.500 8.500a5 5 0 01-7-7L13 4a3.500 3.500 0 015 5l-8.500 8.500a1.800 1.800 0 01-2.500-2.500L15 7', unread: 'M3 6h18v13H3zM3 7l9 7 9-7', back: 'M15 5l-7 7 7 7', close: 'M6 6l12 12M18 6L6 18',
  bell: 'M6 16V11a6 6 0 0112 0v5l2 2H4zM10 21h4', mute: 'M6 16V11a6 6 0 0112 0v5l2 2H4zM10 21h4M3 3l18 18',
  gear: 'M10.13 5.25L10.41 2.74L13.59 2.74L13.87 5.25L15.45 5.91L17.43 4.32L19.68 6.57L18.09 8.55L18.75 10.13L21.26 10.41L21.26 13.59L18.75 13.87L18.09 15.45L19.68 17.43L17.43 19.68L15.45 18.09L13.87 18.75L13.59 21.26L10.41 21.26L10.13 18.75L8.55 18.09L6.57 19.68L4.32 17.43L5.91 15.45L5.25 13.87L2.74 13.59L2.74 10.41L5.25 10.13L5.91 8.55L4.32 6.57L6.57 4.32L8.55 5.91zM12 8.900a3.100 3.100 0 100 6.200 3.100 3.100 0 000-6.200z',
  refresh: 'M20 5v5h-5M4 19v-5h5M19 10a8 8 0 00-14-3M5 14a8 8 0 0014 3',
  lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 017 0v3', clock: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v5l3.500 2', big: 'M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7',
  link: 'M10 14a4 4 0 006 0l3-3a4 4 0 00-6-6l-1 1M14 10a4 4 0 00-6 0l-3 3a4 4 0 006 6l1-1', smile: 'M12 3a9 9 0 100 18 9 9 0 000-18zM8.500 14c1.500 2.500 5.500 2.500 7 0M9 9.500v.01M15 9.500v.01',
  quote: 'M5 6v12M9 8h10M9 12h10M9 16h6', ul: 'M9 6h11M9 12h11M9 18h11M4.500 6v.01M4.500 12v.01M4.500 18v.01', ol: 'M10 6h10M10 12h10M10 18h10M4 4.500l1.500-.5v4M4 11h2.500L4 14.500h2.500M4 17h2.500v3.500H4', eraser: 'M8 19h12M4 14l9-9 6 6-8 8H8z', user: 'M12 4a4 4 0 100 8 4 4 0 000-8zM4 20c1-4 4-6 8-6s7 2 8 6', look: 'M12 3c4 5 6 7.500 6 11a6 6 0 01-12 0c0-3.500 2-6 6-11zM9 14a3 3 0 003 3', keys: 'M3 6h18v12H3zM7 10v.01M11 10v.01M15 10v.01M8 14h8', sort: 'M4 6h16v4H4zM6 14h12M8 18h8', pen: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
};
function icon(name, cls) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', cls ? `i ${cls}` : 'i'); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', ICONS[name]); s.append(p);
  return s;
}

const nameOf = (p) => p.name || p.address || t('Unbekannt');
const sizeText = (n) => (n > 1e6 ? `${(n / 1e6).toLocaleString(locale(), { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);
const locale = () => (S.lang === 'en' ? 'en-GB' : 'de-DE');
const hour12 = () => S.settings.clock24 === false;
const clock = (d) => new Date(d).toLocaleTimeString(locale(), { hour: hour12() ? 'numeric' : '2-digit', minute: '2-digit', hour12: hour12() });
const longDate = (d) => `${new Date(d).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })}, ${clock(d)}`;

let toastTimer;
function toast(text, label, action) {
  $('toast').replaceChildren(text, ...(label ? [el('button', { textContent: label, onclick: () => { $('toast').hidden = true; action(); } })] : []));
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, label ? 7000 : 4000);
}
const guard = (p) => p.catch((e) => toast(errorText(e)));
function fail(id, e) { $(id).textContent = errorText(e); $(id).hidden = false; }
function notice(text, label, action) {
  $('notice').hidden = !text;
  if (text) $('notice').replaceChildren(text, ' ', ...(label ? [el('button', { textContent: label, onclick: action })] : []));
}

// Kleines Aufklappfenster an einem Knopf.
let popAnchor = null;
function pop(anchor, ...kids) {
  if (popAnchor === anchor) return closePop();
  const p = $('pop');
  p.replaceChildren(...kids);
  p.hidden = false; popAnchor = anchor;
  const a = anchor.getBoundingClientRect(), w = p.offsetWidth, h = p.offsetHeight;
  p.style.left = `${Math.max(8, Math.min(a.left, innerWidth - w - 8))}px`;
  p.style.top = `${a.top > h + 12 ? a.top - h - 6 : Math.min(a.bottom + 6, innerHeight - h - 8)}px`;
}
function closePop() { $('pop').hidden = true; $('pop').replaceChildren(); popAnchor = null; }
document.addEventListener('mousedown', (e) => { if (popAnchor && !$('pop').contains(e.target) && !popAnchor.contains(e.target)) closePop(); });

function confirmBox(title, text, yes) {
  return new Promise((resolve) => {
    const d = $('ask');
    d.replaceChildren(el('h2', { textContent: title }), el('p', { textContent: text }), el('footer', {}, el('button', { className: 'btn', textContent: t('Abbrechen'), onclick: () => d.close('') }), el('button', { className: 'primary', textContent: yes, onclick: () => d.close('ja') })));
    d.returnValue = '';
    d.onclose = () => resolve(d.returnValue === 'ja');
    d.showModal();
  });
}

/* ---------- Gleitende Markierung ---------- */
// Eine einzige Pille je Liste. Sie bleibt beim Neuzeichnen bestehen und fährt zum ausgewählten Eintrag.
// key ist die Auswahl: Ändert sie sich, gleitet die Pille. Verschiebt sich nur der Eintrag, folgt sie sofort.
function glide(box, target, key) {
  const pill = $(box).querySelector('.glide');
  if (!target || !target.offsetHeight) { pill.classList.remove('on'); pill.dataset.key = ''; return; }
  const travel = pill.classList.contains('on') && pill.dataset.key !== String(key);
  const top = `translateY(${target.offsetTop}px)`, height = `${target.offsetHeight}px`;
  if (pill.style.transform !== top || pill.style.height !== height) {
    if (travel) pill.classList.add('go');
    else if (pill.dataset.key !== String(key) || !pill.classList.contains('go')) { pill.classList.remove('go'); }
    pill.style.transform = top; pill.style.height = height;
  }
  if (!pill.classList.contains('on')) { void pill.offsetHeight; pill.classList.add('on'); }
  pill.dataset.key = String(key);
}
document.addEventListener('transitionend', (e) => { if (e.target.classList?.contains('glide') && e.propertyName === 'transform') e.target.classList.remove('go'); });
function glideAll() {
  glide('folders', $('folders').querySelector('[aria-current]'), S.folder?.path);
  glide('list', $('list').querySelector('.mail.on'), S.sel);
  if (!$('settings').hidden) glide('s-nav', $('s-nav').querySelector('[aria-current]'), $('s-nav').querySelector('[aria-current]')?.dataset.tab);
}
new ResizeObserver(() => glideAll()).observe(document.documentElement);
document.fonts.ready.then(() => glideAll());

/* ---------- Designs ---------- */
// Die Farben stehen in themes.css. Ein neues Design braucht dort einen Block und hier einen Eintrag.
const THEMES = [['schwarz', 'Schwarz'], ['auto', 'Automatisch'], ['post', 'Post'], ['nebel', 'Nebel'], ['flieder', 'Flieder'], ['koralle', 'Koralle'], ['schiefer', 'Schiefer'], ['nacht', 'Nacht'], ['wald', 'Wald'], ['club', 'Club']];
const theme = () => { try { const x = localStorage.getItem('design'); return THEMES.some(([k]) => k === x) ? x : 'schwarz'; } catch { return 'schwarz'; } };
function applyTheme(x) {
  document.documentElement.dataset.theme = x;
  try { localStorage.setItem('design', x); } catch { /* gilt dann nur für jetzt */ }
}
const isDark = () => { const s = getComputedStyle(document.documentElement).colorScheme; return s === 'dark' || (s.includes('light') && s.includes('dark') && matchMedia('(prefers-color-scheme: dark)').matches); };
applyTheme(theme());

/* ---------- Töne ---------- */
const TONES = { glocke: 'Glocke', tropfen: 'Tropfen', holz: 'Holz', zweiklang: 'Zweiklang', kein: 'Kein Ton' };
let audio;
function beep(freq, at, length, gain = 0.25, type = 'sine', to = freq) {
  const o = audio.createOscillator(), g = audio.createGain(), s = audio.currentTime + at;
  o.type = type; o.frequency.setValueAtTime(freq, s); o.frequency.exponentialRampToValueAtTime(to, s + length);
  g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(gain, s + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, s + length);
  o.connect(g).connect(audio.destination); o.start(s); o.stop(s + length + 0.05);
}
async function ding(name = S.settings.sound) {
  if (name === 'kein') return;
  audio ||= new AudioContext();
  await audio.resume();
  if (name === 'eigener') {
    const bytes = await call('sound').catch(() => null);
    try {
      const src = audio.createBufferSource();
      src.buffer = await audio.decodeAudioData(new Uint8Array(bytes).buffer);
      src.connect(audio.destination); src.start(0, 0, 10);
      return;
    } catch { if (bytes) toast(t('Diesen Ton kann Falz nicht abspielen.')); name = 'glocke'; }
  }
  if (name === 'tropfen') beep(420, 0, 0.16, 0.3, 'sine', 1300);
  else if (name === 'holz') { beep(820, 0, 0.07, 0.3, 'triangle', 500); beep(620, 0.12, 0.08, 0.3, 'triangle', 380); }
  else if (name === 'zweiklang') { beep(659, 0, 0.28); beep(988, 0.14, 0.45); }
  else { beep(1047, 0, 1.1, 0.22); beep(2637, 0, 0.5, 0.07); beep(3951, 0, 0.25, 0.03); }
}
