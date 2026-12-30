'use strict';
const ROLE = { inbox: 'Posteingang', starred: 'Markiert', sent: 'Gesendet', drafts: 'Entwürfe', archive: 'Archiv', junk: 'Spam', trash: 'Papierkorb', planned: 'Geplant' };
const KIND = { people: 'Persönliches', shop: 'Einkäufe', news: 'Newsletter', auto: 'Automatische Mails' };
const PLANNED = { path: '\u0000geplant', role: 'planned', name: 'Geplant' };
const role = () => S.folder?.role;
const gold = () => icon('starred', 'gold');
const dayStart = (x) => new Date(x).setHours(0, 0, 0, 0);
function when(x) {
  const d = new Date(x), days = Math.round((dayStart(Date.now()) - dayStart(x)) / 864e5);
  if (days <= 0) return clock(d);
  if (days < 7) return d.toLocaleDateString(locale(), { weekday: 'short' });
  return d.toLocaleDateString(locale(), d.getFullYear() === new Date().getFullYear() ? { day: 'numeric', month: 'short' } : { day: '2-digit', month: '2-digit', year: '2-digit' });
}
function section(x) {
  const days = Math.round((dayStart(Date.now()) - dayStart(x)) / 864e5);
  return t(days <= 0 ? 'Heute' : days === 1 ? 'Gestern' : days < 7 ? 'Letzte 7 Tage' : days < 31 ? 'Letzter Monat' : 'Älter');
}

/* ---------- Anmeldung ---------- */
function step(name) {
  for (const s of ['form', 'google', 'pass', 'wait']) $(`step-${s}`).hidden = s !== name;
  for (const id of ['f-error', 'g-error', 'p-error']) $(id).hidden = true;
}
let again = null; // Konto, das sich nur neu anmelden muss
function showLogin(email = '') {
  again = S.accounts.find((a) => a.email === email)?.id || null;
  $('app').hidden = $('login').hidden = false;
  $('app').hidden = true; $('compose').hidden = true;
  $('b-cancel').hidden = !(S.folder && (S.active || S.demo));
  $('f-email').value = email; $('f-pass').value = '';
  $('f-name').value = S.accounts.find((a) => a.email === email)?.name || ''; $('f-servers').hidden = true;
  for (const id of ['s-imap', 's-smtp', 's-user']) $(id).value = '';
  const known = S.accounts.find((a) => a.email === email);
  if (known && !known.gmail) { step('pass'); probe(); $('f-pass').focus(); } else { step('form'); $('b-google').focus(); }
}
async function googleLogin(id) {
  step('wait');
  try { await call('googleLogin', id); await enter(); } catch (e) {
    if (e.message === 'Abgebrochen' || $('login').hidden) return;
    step('form'); fail('f-error', e);
  }
}
// Ein persönlicher Google-Zugang lässt nur das Konto zu, das ihn angelegt hat. Für weitere braucht es einen externen.
$('b-google').onclick = () => (again && S.googleReady ? googleLogin(again) : S.googleReady && !(S.googlePersonal && S.accounts.length) ? googleLogin() : step('google'));
document.querySelectorAll('[data-help]').forEach((b) => { b.onclick = () => call('help', b.dataset.help); });
$('w-blocked').onclick = () => { call('googleCancel').catch(() => {}); step('google'); };
$('g-import').onclick = async () => { try { if (await call('googleImport')) { S.googleReady = true; S.googlePersonal = false; googleLogin(); } } catch (e) { fail('g-error', e); } };
$('g-pass').onclick = $('b-mail').onclick = () => { step('pass'); probe(); $($('f-email').value ? 'f-pass' : 'f-email').focus(); };
document.querySelectorAll('.b-back').forEach((b) => { b.onclick = () => { call('googleCancel').catch(() => {}); step('form'); }; });
$('b-cancel').onclick = () => { $('login').hidden = true; $('app').hidden = false; };
// Hinweis zum Anbieter, sobald die Adresse steht.
let provider = null, probing = 0;
async function probe() {
  const email = $('f-email').value.trim(), my = ++probing, h = $('p-hint');
  h.hidden = true; provider = null;
  if (!/^\S+@\S+\.\S+$/.test(email)) return;
  const p = await call('discover', email).catch(() => null);
  if (my !== probing) return;
  provider = { email, found: p };
  if (p?.kind === 'google') h.replaceChildren(`${t('Das ist ein Google-Konto. Einfacher geht es mit „Mit Google anmelden“. Hier brauchst du ein App-Passwort.')} `, el('button', { type: 'button', className: 'link', textContent: t('App-Passwort anlegen'), onclick: () => call('help', 'appPassword') }));
  else if (p?.hint) h.textContent = t(p.hint);
  else return;
  h.hidden = false;
}
$('f-email').addEventListener('change', probe);
function showServers(p) {
  const d = $('f-email').value.trim().split('@')[1] || '';
  $('s-imap').value ||= p?.imap?.host || (d && `imap.${d}`); $('s-smtp').value ||= p?.smtp?.host || (d && `smtp.${d}`);
  if (p?.imap) { $('s-imap-port').value = p.imap.port; $('s-smtp-port').value = p.smtp.port; }
  $('f-servers').hidden = false;
}
$('p-manual').onclick = () => { if ($('f-servers').hidden) showServers(provider?.found); else $('f-servers').hidden = true; };
$('step-pass').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = $('f-email').value.trim(), v = (id) => $(id).value.trim();
  $('p-submit').disabled = true; $('p-submit').textContent = t('Verbinde …'); $('p-error').hidden = true;
  try {
    let servers;
    if (!$('f-servers').hidden) {
      const ip = Number(v('s-imap-port')), sp = Number(v('s-smtp-port'));
      servers = { imap: { host: v('s-imap'), port: ip, secure: ip === 993 }, smtp: { host: v('s-smtp'), port: sp, secure: sp === 465 }, user: v('s-user') };
    } else {
      servers = provider?.email === email && provider.found ? provider.found : await call('discover', email);
      if (servers?.kind === 'unsupported') throw new Error('Microsoft-Konten wie Outlook, Hotmail und Microsoft 365 kann Falz noch nicht.');
      if (!servers) { showServers(); throw new Error('Diesen Anbieter kenne ich nicht. Prüfe die Server und melde dich noch einmal an.'); }
    }
    await call('mailLogin', { email, password: $('f-pass').value, name: v('f-name'), servers });
    $('f-pass').value = '';
    await enter();
  } catch (x) { fail('p-error', x); } finally { $('p-submit').disabled = false; $('p-submit').textContent = t('Anmelden'); }
});

/* ---------- Sperre ---------- */
function showLock() {
  for (const id of ['app', 'login', 'settings', 'compose']) $(id).hidden = true;
  $('ask').close?.(); closePop(); $('toast').hidden = true;
  // Nichts Lesbares im Fenster zurücklassen.
  $('list-rows').replaceChildren(); $('reader').replaceChildren(); $('accounts').replaceChildren(); $('folder-rows').replaceChildren(); $('people').replaceChildren();
  Object.assign(S, { items: [], mail: null, sel: null, folder: null });
  document.title = 'Falz';
  $('u-code').value = ''; $('u-error').hidden = true; $('lock').hidden = false; $('u-code').focus();
}
$('lock').querySelector('form').addEventListener('submit', async (e) => { e.preventDefault(); try { await call('unlock', $('u-code').value); } catch (x) { fail('u-error', x); $('u-code').select(); } });
$('u-forgot').onclick = () => resetAll();

/* ---------- Start und Ordner ---------- */
function refreshHints() { drawHints(); if (S.mail && !$('app').hidden) drawReader(); }
function drawHints() {
  const m = S.settings.muted;
  $('b-mute').replaceChildren(icon(m ? 'mute' : 'bell')); $('b-mute').setAttribute('aria-pressed', String(!!m));
  $('b-mute').title = m ? withKey('Stumm ausschalten', 'mute') : withKey('Stumm schalten', 'mute');
  $('b-mute').setAttribute('aria-label', $('b-mute').title);
  $('b-set').title = withKey('Einstellungen', 'settings'); $('b-ref').title = withKey('Aktualisieren', 'refresh'); $('b-lock').title = withKey('Sperren', 'lock');
  $('b-lock').hidden = !S.hasLock; $('b-new').title = withKey('Neue Mail', 'new'); $('c-attach').title = withKey('Datei anhängen', 'attach'); $('c-discard').title = t('Verwerfen');
  for (const id of ['b-ref', 'b-set', 'b-lock', 'c-attach', 'c-discard']) $(id).setAttribute('aria-label', $(id).title);
}
$('b-ref').append(icon('refresh')); $('b-ref').onclick = () => DO.refresh();
window.addEventListener('online', () => call('refresh').catch(() => {}));
$('b-set').append(icon('gear')); $('b-lock').append(icon('lock'));
$('b-set').onclick = () => openSettings(); $('b-lock').onclick = () => DO.lock(); $('b-mute').onclick = () => setMuted(!S.settings.muted);
async function setMuted(on) { const ok = await setting('muted', on); drawHints(); if (ok) toast(t(on ? 'Stumm: keine Töne und Mitteilungen' : 'Mitteilungen sind wieder an')); return ok; }
function applyLayout() { $('app').dataset.layout = S.settings.layout; }

async function loadState() {
  const s = await call('state');
  S.lang = s.language;
  window.falz.zoom(s.settings.zoom);
  Object.assign(S, s.locked ? { settings: s.settings } : { accounts: s.accounts, active: s.active, secure: s.secure, googleReady: s.googleReady, googlePersonal: s.googlePersonal, settings: s.settings, hasLock: s.hasLock, rules: s.rules, mac: s.mac, demoMode: s.demo });
  applyLayout();
  return s;
}
async function enter(demo = false) {
  await loadState();
  Object.assign(S, { demo, folders: [], folder: null, items: [], mail: null, sel: null, menu: false, addresses: new Map(), jobs: [] });
  if (demo) S.active = null;
  $('login').hidden = $('lock').hidden = true; $('app').hidden = false;
  drawHints();
  notice(demo || S.secure ? '' : t('Kein Schlüsselbund gefunden. Du meldest dich beim nächsten Start neu an.'));
  S.folders = await call('folders');
  await openFolder(S.folders.find((f) => f.role === 'inbox') || S.folders[0]);
  drawJobs();
  takeMailto();
  try { const back = sessionStorage.getItem('zurueck'); sessionStorage.removeItem('zurueck'); if (back) openSettings(back); } catch { /* egal */ }
}
async function openAccount(id) {
  $('login').hidden = $('lock').hidden = true; $('app').hidden = false;
  Object.assign(S, { active: id, menu: false, folders: [], folder: null, items: [], mail: null, sel: null });
  drawHints(); drawSide(); drawReader(); $('list-rows').replaceChildren(el('div', { className: 'blank', textContent: t('Verbinde …') }));
  try { await call('open', id); await enter(); } catch (e) {
    if (e.message === 'Nicht erlaubt') return;
    if (/melde dich|abgelehnt/.test(e.message)) { showLogin(S.accounts.find((a) => a.id === id)?.email); fail($('step-pass').hidden ? 'f-error' : 'p-error', e); return; }
    $('list-rows').replaceChildren(el('div', { className: 'blank' }, el('b', { textContent: t('Keine Verbindung') }), errorText(e), el('p', {}, button('Noch einmal versuchen', () => openAccount(id), 'primary'))));
  }
}
function drawSide() {
  let split = false;
  const list = S.folders.flatMap((f) => (f.role === 'sent' && S.jobs.length ? [f, PLANNED] : [f]));
  if (S.jobs.length && !list.includes(PLANNED)) list.unshift(PLANNED);
  $('folder-rows').replaceChildren(...list.flatMap((f) => {
    const label = f.all ? t('Alle Mails') : ROLE[f.role] ? t(ROLE[f.role]) : f.name;
    const count = f === PLANNED ? S.jobs.length : 0;
    const b = el('button', { className: 'f', 'aria-current': f.path === S.folder?.path ? 'true' : null, onclick: () => openFolder(f) }, f.depth > 0 && el('i', { style: `width:${Math.min(f.depth, 4) * 14}px` }), icon(f === PLANNED ? 'clock' : f.role || 'folder'), el('span', { textContent: label, title: f.role ? label : f.path }), count > 0 && el('small', { textContent: count }));
    if (!f.role && !split) { split = true; return [el('hr'), b]; }
    return [b];
  }));
  const label = S.demo ? t('Beispielpostfach') : S.accounts.find((a) => a.id === S.active)?.email || '';
  $('accounts').replaceChildren(
    ...(S.menu ? [el('div', { className: 'menu' }, ...S.accounts.filter((a) => a.id !== S.active).map((a) => el('button', { textContent: a.email, onclick: () => openAccount(a.id) })), el('button', { textContent: t('Konto hinzufügen'), onclick: () => showLogin() }), el('button', { textContent: t('Konten verwalten'), onclick: () => { S.menu = false; drawSide(); openSettings('accounts'); } }))] : []),
    el('button', { className: 'me', textContent: label, title: label, 'aria-expanded': String(S.menu), onclick: () => { S.menu = !S.menu; drawSide(); } }));
  glideAll();
}
async function openFolder(f) {
  Object.assign(S, { folder: f, kind: null, query: '', items: [], more: false, sel: null, mail: null });
  $('q').value = '';
  drawSide(); drawReader();
  await reload();
}

/* ---------- Liste ---------- */
let loading = false;
async function reload({ quiet = false, loud = false } = {}) {
  const my = ++S.run, { folder, query } = S;
  if (!folder) return;
  if (folder === PLANNED) return drawJobs();
  if (!quiet) { drawHead(); $('list-rows').replaceChildren(el('div', { className: 'blank', textContent: t('Lade Mails …') })); glideAll(); }
  try {
    const limit = quiet ? Math.min(300, Math.max(60, S.items.length)) : 60;
    const r = query ? await call('search', folder.path, query) : await call('list', folder.path, { limit });
    if (my !== S.run) return;
    S.items = r.items; S.more = r.more;
    remember(r.items);
    drawList(!quiet);
  } catch (e) {
    if (loud) throw e;
    if (my === S.run && !quiet) $('list-rows').replaceChildren(el('div', { className: 'blank' }, el('b', { textContent: t('Das hat nicht geklappt') }), errorText(e), el('p', {}, button('Noch einmal versuchen', () => reload(), 'primary'))));
  }
}
async function loadMore() {
  if (loading || !S.more || S.query || S.folder === PLANNED) return;
  loading = true;
  const my = S.run;
  try {
    const r = await call('list', S.folder.path, { offset: S.items.length, limit: 60 });
    if (my !== S.run) return;
    const have = new Set(S.items.map((m) => m.uid));
    S.items.push(...r.items.filter((m) => !have.has(m.uid)));
    S.more = r.more;
    remember(r.items);
    loading = false;
    drawList();
  } catch (e) { toast(errorText(e)); } finally { loading = false; }
}
$('list').addEventListener('scroll', () => { const l = $('list'); if (l.scrollTop + l.clientHeight > l.scrollHeight - 400) loadMore(); });

const bundled = () => role() === 'inbox' && !S.query;
const visible = () => (bundled() ? S.items.filter((m) => m.kind === (S.kind || 'people')) : S.items);

function drawHead() {
  const h = $('head');
  h.hidden = !S.kind || !!S.query;
  if (h.hidden) return;
  h.replaceChildren(el('button', { title: t('Zurück zum Posteingang'), 'aria-label': t('Zurück zum Posteingang'), onclick: () => { S.kind = null; drawList(true); } }, icon('back')),
    el('h2', { textContent: t(KIND[S.kind]) }), el('button', { textContent: t('Alle archivieren'), disabled: !visible().length, onclick: () => shift(visible(), 'archive') }));
}
function bundle(kind) {
  const items = S.items.filter((m) => m.kind === kind);
  if (!items.length) return null;
  const fresh = items.filter((m) => !m.seen).length;
  return el('button', { className: 'bundle', 'data-kind': kind, onclick: () => { S.kind = kind; drawList(true); } },
    el('div', { className: 'top' }, t(KIND[kind]), fresh ? el('span', { className: 'new', textContent: t('{n} neu', { n: fresh }) }) : null),
    el('div', { className: 'who', textContent: [...new Set(items.map((m) => nameOf(m.from)))].slice(0, 6).join(', ') }));
}
function row(m) {
  const out = role() === 'sent' || role() === 'drafts';
  const stop = (fn) => (e) => { e.stopPropagation(); fn(); };
  const quick = (name, label, id, target) => el('button', { title: withKey(label, id), 'aria-label': t(label), onclick: stop(() => shift([m], target)) }, icon(name));
  return el('div', { className: `mail${m.seen ? '' : ' unread'}${m.uid === S.sel ? ' on' : ''}`, 'data-uid': m.uid, onclick: () => openMail(m) },
    el('div', { className: 'l1' }, el('span', { className: 'from', textContent: out ? `${t('An')} ${m.to.map(nameOf).join(', ') || '…'}` : nameOf(m.from) }),
      el('span', { className: 'marks' }, m.flagged && gold(), m.attach && icon('clip')), el('time', { textContent: when(m.date) })),
    el('div', { className: 'sub', textContent: m.subject || t('(kein Betreff)') }), el('div', { className: 'snip', textContent: m.snippet || '\u00a0' }),
    el('div', { className: 'quick' }, role() !== 'archive' && role() !== 'trash' && quick('archive', 'Archivieren', 'archive', 'archive'), role() !== 'trash' && quick('trash', 'Löschen', 'trash', 'trash')));
}
function drawList(top = false) {
  if (S.folder === PLANNED) return drawPlanned();
  drawHead();
  const items = visible(), nodes = [], keep = $('list').scrollTop;
  if (bundled() && !S.kind) nodes.push(bundle('shop'), bundle('news'), bundle('auto'));
  let last = null;
  for (const m of items) {
    const s = section(m.date);
    if (s !== last) nodes.push(el('h3', { textContent: last = s }));
    nodes.push(row(m));
  }
  if (!items.length && !S.more) {
    nodes.push(S.query ? el('div', { className: 'blank' }, el('b', { textContent: t('Nichts gefunden') }), t('Versuche es mit einem anderen Wort.'))
      : bundled() ? el('div', { className: 'blank' }, el('b', { textContent: t('Alles erledigt') }), t('Neue Mails erscheinen hier von selbst.'))
        : el('div', { className: 'blank', textContent: t('Dieser Ordner ist leer.') }));
  }
  const l = $('list');
  $('list-rows').replaceChildren(...nodes.filter(Boolean));
  l.scrollTop = top ? 0 : keep;
  glideAll();
  const fresh = S.items.filter((m) => !m.seen && m.kind === 'people').length;
  document.title = role() === 'inbox' && fresh && !S.query ? `Falz (${fresh})` : 'Falz';
  if (l.clientHeight && l.scrollHeight <= l.clientHeight && S.more && S.items.length < 600) loadMore();
}

/* ---------- Geplante Mails ---------- */
async function drawJobs() {
  if ($('app').hidden) return;
  S.jobs = await call('scheduled').catch(() => []);
  drawSide();
  if (S.folder === PLANNED) { if (S.sel && !S.jobs.some((j) => j.id === S.sel)) { S.sel = null; drawReader(); } drawPlanned(); }
}
const JOB = { sending: 'Wird gesendet …', failed: 'Nicht gesendet', missed: 'Verpasst' };
function drawPlanned() {
  $('head').hidden = true;
  $('list-rows').replaceChildren(...(S.jobs.length ? S.jobs.map((j) => el('div', { className: `mail${j.id === S.sel ? ' on' : ''}`, 'data-job': j.id, onclick: () => { S.sel = j.id; drawPlanned(); drawJob(j); } },
    el('div', { className: 'l1' }, el('span', { className: 'from', textContent: `${t('An')} ${j.to || j.cc || j.bcc || ''}` })), el('div', { className: 'sub', textContent: j.subject || t('(kein Betreff)') }),
    el('div', { className: j.status === 'waiting' || j.status === 'sending' ? 'snip' : 'snip bad', textContent: JOB[j.status] ? t(JOB[j.status]) : longDate(j.at) })))
    : [el('div', { className: 'blank' }, el('b', { textContent: t('Nichts geplant') }), t('Beim Schreiben kannst du mit „Senden planen“ Datum und Uhrzeit wählen.'))]));
  glideAll();
}
function drawJob(j) {
  $('app').classList.add('reading');
  const act = (label, fn, cls) => button(label, () => guard(fn()), cls);
  $('reader').replaceChildren(el('div', { className: 'bar' }, backButton(),
    act('Bearbeiten', async () => { const { edit = {}, ...m } = await call('editScheduled', j.id); await drawJobs(); compose({ ...m, html: edit.html, style: edit.style }, edit.title || 'Neue Mail'); }),
    act('Jetzt senden', async () => { try { await call('sendScheduled', j.id); toast(t('Mail gesendet')); } finally { drawJobs(); } }),
    act('Löschen', async () => { if (await confirmBox(t('Geplante Mail löschen?'), j.subject || t('(kein Betreff)'), t('Löschen'))) { await call('dropScheduled', j.id); drawJobs(); } })),
  el('div', { className: 'in' }, el('h1', { textContent: j.subject || t('(kein Betreff)') }), el('div', { className: 'meta' }, el('div', { textContent: `${t('An')} ${[j.to, j.cc, j.bcc].filter(Boolean).join(', ')}` }), el('b', { textContent: longDate(j.at) })),
    (j.error || j.status === 'missed') && el('p', { className: 'error', textContent: j.error ? errorText(j.error) : t('Falz lief zu dieser Zeit nicht. Sende die Mail jetzt oder wähle eine neue Zeit.') }),
    frame(j.html || '', false, false), j.files.length ? el('p', { className: 'soft', textContent: j.files.map((f) => f.name).join(', ') }) : null));
}

/* ---------- Aktionen ---------- */
async function setFlag(m, name, on) {
  m[name] = on; drawList(); if (S.mail?.uid === m.uid) drawBar();
  try { await call('flag', S.folder.path, [m.uid], name, on); } catch (e) { m[name] = !on; drawList(); toast(errorText(e)); }
}
async function shift(items, target) {
  if (!items.length) return;
  const from = S.folder, uids = items.map((m) => m.uid), before = S.items, list = visible();
  const idx = list.findIndex((m) => uids.includes(m.uid)), next = list.filter((m) => !uids.includes(m.uid))[idx];
  const wasOpen = uids.includes(S.sel);
  S.items = S.items.filter((m) => !uids.includes(m.uid));
  if (wasOpen) { S.sel = null; S.mail = null; if (next && items.length === 1 && S.settings.layout !== 'single') openMail(next); else drawReader(); }
  drawList();
  try {
    const r = await call('move', from.path, uids, { role: target }), n = uids.length;
    const text = { archive: n > 1 ? '{n} Mails archiviert' : 'Mail archiviert', trash: n > 1 ? '{n} Mails in den Papierkorb gelegt' : 'Mail in den Papierkorb gelegt', inbox: 'Mail in den Posteingang gelegt' }[target];
    if (r.uids.length === n) toast(t(text, { n }), t('Rückgängig'), () => guard(call('move', r.folder, r.uids, { path: from.path }).then(() => reload({ quiet: true }))));
    else toast(t(text, { n }));
  } catch (e) { if (S.folder === from) { S.items = before; drawList(); } toast(errorText(e)); }
}

/* ---------- Lesen ---------- */
async function openMail(m) {
  S.sel = m.uid; S.mail = null;
  drawList(); drawReader(true);
  document.querySelector('.mail.on')?.scrollIntoView({ block: 'nearest' });
  try {
    const full = await call('get', S.folder.path, m.uid);
    if (S.sel !== m.uid) return;
    S.mail = { ...full, row: m };
    drawReader();
    $('reader').scrollTop = 0;
    if (!m.seen) setFlag(m, 'seen', true);
  } catch (e) { if (S.sel === m.uid) $('reader').replaceChildren(el('div', { className: 'blank' }, el('b', { textContent: t('Die Mail lässt sich nicht öffnen') }), errorText(e))); }
}
function linkify(text) {
  const box = el('div', { className: 'text' });
  text.replace(/\r/g, '').split('\n').forEach((l, i, all) => {
    const target = l.startsWith('>') ? el('span', { className: 'quote' }) : document.createDocumentFragment();
    let pos = 0;
    for (const x of l.matchAll(/https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]]/g)) {
      target.append(l.slice(pos, x.index), el('a', { href: x[0], textContent: x[0], onclick: (e) => { e.preventDefault(); call('link', x[0]); } }));
      pos = x.index + x[0].length;
    }
    target.append(l.slice(pos));
    box.append(target, i < all.length - 1 ? '\n' : '');
  });
  return box;
}
const REMOTE = /(src|background|srcset)\s*=\s*["']?\s*(https?:)?\/\/|url\(\s*["']?\s*(https?:)?\/\//i;
const paperColor = () => parseColor(getComputedStyle($('reader')).backgroundColor);
// HTML-Mails: gesäubert, ohne Skripte, in einem abgeschotteten Rahmen, Bilder erst auf Wunsch.
function frame(html, images, original) {
  const clean = DOMPurify.sanitize(html, { WHOLE_DOCUMENT: true, ADD_TAGS: ['style'], FORBID_TAGS: ['script', 'form', 'input', 'button', 'textarea', 'select', 'meta', 'link', 'base', 'iframe', 'object', 'embed', 'audio', 'video', 'svg', 'math'] });
  const csp = `default-src 'none'; style-src 'unsafe-inline'; img-src data:${images ? ' https: http:' : ''}`;
  const dark = isDark() && S.settings.darkMails && !original;
  const f = el('iframe', { title: t('Inhalt der Mail'), sandbox: 'allow-same-origin', className: dark ? 'dark' : '' });
  f.srcdoc = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><style>html{overflow-y:hidden}body{margin:0;padding:16px;font:15px/1.5 system-ui,sans-serif;color:#14223b;overflow-wrap:anywhere}img{max-width:100%;height:auto}</style>${clean}`;
  let ready = false, queued = false;
  const fit = () => {
    const d = f.contentDocument;
    if (!d?.documentElement) return;
    const keep = $('reader').scrollTop;
    f.style.height = '0'; f.style.height = `${d.documentElement.scrollHeight + 4}px`;
    $('reader').scrollTop = keep;
  };
  const later = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; fit(); }); } };
  const setup = () => {
    if (ready) return;
    ready = true;
    const d = f.contentDocument;
    if (dark) { try { darkenMail(d, paperColor()); } catch { f.className = ''; } f.style.visibility = ''; }
    fit();
    for (const ev of ['load', 'error']) d.addEventListener(ev, later, true); // jedes Bild ändert die Höhe
    d.addEventListener('click', (e) => { const a = e.target.closest?.('a[href]'); if (!a) return; e.preventDefault(); if (/^(https?|mailto):/i.test(a.href)) call('link', a.href); });
    d.addEventListener('keydown', keys);
  };
  // Text sofort zeigen und nicht warten, bis das letzte Bild geladen ist.
  const watch = () => {
    if (ready) return;
    const d = f.contentDocument;
    if (d?.URL === 'about:srcdoc' && d.readyState !== 'loading' && d.body) setup(); else if (f.isConnected) requestAnimationFrame(watch);
  };
  f.addEventListener('load', () => { setup(); fit(); });
  requestAnimationFrame(watch);
  if (dark) f.style.visibility = 'hidden'; // sonst blitzt es kurz weiß auf
  return f;
}
const backButton = () => el('button', { className: 'back', title: t('Zurück zur Liste'), 'aria-label': t('Zurück zur Liste'), onclick: () => DO.escape() }, icon('back'));
function barFor(m) {
  const x = m.row, act = (name, text, title, id, fn, cls) => el('button', { title: withKey(title, id), 'aria-label': t(title), className: cls, onclick: fn }, icon(name), text && el('span', { textContent: t(text) }));
  const away = ['trash', 'junk', 'archive'].includes(role());
  return el('div', { className: 'bar' }, backButton(), act('reply', 'Antworten', 'Antworten', 'reply', () => reply()), m.to.length + m.cc.length > 1 && act('all', 'Allen', 'Allen antworten', 'replyAll', () => reply(true)), act('forward', 'Weiterleiten', 'Weiterleiten', 'forward', forward),
    el('span', { className: 'gap' }), act('starred', '', x.flagged ? 'Markierung entfernen' : 'Markieren', 'star', () => setFlag(x, 'flagged', !x.flagged), x.flagged ? 'starred' : ''), act('unread', '', 'Als ungelesen markieren', 'unread', markUnread),
    away ? el('button', { title: t('In den Posteingang'), 'aria-label': t('In den Posteingang'), onclick: () => shift([x], 'inbox') }, icon('inbox')) : act('archive', '', 'Archivieren', 'archive', () => shift([x], 'archive')),
    role() !== 'trash' && act('trash', '', 'Löschen', 'trash', () => shift([x], 'trash')));
}
const drawBar = () => $('reader').querySelector('.bar')?.replaceWith(barFor(S.mail));
function drawReader(wait = false) {
  const m = S.mail, r = $('reader');
  $('app').classList.toggle('reading', !!(m || S.sel));
  if (!m) { r.replaceChildren(...(wait || !S.folder ? [] : [el('div', { className: 'blank mid', textContent: t('Wähle eine Mail aus.') })])); return; }
  const x = m.row, body = el('div'), look = { images: S.settings.images && role() !== 'junk', original: false };
  const redraw = () => body.replaceChildren(m.html ? frame(m.html, look.images, look.original) : linkify(m.text));
  redraw();
  const pics = m.html && !look.images && REMOTE.test(m.html) && el('button', { textContent: t('Bilder laden'), title: t('Der Absender kann dann sehen, dass du die Mail geöffnet hast.'), onclick: () => { look.images = true; pics.remove(); redraw(); } });
  const flip = m.html && isDark() && S.settings.darkMails && el('button', { textContent: t('Original ansehen'), onclick: () => { look.original = !look.original; flip.textContent = t(look.original ? 'Dunkel ansehen' : 'Original ansehen'); redraw(); } });
  const others = [...m.to, ...m.cc];
  const kinds = Object.entries(KIND).filter(([k]) => k === 'people' || S.settings.sort[k].mode !== 'off');
  const sorter = role() === 'inbox' && kinds.length > 1 && el('label', {}, `${t('Einsortiert unter')} `, el('select', { onchange: (e) => {
    const kind = e.target.value;
    S.items.forEach((i) => { if (i.from.address === x.from.address) i.kind = kind; });
    if (!S.demo) S.rules[x.from.address.toLowerCase()] = kind;
    drawList();
    guard(call('setRule', x.from.address, kind).then(() => toast(t('{name}: ab jetzt unter „{kind}“', { name: nameOf(x.from), kind: t(KIND[kind]) }))));
  } }, ...kinds.map(([k, v]) => el('option', { value: k, textContent: t(v), selected: x.kind === k }))));
  r.replaceChildren(barFor(m),
    el('div', { className: 'in' }, el('h1', { textContent: m.subject || t('(kein Betreff)') }),
      el('div', { className: 'meta' }, el('div', {}, el('b', { textContent: nameOf(m.from) }), m.from.name ? ` ${m.from.address}` : '', el('div', { textContent: `${t('an')} ${others.map(nameOf).join(', ')}` })), el('time', { textContent: longDate(m.date || x.date) })),
      (sorter || pics || flip || x.unsubscribe) && el('div', { className: 'sorted' }, sorter, pics, flip, x.unsubscribe && el('button', { textContent: t('Newsletter abbestellen'), onclick: () => call('link', x.unsubscribe) })),
      body,
      m.attachments.length ? el('div', { className: 'files' }, ...m.attachments.map((a) => el('button', { className: 'btn', title: t('Anhang speichern'), onclick: () => guard(call('saveAttachment', S.folder.path, m.uid, a.id).then((ok) => ok && toast(t('Anhang gespeichert')))) }, icon('clip'), a.name, el('small', { textContent: sizeText(a.size) })))) : null));
}
function markUnread() {
  if (!S.mail) return;
  const x = S.mail.row;
  S.sel = null; S.mail = null; drawReader();
  setFlag(x, 'seen', false);
}

/* ---------- Tasten, Suche, Ereignisse ---------- */
const current = () => (S.folder === PLANNED ? null : S.items.find((m) => m.uid === S.sel));
const go = (d) => { if (S.folder === PLANNED) return; const l = visible(), i = l.findIndex((m) => m.uid === S.sel), n = l[i < 0 ? 0 : Math.max(0, Math.min(l.length - 1, i + d))]; if (n && n.uid !== S.sel) openMail(n); };
const jump = (r) => { const f = r === 'planned' ? PLANNED : S.folders.find((x) => x.role === r); if (f) openFolder(f); };
Object.assign(DO, {
  search: () => $('q').focus(), next: () => go(1), prev: () => go(-1), refresh: async () => {
    if ($('b-ref').classList.contains('spin')) return;
    $('b-ref').classList.add('spin');
    try { await call('refresh'); await reload({ quiet: true, loud: true }); } catch (e) { toast(errorText(e)); } finally { setTimeout(() => $('b-ref').classList.remove('spin'), 500); }
  }, settings: () => openSettings(), mute: () => setMuted(!S.settings.muted),
  archive: () => { const m = current(); if (m && role() !== 'archive' && role() !== 'trash') shift([m], 'archive'); }, trash: () => { const m = current(); if (m && role() !== 'trash') shift([m], 'trash'); },
  star: () => { const m = current(); if (m) setFlag(m, 'flagged', !m.flagged); }, unread: markUnread,
  goInbox: () => jump('inbox'), goSent: () => jump('sent'), goPlanned: () => jump('planned'),
  lock: () => { if (!S.hasLock) return openSettings('security'); if (draft) stash(); guard(call('lockNow')); },
  escape: () => { if (S.settings.layout === 'single' && S.sel) { S.sel = null; S.mail = null; drawReader(); drawList(); } else if (S.kind) { S.kind = null; drawList(true); } },
});
let typing;
$('q').addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => { const q = $('q').value.trim(); if (q === S.query || !S.folder) return; if (S.folder === PLANNED) return; S.query = q; S.items = []; reload(); }, 350); });

async function takeMailto() {
  const m = await call('takeMailto').catch(() => null);
  if (m && !$('app').hidden) compose(m);
}
let refresh;
window.falz.on(async (name, data) => {
  if (name === 'ding') return ding();
  if (name === 'locked') { if (draft) stash(); return showLock(); }
  if (name === 'unlocked') return start();
  if ($('app').hidden) return;
  if (name === 'changed') { clearTimeout(refresh); refresh = setTimeout(() => { if (role() === 'inbox' && !S.query) reload({ quiet: true }); }, 600); }
  else if (name === 'open') { if (role() !== 'inbox' || S.query) await openFolder(S.folders.find((f) => f.role === 'inbox')); const m = S.items.find((x) => x.uid === data); if (m) openMail(m); }
  else if (name === 'status') {
    if (data === 'offline') notice(t('Keine Verbindung. Falz versucht es weiter.'));
    else if (data === 'login') notice(t('Deine Anmeldung ist abgelaufen.'), t('Neu anmelden'), () => showLogin(S.accounts.find((a) => a.id === S.active)?.email));
    else if (S.secure) notice('');
  } else if (name === 'folders') guard(call('folders').then((f) => { S.folders = f; drawSide(); }));
  else if (name === 'outbox') drawJobs();
  else if (name === 'muted') { S.settings.muted = data; drawHints(); }
  else if (name === 'compose') newMail();
  else if (name === 'mailto') takeMailto();
});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (S.mail && theme() === 'auto') drawReader(); });

let translated = false;
async function start() {
  const s = await loadState();
  if (!translated) { translated = true; translatePage(); }
  if (s.locked) return showLock();
  S.demo = false; $('lock').hidden = true;
  if (S.demoMode) { await call('demo'); return enter(true); }
  if (S.active) openAccount(S.active); else showLogin();
}
start();
